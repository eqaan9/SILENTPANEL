package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"time"
)

var (
	panelURL        = os.Getenv("PANEL_URL")
	enrollmentToken = os.Getenv("ENROLLMENT_TOKEN")
	agentVersion    = "0.2.0"
	creds           Creds
	secretProvider  = func() string { return creds.AgentSecret }
)

func enroll() error {
	if creds.NodeID != "" && creds.AgentSecret != "" {
		return nil
	}
	if panelURL == "" || enrollmentToken == "" {
		return fmt.Errorf("missing PANEL_URL or ENROLLMENT_TOKEN")
	}
	info := readSystemInfo()
	body := map[string]any{
		"token":         enrollmentToken,
		"name":          os.Getenv("NODE_NAME"),
		"publicAddress": os.Getenv("PUBLIC_ADDRESS"),
		"hostname":      info.Hostname,
		"location":      os.Getenv("NODE_LOCATION"),
		"agentVersion":  agentVersion,
	}
	if body["name"] == "" {
		body["name"] = info.Hostname
	}
	// Do not invent a loopback public address; let the panel keep its configured value.
	if v, _ := body["publicAddress"].(string); v == "" || v == "127.0.0.1" || v == "localhost" {
		delete(body, "publicAddress")
	}
	b, _ := json.Marshal(body)
	resp, err := http.Post(panelURL+"/enrollment/complete", "application/json", bytes.NewReader(b))
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		msg, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("enroll failed: %s %s", resp.Status, string(msg))
	}
	var out struct {
		NodeID      string `json:"nodeId"`
		AgentSecret string `json:"agentSecret"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return err
	}
	creds = Creds{NodeID: out.NodeID, AgentSecret: out.AgentSecret}
	return saveCreds(creds)
}

func heartbeatLoop() {
	for {
		if creds.NodeID != "" {
			info := readSystemInfo()
			body := map[string]any{
				"secret":       creds.AgentSecret,
				"metrics":      info.toMetrics(),
				"agentVersion": agentVersion,
			}
			b, _ := json.Marshal(body)
			resp, err := http.Post(panelURL+"/enrollment/heartbeat/"+creds.NodeID, "application/json", bytes.NewReader(b))
			if err != nil {
				log.Println("heartbeat error:", err)
			} else {
				if resp.StatusCode >= 300 {
					msg, _ := io.ReadAll(resp.Body)
					log.Printf("heartbeat rejected: %s %s", resp.Status, string(msg))
				}
				resp.Body.Close()
			}
		}
		time.Sleep(15 * time.Second)
	}
}

func main() {
	if c, ok := loadCreds(); ok {
		creds = c
	}
	if panelURL == "" {
		panelURL = "http://localhost:3001/api/v1"
	}

	if err := initDocker(); err != nil {
		log.Println("docker init warning:", err)
	}

	if creds.NodeID == "" && enrollmentToken != "" {
		for attempt := 1; attempt <= 12; attempt++ {
			if err := enroll(); err != nil {
				log.Printf("enrollment attempt %d failed: %v", attempt, err)
				time.Sleep(5 * time.Second)
				continue
			}
			log.Println("enrollment succeeded")
			break
		}
	}
	if panelURL == "" || panelURL == "http://localhost:3001/api/v1" {
		log.Println("warning: PANEL_URL is not set or points to localhost; set PANEL_PUBLIC_URL on the panel and re-run the installer")
	}

	go heartbeatLoop()

	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"status":"ok","service":"SilentAgent"}`)
	})
	mux.HandleFunc("GET /system", func(w http.ResponseWriter, r *http.Request) {
		info := readSystemInfo()
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(info)
	})

	// docker lifecycle
	mux.HandleFunc("POST /servers", dockerCreate)
	mux.HandleFunc("POST /servers/{id}/start", dockerStart)
	mux.HandleFunc("POST /servers/{id}/stop", dockerStop)
	mux.HandleFunc("POST /servers/{id}/restart", dockerRestart)
	mux.HandleFunc("POST /servers/{id}/kill", dockerKill)
	mux.HandleFunc("DELETE /servers/{id}", dockerRemove)
	mux.HandleFunc("GET /servers/{id}/stats", dockerStats)
	mux.HandleFunc("GET /servers/{id}/state", dockerInspect)
	mux.HandleFunc("GET /servers/{id}/logs", dockerLogs)
	mux.HandleFunc("POST /servers/{id}/exec", dockerExec)
	mux.HandleFunc("POST /servers/{id}/command", dockerCommand)

	// backups
	mux.HandleFunc("POST /servers/{id}/backups", dockerBackup)
	mux.HandleFunc("POST /servers/{id}/backups/restore", dockerBackupRestore)
	mux.HandleFunc("POST /servers/{id}/backups/delete", dockerBackupDelete)
	mux.HandleFunc("POST /servers/{id}/backups/verify", dockerBackupVerify)

	// file manager (scoped to /data)
	mux.HandleFunc("GET /servers/{id}/files", dockerFileList)
	mux.HandleFunc("GET /servers/{id}/files/content", dockerFileRead)
	mux.HandleFunc("PUT /servers/{id}/files/content", dockerFileWrite)
	mux.HandleFunc("DELETE /servers/{id}/files", dockerFileDelete)
	mux.HandleFunc("POST /servers/{id}/files/mkdir", dockerFileMkdir)
	mux.HandleFunc("POST /servers/{id}/files/rename", dockerFileRename)
	mux.HandleFunc("GET /servers/{id}/files/download", dockerFileDownload)

	// PlayIt agent lifecycle and connectivity checks on this node
	mux.HandleFunc("GET /playit/status", playitStatusHandler)
	mux.HandleFunc("POST /playit/install", playitInstallHandler)
	mux.HandleFunc("POST /playit/remove", playitRemoveHandler)
	mux.HandleFunc("POST /playit/test", playitTestHandler)

	handler := authMiddleware(secretProvider, mux)

	addr := ":8443"
	if v := os.Getenv("AGENT_PORT"); v != "" {
		addr = ":" + v
	}
	log.Println("SilentAgent listening on", addr)
	log.Fatal(http.ListenAndServe(addr, handler))
}
