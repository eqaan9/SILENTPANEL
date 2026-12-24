package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/docker/docker/api/types/container"
	"github.com/docker/docker/api/types/filters"
	"github.com/docker/docker/api/types/image"
	"github.com/docker/docker/pkg/stdcopy"
)

// PlayIt agent lifecycle on the node host.
//
// The PlayIt agent runs in the official Docker image with host networking so
// tunnel origins such as 127.0.0.1:<server port> reach Minecraft containers
// published on the node host. The agent secret key is written to a 0600 file
// and mounted read-only; it is never logged or returned in API responses.
const (
	playitImage         = "ghcr.io/playit-cloud/playit-agent:latest"
	playitContainerName = "silentpanel-playit"
	playitSecretMount   = "/run/secrets/playit"
)

func playitDir() string {
	if v := os.Getenv("SILENTPANEL_PLAYIT_DIR"); v != "" {
		return v
	}
	return "/var/lib/silentpanel-agent/playit"
}

func playitSecretPath() string {
	return filepath.Join(playitDir(), "secret")
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

func ensurePlayitSecretFile(secret string) (string, error) {
	dir := playitDir()
	if err := os.MkdirAll(dir, 0700); err != nil {
		return "", err
	}
	path := playitSecretPath()
	if err := os.WriteFile(path, []byte(strings.TrimSpace(secret)), 0600); err != nil {
		return "", err
	}
	if err := os.Chmod(path, 0600); err != nil {
		return "", err
	}
	return path, nil
}

func playitSecretConfigured() bool {
	info, err := os.Stat(playitSecretPath())
	if err != nil {
		return false
	}
	return info.Size() > 0
}

func findPlayitContainer() (string, error) {
	if dockerClient == nil {
		if err := initDocker(); err != nil {
			return "", err
		}
	}
	ctx := context.Background()
	f := filters.NewArgs()
	f.Add("label", "silentpanel.playit=true")
	list, err := dockerClient.ContainerList(ctx, container.ListOptions{All: true, Filters: f})
	if err != nil {
		return "", err
	}
	if len(list) > 0 {
		return list[0].ID, nil
	}
	byName, err := dockerClient.ContainerList(ctx, container.ListOptions{
		All:     true,
		Filters: filters.NewArgs(filters.Arg("name", "^/"+playitContainerName+"$")),
	})
	if err != nil {
		return "", err
	}
	if len(byName) > 0 {
		return byName[0].ID, nil
	}
	return "", nil
}

func checkProviderReachable() bool {
	conn, err := net.DialTimeout("tcp", "playit.gg:443", 3*time.Second)
	if err != nil {
		return false
	}
	_ = conn.Close()
	return true
}

func checkLocalPort(port int) bool {
	if port <= 0 || port > 65535 {
		return false
	}
	conn, err := net.DialTimeout("tcp", fmt.Sprintf("127.0.0.1:%d", port), 2*time.Second)
	if err != nil {
		return false
	}
	_ = conn.Close()
	return true
}

func trimLogLine(line string) string {
	line = strings.TrimSpace(strings.ReplaceAll(line, "\r", ""))
	if len(line) > 300 {
		line = line[:300]
	}
	return line
}

func tailContainerLogs(cid string, tail int) []string {
	opts := container.LogsOptions{ShowStdout: true, ShowStderr: true, Tail: strconv.Itoa(tail), Follow: false}
	rc, err := dockerClient.ContainerLogs(context.Background(), cid, opts)
	if err != nil {
		return nil
	}
	defer rc.Close()
	var stdout, stderr bytes.Buffer
	if _, err := stdcopy.StdCopy(&stdout, &stderr, rc); err != nil {
		raw, _ := io.ReadAll(rc)
		text := stdout.String() + stderr.String() + string(raw)
		return strings.Split(strings.TrimSpace(text), "\n")
	}
	text := strings.TrimSpace(stdout.String() + stderr.String())
	if text == "" {
		return nil
	}
	return strings.Split(text, "\n")
}

// collectPlayitStatus inspects the real PlayIt agent container on this node.
// It never reports "online" from configuration alone: the connected state
// comes from the running container's log output ("playit connected; tunnels
// loaded").
func collectPlayitStatus(localPort int) map[string]any {
	res := map[string]any{
		"installed":          false,
		"containerExists":    false,
		"containerRunning":   false,
		"secretConfigured":   playitSecretConfigured(),
		"connected":          false,
		"authError":          "",
		"configurationError": false,
		"error":              "",
		"tunnelCount":        0,
		"providerReachable":  checkProviderReachable(),
	}
	if localPort > 0 {
		res["localReachable"] = checkLocalPort(localPort)
	}
	if dockerClient == nil {
		if err := initDocker(); err != nil {
			res["error"] = "Docker unavailable: " + err.Error()
			return res
		}
	}
	cid, err := findPlayitContainer()
	if err != nil {
		res["error"] = "Docker lookup failed: " + err.Error()
		return res
	}
	if cid == "" {
		return res
	}
	res["installed"] = true
	res["containerExists"] = true

	info, err := dockerClient.ContainerInspect(context.Background(), cid)
	if err != nil {
		res["error"] = "Container inspect failed: " + err.Error()
		return res
	}
	running := info.State != nil && info.State.Running
	res["containerRunning"] = running
	if info.Config != nil {
		for _, env := range info.Config.Env {
			if key, ok := strings.CutPrefix(env, "SECRET_KEY="); ok && strings.TrimSpace(key) != "" {
				res["secretConfigured"] = true
			}
		}
	}
	if !running {
		if info.State != nil && info.State.ExitCode != 0 {
			res["error"] = fmt.Sprintf("Playit agent container is not running (exit code %d).", info.State.ExitCode)
		} else {
			res["error"] = "Playit agent container is stopped."
		}
		return res
	}

	lines := tailContainerLogs(cid, 250)
	parsed := interpretPlayitLogs(lines)
	if parsed.authError != "" {
		res["authError"] = parsed.authError
		res["configurationError"] = true
		return res
	}
	if parsed.connected {
		res["connected"] = true
		res["tunnelCount"] = parsed.tunnelCount
		return res
	}
	if parsed.errorLine != "" {
		res["error"] = parsed.errorLine
	}
	return res
}

type playitLogResult struct {
	connected   bool
	tunnelCount int
	authError   string
	errorLine   string
}

// interpretPlayitLogs decides the agent state from real container log lines.
// A later authentication failure overrides an older connected line. Online is
// reported only when the current log tail contains a connected marker.
func interpretPlayitLogs(lines []string) playitLogResult {
	out := playitLogResult{}
	lastConnected := -1
	connectedLine := ""
	for i, line := range lines {
		if strings.Contains(line, "playit connected; tunnels loaded") {
			lastConnected = i
			connectedLine = line
		}
	}
	authLine := ""
	for i, line := range lines {
		if i <= lastConnected {
			continue
		}
		low := strings.ToLower(line)
		if strings.Contains(low, "failed to authenticate") ||
			strings.Contains(low, "invalid secret") ||
			strings.Contains(low, "invalid agent secret") ||
			strings.Contains(low, "unauthorized") ||
			strings.Contains(low, "invalidagentsecret") ||
			strings.Contains(low, "account not found") {
			authLine = line
		}
	}
	if authLine != "" {
		out.authError = trimLogLine(authLine)
		return out
	}
	if lastConnected >= 0 {
		out.connected = true
		if idx := strings.Index(connectedLine, "tunnel_count="); idx >= 0 {
			rest := connectedLine[idx+len("tunnel_count="):]
			fields := strings.Fields(rest)
			if len(fields) > 0 {
				if n, err := strconv.Atoi(strings.TrimSpace(fields[0])); err == nil {
					out.tunnelCount = n
				}
			}
		}
		return out
	}
	for i := len(lines) - 1; i >= 0; i-- {
		low := strings.ToLower(lines[i])
		if strings.Contains(low, "error") || strings.Contains(low, "failed") {
			out.errorLine = trimLogLine(lines[i])
			break
		}
	}
	return out
}

func playitStatusHandler(w http.ResponseWriter, r *http.Request) {
	port, _ := strconv.Atoi(r.URL.Query().Get("port"))
	writeJSON(w, collectPlayitStatus(port))
}

func playitInstallHandler(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SecretKey string `json:"secretKey"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}
	secret := strings.TrimSpace(body.SecretKey)
	if len(secret) < 8 || len(secret) > 500 || strings.ContainsAny(secret, " \t\r\n") {
		http.Error(w, "invalid Playit agent secret key", http.StatusBadRequest)
		return
	}
	if dockerClient == nil {
		if err := initDocker(); err != nil {
			http.Error(w, "docker unavailable: "+err.Error(), http.StatusServiceUnavailable)
			return
		}
	}
	ctx := context.Background()

	reader, err := dockerClient.ImagePull(ctx, playitImage, image.PullOptions{})
	if err != nil {
		http.Error(w, "could not pull Playit agent image: "+err.Error(), http.StatusBadGateway)
		return
	}
	_, _ = io.Copy(io.Discard, reader)
	_ = reader.Close()

	path, err := ensurePlayitSecretFile(secret)
	if err != nil {
		http.Error(w, "could not store agent secret on node: "+err.Error(), http.StatusInternalServerError)
		return
	}

	if old, err := findPlayitContainer(); err == nil && old != "" {
		timeout := 10
		_ = dockerClient.ContainerStop(ctx, old, container.StopOptions{Timeout: &timeout})
		_ = dockerClient.ContainerRemove(ctx, old, container.RemoveOptions{Force: true})
	}

	cfg := &container.Config{
		Image: playitImage,
		Env: []string{
			"SECRET_KEY_FILE=" + playitSecretMount,
			"PLAYIT_LOG=info",
		},
		Labels: map[string]string{"silentpanel.playit": "true"},
	}
	hostCfg := &container.HostConfig{
		NetworkMode:   container.NetworkMode("host"),
		RestartPolicy: container.RestartPolicy{Name: "unless-stopped"},
		Binds:         []string{path + ":" + playitSecretMount + ":ro"},
	}
	resp, err := dockerClient.ContainerCreate(ctx, cfg, hostCfg, nil, nil, playitContainerName)
	if err != nil {
		_ = os.Remove(path)
		http.Error(w, "could not create Playit agent container: "+err.Error(), http.StatusInternalServerError)
		return
	}
	if err := dockerClient.ContainerStart(ctx, resp.ID, container.StartOptions{}); err != nil {
		_ = dockerClient.ContainerRemove(ctx, resp.ID, container.RemoveOptions{Force: true})
		_ = os.Remove(path)
		http.Error(w, "could not start Playit agent container: "+err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, collectPlayitStatus(0))
}

func playitRemoveHandler(w http.ResponseWriter, r *http.Request) {
	if dockerClient == nil {
		if err := initDocker(); err != nil {
			http.Error(w, "docker unavailable: "+err.Error(), http.StatusServiceUnavailable)
			return
		}
	}
	if cid, err := findPlayitContainer(); err == nil && cid != "" {
		ctx := context.Background()
		timeout := 10
		_ = dockerClient.ContainerStop(ctx, cid, container.StopOptions{Timeout: &timeout})
		if err := dockerClient.ContainerRemove(ctx, cid, container.RemoveOptions{Force: true}); err != nil {
			http.Error(w, "could not remove Playit agent container: "+err.Error(), http.StatusInternalServerError)
			return
		}
	}
	_ = os.Remove(playitSecretPath())
	writeJSON(w, map[string]any{"ok": true})
}

// --- Minimal Minecraft Java status ping (used to verify the public tunnel) ---

func writeVarInt(buf *bytes.Buffer, v int) {
	uv := uint32(v)
	for {
		if uv&^0x7F == 0 {
			buf.WriteByte(byte(uv))
			return
		}
		buf.WriteByte(byte((uv & 0x7F) | 0x80))
		uv >>= 7
	}
}

func readVarInt(r *bufio.Reader) (int, error) {
	num := 0
	for i := 0; i < 5; i++ {
		b, err := r.ReadByte()
		if err != nil {
			return 0, err
		}
		num |= int(b&0x7F) << (7 * i)
		if b&0x80 == 0 {
			return num, nil
		}
	}
	return 0, fmt.Errorf("varint is too large")
}

func writeMCString(buf *bytes.Buffer, s string) {
	writeVarInt(buf, len(s))
	buf.WriteString(s)
}

func packMCPacket(payload []byte) []byte {
	var out bytes.Buffer
	writeVarInt(&out, len(payload))
	out.Write(payload)
	return out.Bytes()
}

func minecraftPing(host string, port int) (map[string]any, error) {
	addr := net.JoinHostPort(host, strconv.Itoa(port))
	conn, err := net.DialTimeout("tcp", addr, 4*time.Second)
	if err != nil {
		return nil, fmt.Errorf("connection failed: %v", err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(5 * time.Second))

	var handshake bytes.Buffer
	writeVarInt(&handshake, 0x00) // packet id: handshake
	writeVarInt(&handshake, 47)   // protocol version
	writeMCString(&handshake, host)
	_ = binary.Write(&handshake, binary.BigEndian, uint16(port))
	writeVarInt(&handshake, 1) // next state: status
	if _, err := conn.Write(packMCPacket(handshake.Bytes())); err != nil {
		return nil, fmt.Errorf("handshake failed: %v", err)
	}
	if _, err := conn.Write(packMCPacket([]byte{0x01, 0x00})); err != nil {
		return nil, fmt.Errorf("status request failed: %v", err)
	}

	r := bufio.NewReader(conn)
	length, err := readVarInt(r)
	if err != nil {
		return nil, fmt.Errorf("no Minecraft status response: %v", err)
	}
	if length <= 0 || length > 1<<20 {
		return nil, fmt.Errorf("invalid Minecraft response length")
	}
	data := make([]byte, length)
	if _, err := io.ReadFull(r, data); err != nil {
		return nil, fmt.Errorf("incomplete Minecraft response: %v", err)
	}
	pr := bufio.NewReader(bytes.NewReader(data))
	packetID, err := readVarInt(pr)
	if err != nil || packetID != 0x00 {
		return nil, fmt.Errorf("unexpected Minecraft response")
	}
	strLen, err := readVarInt(pr)
	if err != nil || strLen <= 0 || strLen > length {
		return nil, fmt.Errorf("invalid server status payload")
	}
	payload := make([]byte, strLen)
	if _, err := io.ReadFull(pr, payload); err != nil {
		return nil, fmt.Errorf("truncated server status payload")
	}
	var parsed struct {
		Version struct {
			Name string `json:"name"`
		} `json:"version"`
		Players struct {
			Online int `json:"online"`
			Max    int `json:"max"`
		} `json:"players"`
		Description any `json:"description"`
	}
	if err := json.Unmarshal(payload, &parsed); err != nil {
		return nil, fmt.Errorf("invalid server status JSON")
	}
	motd := ""
	switch d := parsed.Description.(type) {
	case string:
		motd = d
	case map[string]any:
		if t, ok := d["text"].(string); ok {
			motd = t
		}
		if extra, ok := d["extra"].([]any); ok {
			for _, part := range extra {
				if m, ok := part.(map[string]any); ok {
					if t, ok := m["text"].(string); ok {
						motd += t
					}
				}
			}
		}
	default:
		if b, err := json.Marshal(d); err == nil {
			motd = string(b)
		}
	}
	out := map[string]any{
		"version":       parsed.Version.Name,
		"playersOnline": parsed.Players.Online,
		"playersMax":    parsed.Players.Max,
		"motd":          motd,
	}
	return out, nil
}

func playitTestHandler(w http.ResponseWriter, r *http.Request) {
	var body struct {
		LocalPort  int    `json:"localPort"`
		Protocol   string `json:"protocol"`
		PublicHost string `json:"publicHost"`
		PublicPort int    `json:"publicPort"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}
	protocol := strings.ToLower(strings.TrimSpace(body.Protocol))
	if protocol == "" {
		protocol = "tcp"
	}
	status := collectPlayitStatus(body.LocalPort)

	mc := map[string]any{"supported": false, "reachable": false}
	if protocol == "tcp" {
		mc["supported"] = true
		if strings.TrimSpace(body.PublicHost) != "" && body.PublicPort > 0 {
			start := time.Now()
			info, err := minecraftPing(strings.TrimSpace(body.PublicHost), body.PublicPort)
			if err != nil {
				mc["error"] = err.Error()
			} else {
				mc["reachable"] = true
				mc["latencyMs"] = time.Since(start).Milliseconds()
				for k, v := range info {
					mc[k] = v
				}
			}
		} else {
			mc["error"] = "Public hostname and port were not provided."
		}
	} else {
		mc["error"] = "Automatic public reachability testing is only available for Minecraft Java (TCP). Test from an external Minecraft client."
	}
	status["minecraft"] = mc
	writeJSON(w, status)
}
