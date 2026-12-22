package main

import (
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
	agentVersion    = "0.1.0"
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
		"token":          enrollmentToken,
		"name":           os.Getenv("NODE_NAME"),
		"publicAddress":  os.Getenv("PUBLIC_ADDRESS"),
		"location":       os.Getenv("NODE_LOCATION"),
		"agentVersion":   agentVersion,
	}
	if body["name"] == "" {
		body["name"] = info.Hostname
	}
	if body["publicAddress"] == "" {
		body["publicAddress"] = "127.0.0.1"
	}
	b, _ := json.Marshal(body)
	resp, err := http.Post(panelURL+"/enrollment/complete", "application/json", bytesReaderFrom(b))
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("enroll failed: %s", resp.Status)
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

func bytesReaderFrom(b []byte) *bytesReader { return &bytesReader{data: b} }

type bytesReader struct{ data []byte }

func (b *bytesReader) Read(p []byte) (int, error) {
	// simple
	if len(b.data) == 0 {
		return 0, io.EOF
	}
	n := copy(p, b.data)
	b.data = b.data[n:]
	if len(b.data) == 0 {
		return n, io.EOF
	}
	return n, nil
}
func (b *bytesReader) Close() error { return nil }


func heartbeatLoop() {
	for {
		time.Sleep(30 * time.Second)
		if creds.NodeID == "" {
			continue
		}
		info := readSystemInfo()
		body := map[string]any{
			"secret":  creds.AgentSecret,
			"metrics": info.toMetrics(),
		}
		b, _ := json.Marshal(body)
		resp, err := http.Post(panelURL+"/enrollment/heartbeat/"+creds.NodeID, "application/json", bytesReaderFrom(b))
		if err != nil {
			log.Println("heartbeat error:", err)
			continue
		}
		resp.Body.Close()
	}
}

func main() {
	// load creds
	if c, ok := loadCreds(); ok {
		creds = c
	}
	if panelURL == "" {
		panelURL = "http://localhost:3001/api/v1"
	}

	if err := initDocker(); err != nil {
		log.Println("docker init warning:", err)
	}

	// enroll if needed
	if creds.NodeID == "" && enrollmentToken != "" {
		if err := enroll(); err != nil {
			log.Println("enrollment error:", err)
		}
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
	mux.HandleFunc("GET /servers/{id}/logs", dockerLogs)
	mux.HandleFunc("POST /servers/{id}/exec", dockerExec)

	// file manager
	mux.HandleFunc("GET /servers/{id}/files", dockerFileList)
	mux.HandleFunc("GET /servers/{id}/files/content", dockerFileRead)
	mux.HandleFunc("PUT /servers/{id}/files/content", dockerFileWrite)
	mux.HandleFunc("DELETE /servers/{id}/files", dockerFileDelete)
	mux.HandleFunc("POST /servers/{id}/files/mkdir", dockerFileMkdir)
	mux.HandleFunc("POST /servers/{id}/files/rename", dockerFileRename)
	mux.HandleFunc("GET /servers/{id}/files/download", dockerFileDownload)

	handler := authMiddleware(secretProvider, mux)

	addr := ":8443"
	if v := os.Getenv("AGENT_PORT"); v != "" {
		addr = ":" + v
	}
	log.Println("SilentAgent listening on", addr)
	log.Fatal(http.ListenAndServe(addr, handler))
}
