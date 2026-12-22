package main

import (
	"context"
	"bufio"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"path/filepath"
	"strings"

	"github.com/docker/docker/api/types"
	"github.com/docker/docker/pkg/stdcopy"
)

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
	if !filepath.IsAbs(p) {
		p = "/" + p
	}
	p = filepath.Clean(p)
	if strings.Contains(p, "..") || p == "" {
		return "", fmt.Errorf("invalid path")
	}
	if !strings.HasPrefix(p, "/") {
		return "", fmt.Errorf("invalid path")
	}
	return p, nil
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
	out, se, err := execInContainer(cid, []string{"find", p, "-mindepth", "1", "-maxdepth", "1", "-printf", "%y\t%s\t%T@\t%f\n"}, "")
	if err != nil || (strings.TrimSpace(out) == "" && strings.TrimSpace(se) != "") {
		// portable fallback for containers without GNU find
		fallback, _, _ := execInContainer(cid, []string{"sh", "-c", "cd \"$1\" || exit 1; for f in * .[!.]* ..?*; do [ -e \"$f\" ] || continue; if [ -d \"$f\" ]; then printf \"d\\t0\\t0\\t%s\\n\" \"$f\"; else printf \"f\\t0\\t0\\t%s\\n\" \"$f\"; fi; done", "_", p}, "")
		out = fallback
		se = ""
	}
	type entry struct {
		Name     string  `json:"name"`
		Path     string  `json:"path"`
		IsDir    bool    `json:"isDir"`
		Size     int64   `json:"size"`
		Modified float64 `json:"modified"`
	}
	var entries []entry
	sc := bufio.NewScanner(strings.NewReader(out))
	for sc.Scan() {
		line := sc.Text()
		fields := strings.Split(line, "\t")
		if len(fields) < 4 {
			continue
		}
		e := entry{Name: fields[3], Path: filepath.Join(p, fields[3]), Size: 0, Modified: 0}
		if fields[0] == "d" {
			e.IsDir = true
		}
		fmt.Sscan(fields[1], &e.Size)
		fmt.Sscan(fields[2], &e.Modified)
		entries = append(entries, e)
	}
	if se != "" && len(entries) == 0 {
		// maybe path invalid
	}
	w.Header().Set("Content-Type", "application/json")
	// ensure non-nil
	if entries == nil {
		entries = []entry{}
	}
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
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	out, se, err := execInContainer(cid, []string{"cat", p}, "")
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if se != "" {
		// still return stdout
	}
	w.Header().Set("Content-Type", "application/json")
	fmt.Fprintf(w, `{"path":%q,"content":%q}`, p, out)
}

func dockerFileWrite(w http.ResponseWriter, r *http.Request) {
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
	var body struct {
		Content string `json:"content"`
		Base64  string `json:"base64"`
	}
	// read body
	b, _ := io.ReadAll(r.Body)
	json.Unmarshal(b, &body)
	content := body.Content
	if body.Base64 != "" {
		dec, err := base64.StdEncoding.DecodeString(body.Base64)
		if err == nil {
			content = string(dec)
		}
	}
	if len(content) > 5*1024*1024 {
		http.Error(w, "content too large", http.StatusRequestEntityTooLarge)
		return
	}
	// write via cat
	_, se, err := execInContainer(cid, []string{"sh", "-c", "cat > " + shellQuote(p)}, content)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if se != "" {
		// ignore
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
	_, se, err := execInContainer(cid, []string{"rm", "-rf", p}, "")
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	_ = se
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
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	_, se, err := execInContainer(cid, []string{"mkdir", "-p", p}, "")
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	_ = se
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
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	to, err := sanitizePath(r.URL.Query().Get("to"))
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	_, se, err := execInContainer(cid, []string{"mv", from, to}, "")
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	_ = se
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
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	out, _, err := execInContainer(cid, []string{"base64", "-w0", p}, "")
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	dec, err := base64.StdEncoding.DecodeString(strings.TrimSpace(out))
	if err != nil {
		http.Error(w, "decode error", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", "attachment; filename="+filepath.Base(p))
	w.Write(dec)
}

func shellQuote(s string) string {
	return "'" + strings.ReplaceAll(s, "'", "'\\''") + "'"
}
