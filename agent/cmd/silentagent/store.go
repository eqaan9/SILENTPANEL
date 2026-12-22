package main

import (
	"encoding/json"
	"os"
	"path/filepath"
)

type Creds struct {
	NodeID      string `json:"nodeId"`
	AgentSecret string `json:"agentSecret"`
}

func credsPath() string {
	if v := os.Getenv("SILENTPANEL_CREDS"); v != "" {
		return v
	}
	return "/etc/silentpanel/agent.json"
}

func loadCreds() (Creds, bool) {
	b, err := os.ReadFile(credsPath())
	if err != nil {
		return Creds{}, false
	}
	var c Creds
	if err := json.Unmarshal(b, &c); err != nil {
		return Creds{}, false
	}
	if c.NodeID == "" || c.AgentSecret == "" {
		return Creds{}, false
	}
	return c, true
}

func saveCreds(c Creds) error {
	p := credsPath()
	if err := os.MkdirAll(filepath.Dir(p), 0700); err != nil {
		return err
	}
	b, _ := json.MarshalIndent(c, "", "  ")
	return os.WriteFile(p, b, 0600)
}
