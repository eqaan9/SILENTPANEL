package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"strings"
	"time"
)

// Outbound reverse channel.
//
// The agent polls the panel on a single endpoint. Each poll refreshes the
// heartbeat, uploads metrics, and receives queued management commands. This
// lets the panel control a node that has no inbound public port (outbound
// mode). Commands run in the agent's own HTTP handlers through an in-memory
// request/response recorder, so direct-mode endpoints and queued commands use
// the same logic.

var panelHTTP = &http.Client{Timeout: 40 * time.Second}

type polledCommand struct {
	ID     string `json:"id"`
	Method string `json:"method"`
	Path   string `json:"path"`
	Body   string `json:"body"`
}

type pollResponse struct {
	OK       bool            `json:"ok"`
	Commands []polledCommand `json:"commands"`
}

type commandResult struct {
	ID       string `json:"id"`
	Status   int    `json:"status"`
	Body     string `json:"body"`
	Encoding string `json:"encoding,omitempty"`
	Error    string `json:"error,omitempty"`
}

func pollLoop(mux *http.ServeMux) {
	for {
		if creds.NodeID == "" || creds.AgentSecret == "" {
			time.Sleep(3 * time.Second)
			continue
		}
		info := readSystemInfo()
		payload := map[string]any{
			"secret":       creds.AgentSecret,
			"metrics":      info.toMetrics(),
			"agentVersion": agentVersion,
			"hostname":     info.Hostname,
		}
		b, _ := json.Marshal(payload)
		resp, err := panelHTTP.Post(panelURL+"/enrollment/poll/"+creds.NodeID, "application/json", bytes.NewReader(b))
		if err != nil {
			log.Println("panel poll error:", err)
			time.Sleep(3 * time.Second)
			continue
		}
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		if resp.StatusCode == http.StatusUnauthorized {
			log.Println("panel poll rejected: node credentials are not valid; re-enroll this node")
			time.Sleep(15 * time.Second)
			continue
		}
		if resp.StatusCode >= 300 {
			log.Printf("panel poll failed: %s %s", resp.Status, strings.TrimSpace(string(body)))
			time.Sleep(3 * time.Second)
			continue
		}
		var out pollResponse
		if err := json.Unmarshal(body, &out); err != nil {
			log.Println("panel poll decode error:", err)
			time.Sleep(time.Second)
			continue
		}
		for _, cmd := range out.Commands {
			go executeCommand(mux, cmd)
		}
		// The panel holds a poll up to ~15s while waiting for commands.
		time.Sleep(500 * time.Millisecond)
	}
}

func executeCommand(mux *http.ServeMux, cmd polledCommand) {
	result := commandResult{ID: cmd.ID, Status: http.StatusInternalServerError}
	defer func() {
		if rec := recover(); rec != nil {
			result.Status = http.StatusInternalServerError
			result.Body = ""
			result.Error = fmt.Sprintf("panic: %v", rec)
		}
		postResult(result)
	}()

	method := strings.ToUpper(strings.TrimSpace(cmd.Method))
	if method == "" {
		method = http.MethodGet
	}
	path := cmd.Path
	if !strings.HasPrefix(path, "/") {
		path = "/" + path
	}
	var reader io.Reader
	if cmd.Body != "" {
		reader = strings.NewReader(cmd.Body)
	}
	req := httptest.NewRequest(method, path, reader)
	if cmd.Body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)

	result.Status = rec.Code
	payload := rec.Body.Bytes()
	if strings.HasPrefix(rec.Header().Get("Content-Type"), "application/octet-stream") {
		result.Body = base64.StdEncoding.EncodeToString(payload)
		result.Encoding = "base64"
	} else {
		result.Body = string(payload)
		result.Encoding = "utf8"
	}
}

func postResult(result commandResult) {
	if creds.NodeID == "" || creds.AgentSecret == "" {
		return
	}
	payload := map[string]any{
		"secret":  creds.AgentSecret,
		"results": []commandResult{result},
	}
	b, _ := json.Marshal(payload)
	resp, err := panelHTTP.Post(panelURL+"/enrollment/results/"+creds.NodeID, "application/json", bytes.NewReader(b))
	if err != nil {
		log.Println("command result upload error:", err)
		return
	}
	resp.Body.Close()
	if resp.StatusCode >= 300 {
		log.Printf("command result rejected: %s", resp.Status)
	}
}
