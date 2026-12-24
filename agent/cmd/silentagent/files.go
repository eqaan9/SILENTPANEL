package main

import (
	"bufio"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"path"
	"path/filepath"
	"strings"

	"github.com/docker/docker/api/types"
	"github.com/docker/docker/pkg/stdcopy"
)

const dataRoot = "/data"

// sanitizePath validates a logical path inside the server data directory and
// returns the normalized logical path (always starting with "/").
func sanitizePath(p string) (string, error) {
	p = strings.TrimSpace(p)
	if p == "" {
		p = "/"
	}
	if strings.ContainsRune(p, 0) {
		return "", fmt.Errorf("invalid path")
	}
	for _, r := range p {
		if r < 0x20 || r == 0x7f {
			return "", fmt.Errorf("invalid path")
		}
	}
	if strings.Contains(p, "..") {
		return "", fmt.Errorf("invalid path")
	}
	if !strings.HasPrefix(p, "/") {
		p = "/" + p
	}
	p = path.Clean(p)
	if p == "." {
		p = "/"
	}
	if strings.Contains(p, "..") || !strings.HasPrefix(p, "/") {
		return "", fmt.Errorf("invalid path")
	}
	return p, nil
}

// containerPath maps a logical path to the container's /data directory.
func containerPath(logical string) string {
	if logical == "/" {
		return dataRoot
	}
	return filepath.Join(dataRoot, logical)
}

func execInContainer(cid string, cmd []string, stdin string) (string, string, error) {
	ctx := context.Background()
	execCfg := types.ExecConfig{Cmd: cmd, AttachStdout: true, AttachStderr: true}
	if stdin != "" {
		execCfg.AttachStdin = true
	}
	execID, err := dockerClient.ContainerExecCreate(ctx, cid, execCfg)
	if err != nil {
		return "", "", err
	}
	attach, err := dockerClient.ContainerExecAttach(ctx, execID.ID, types.ExecStartCheck{})
	if err != nil {
		return "", "", err
	}
	defer attach.Close()
	if stdin != "" {
		io.WriteString(attach.Conn, stdin)
		if cw, ok := attach.Conn.(interface{ CloseWrite() error }); ok {
			cw.CloseWrite()
		}
	}
	var stdout, stderr strings.Builder
	stdcopy.StdCopy(&stdout, &stderr, attach.Reader)
	dockerClient.ContainerExecInspect(ctx, execID.ID)
	return stdout.String(), stderr.String(), nil
}

