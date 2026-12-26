package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

var (
	panelURL        string
	enrollmentToken = os.Getenv("ENROLLMENT_TOKEN")
	agentVersion    = "0.4.1"
	creds           Creds
	credsMu         sync.RWMutex
	secretProvider  = func() string { return getCreds().AgentSecret }
)

func getCreds() Creds {
	credsMu.RLock()
	defer credsMu.RUnlock()
	return creds
}

func setCreds(c Creds) {
	credsMu.Lock()
	creds = c
	credsMu.Unlock()
}

// enroll registers this node with the panel. When force is true, old local
// credentials are ignored and a new secret is requested with ENROLLMENT_TOKEN.
func enroll(force bool) error {
	if !force {
		if c := getCreds(); c.NodeID != "" && c.AgentSecret != "" {
			return nil
		}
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
	client := &http.Client{Timeout: 20 * time.Second}
	resp, err := client.Post(panelURL+"/enrollment/complete", "application/json", bytes.NewReader(b))
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		msg, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("enroll failed: %s %s", resp.Status, strings.TrimSpace(string(msg)))
	}
	var out struct {
		NodeID      string `json:"nodeId"`
		AgentSecret string `json:"agentSecret"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return err
	}
	if out.NodeID == "" || out.AgentSecret == "" {
		return fmt.Errorf("enroll failed: panel returned incomplete credentials")
	}
	setCreds(Creds{NodeID: out.NodeID, AgentSecret: out.AgentSecret})
	return saveCreds(getCreds())
}

func buildMux() *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"status":"ok","service":"SilentAgent","version":"%s"}`, agentVersion)
	})
	mux.HandleFunc("GET /system", func(w http.ResponseWriter, r *http.Request) {
		info := readSystemInfo()
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(info)
	})

	// docker lifecycle
	mux.HandleFunc("POST /servers", dockerCreate)
	mux.HandleFunc("POST /images/pull", dockerPullImage)
	mux.HandleFunc("POST /servers/{id}/volume/clean", dockerVolumeClean)
	mux.HandleFunc("POST /servers/{id}/start", dockerStart)
	mux.HandleFunc("POST /servers/{id}/stop", dockerStop)
	mux.HandleFunc("POST /servers/{id}/restart", dockerRestart)
	mux.HandleFunc("POST /servers/{id}/kill", dockerKill)
	mux.HandleFunc("DELETE /servers/{id}", dockerRemove)
	mux.HandleFunc("GET /servers/{id}/stats", dockerStats)
	mux.HandleFunc("GET /servers/{id}/state", dockerInspect)
	mux.HandleFunc("GET /servers/{id}/logs", dockerLogs)
	mux.HandleFunc("GET /servers/{id}/tps", dockerTps)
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
	mux.HandleFunc("POST /servers/{id}/files/append", dockerFileAppend)
	mux.HandleFunc("DELETE /servers/{id}/files", dockerFileDelete)
	mux.HandleFunc("POST /servers/{id}/files/mkdir", dockerFileMkdir)
	mux.HandleFunc("POST /servers/{id}/files/upload/merge", dockerFileMerge)
	mux.HandleFunc("DELETE /servers/{id}/files/upload", dockerUploadCleanup)
	mux.HandleFunc("POST /servers/{id}/files/rename", dockerFileRename)
	mux.HandleFunc("GET /servers/{id}/files/download", dockerFileDownload)

	// PlayIt agent lifecycle and connectivity checks on this node
	mux.HandleFunc("GET /playit/status", playitStatusHandler)
	mux.HandleFunc("POST /playit/install", playitInstallHandler)
	mux.HandleFunc("POST /playit/remove", playitRemoveHandler)
	mux.HandleFunc("POST /playit/test", playitTestHandler)
	return mux
}

func main() {
	if c, ok := loadCreds(); ok {
		setCreds(c)
	}
	panelURL = strings.TrimRight(strings.TrimSpace(os.Getenv("PANEL_URL")), "/")

	if err := initDocker(); err != nil {
		log.Println("docker init warning:", err)
	}

	mux := buildMux()

	if getCreds().NodeID == "" && enrollmentToken != "" {
		for attempt := 1; attempt <= 24; attempt++ {
			if err := enroll(false); err != nil {
				log.Printf("enrollment attempt %d/24 failed: %v", attempt, err)
				time.Sleep(5 * time.Second)
				continue
			}
			log.Println("enrollment succeeded as node", getCreds().NodeID)
			break
		}
	}
	if getCreds().NodeID == "" {
		log.Println("warning: node is not enrolled; fix PANEL_URL/ENROLLMENT_TOKEN and restart silentagent")
	}
	if panelURL == "" || strings.Contains(panelURL, "://localhost") || strings.Contains(panelURL, "://127.0.0.1") {
		log.Println("warning: PANEL_URL is not set or points to localhost; set PANEL_PUBLIC_URL on the panel and re-run the installer")
	}

	// Outbound heartbeats, metrics and the reverse command channel.
	go pollLoop(mux)

	addr := ":8443"
	if v := os.Getenv("AGENT_PORT"); v != "" {
		addr = ":" + v
	}
	log.Println("SilentAgent", agentVersion, "listening on", addr)
	log.Fatal(http.ListenAndServe(addr, authMiddleware(secretProvider, mux)))
}