func dockerFileList(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	p, err := sanitizePath(r.URL.Query().Get("path"))
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	cp := containerPath(p)
	out, _, _ := execInContainer(cid, []string{"sh", "-c", "find \"$1\" -mindepth 1 -maxdepth 1 -printf '%y\\t%s\\t%T@\\t%f\\n' 2>/dev/null || (cd \"$1\" 2>/dev/null && for f in * .[!.]* ..?*; do [ -e \"$f\" ] || continue; if [ -d \"$f\" ]; then printf 'd\\t0\\t0\\t%s\\n' \"$f\"; else printf 'f\\t0\\t0\\t%s\\n' \"$f\"; fi; done)", "_", cp}, "")
	// Containers may not have GNU find; run the portable fallback directly if needed.
	if strings.TrimSpace(out) == "" {
		out, _, _ = execInContainer(cid, []string{"sh", "-c", "cd \"$1\" || exit 1; for f in * .[!.]* ..?*; do [ -e \"$f\" ] || continue; if [ -d \"$f\" ]; then printf 'd\\t0\\t0\\t%s\\n' \"$f\"; else printf 'f\\t0\\t0\\t%s\\n' \"$f\"; fi; done", "_", cp}, "")
	}
	type entry struct {
		Name     string  `json:"name"`
		Path     string  `json:"path"`
		IsDir    bool    `json:"isDir"`
		Size     int64   `json:"size"`
		Modified float64 `json:"modified"`
	}
	entries := []entry{}
	sc := bufio.NewScanner(strings.NewReader(out))
	for sc.Scan() {
		fields := strings.Split(sc.Text(), "\t")
		if len(fields) < 4 {
			continue
		}
		name := fields[3]
		rel, _ := sanitizePath(path.Join(p, name))
		e := entry{Name: name, Path: rel, Size: 0, Modified: 0}
		if fields[0] == "d" {
			e.IsDir = true
		}
		fmt.Sscan(fields[1], &e.Size)
		fmt.Sscan(fields[2], &e.Modified)
		entries = append(entries, e)
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(entries)
}

func dockerFileRead(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	p, err := sanitizePath(r.URL.Query().Get("path"))
	if err != nil || p == "/" {
		http.Error(w, "invalid path", http.StatusBadRequest)
		return
	}
	out, se, err := execInContainer(cid, []string{"sh", "-c", "test -f \"$1\" && cat \"$1\"", "_", containerPath(p)}, "")
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if out == "" && strings.TrimSpace(se) != "" {
		http.Error(w, se, http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"path": p, "content": out})
}

func dockerFileWrite(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	p, err := sanitizePath(r.URL.Query().Get("path"))
	if err != nil || p == "/" {
		http.Error(w, "invalid path", http.StatusBadRequest)
		return
	}
	var body struct {
		Content string `json:"content"`
		Base64  string `json:"base64"`
	}
	b, err := io.ReadAll(io.LimitReader(r.Body, 16*1024*1024))
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	json.Unmarshal(b, &body)
	content := body.Content
	if body.Base64 != "" {
		dec, err := base64.StdEncoding.DecodeString(body.Base64)
		if err != nil {
			http.Error(w, "invalid base64", http.StatusBadRequest)
			return
		}
		content = string(dec)
	}
	if len(content) > 10*1024*1024 {
		http.Error(w, "content too large", http.StatusRequestEntityTooLarge)
		return
	}
	cmd := "mkdir -p \"$(dirname \"$1\")\" && cat > \"$1\""
	_, se, err := execInContainer(cid, []string{"sh", "-c", cmd, "_", containerPath(p)}, content)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if strings.TrimSpace(se) != "" {
		http.Error(w, se, http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	fmt.Fprint(w, `{"ok":true}`)
}

func dockerFileDelete(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	p, err := sanitizePath(r.URL.Query().Get("path"))
	if err != nil || p == "/" {
		http.Error(w, "invalid path", http.StatusBadRequest)
		return
	}
	_, se, err := execInContainer(cid, []string{"rm", "-rf", containerPath(p)}, "")
	if err != nil || strings.TrimSpace(se) != "" {
		http.Error(w, "delete failed: "+se, http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	fmt.Fprint(w, `{"ok":true}`)
}

func dockerFileMkdir(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	p, err := sanitizePath(r.URL.Query().Get("path"))
	if err != nil {
		http.Error(w, "invalid path", http.StatusBadRequest)
		return
	}
	_, se, err := execInContainer(cid, []string{"mkdir", "-p", containerPath(p)}, "")
	if err != nil || strings.TrimSpace(se) != "" {
		http.Error(w, "mkdir failed: "+se, http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	fmt.Fprint(w, `{"ok":true}`)
}

func dockerFileRename(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	from, err := sanitizePath(r.URL.Query().Get("from"))
	if err != nil || from == "/" {
		http.Error(w, "invalid path", http.StatusBadRequest)
		return
	}
	to, err := sanitizePath(r.URL.Query().Get("to"))
	if err != nil || to == "/" {
		http.Error(w, "invalid path", http.StatusBadRequest)
		return
	}
	cmd := "test ! -e \"$2\" || { echo 'destination already exists' >&2; exit 1; }; mkdir -p \"$(dirname \"$2\")\" && mv \"$1\" \"$2\""
	_, se, err := execInContainer(cid, []string{"sh", "-c", cmd, "_", containerPath(from), containerPath(to)}, "")
	if err != nil || strings.TrimSpace(se) != "" {
		http.Error(w, "rename failed: "+se, http.StatusConflict)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	fmt.Fprint(w, `{"ok":true}`)
}

func dockerFileDownload(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	p, err := sanitizePath(r.URL.Query().Get("path"))
	if err != nil || p == "/" {
		http.Error(w, "invalid path", http.StatusBadRequest)
		return
	}
	out, se, err := execInContainer(cid, []string{"sh", "-c", "test -f \"$1\" && base64 -w0 \"$1\"", "_", containerPath(p)}, "")
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if strings.TrimSpace(out) == "" && strings.TrimSpace(se) != "" {
		http.Error(w, se, http.StatusNotFound)
		return
	}
	dec, err := base64.StdEncoding.DecodeString(strings.TrimSpace(out))
	if err != nil {
		http.Error(w, "decode error", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", "attachment; filename="+path.Base(p))
	w.Write(dec)
}

func shellQuote(s string) string {
	return "'" + strings.ReplaceAll(s, "'", "'\\''") + "'"
}
