package main

import (
	"bufio"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"strings"

	"github.com/docker/docker/api/types"
	"github.com/docker/docker/api/types/container"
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
		// Fall back to docker cp for stopped containers.
		tmp, terr := os.CreateTemp("", "silentpanel-read-*")
		if terr != nil {
			http.Error(w, terr.Error(), http.StatusInternalServerError)
			return
		}
		tmp.Close()
		os.Remove(tmp.Name())
		cpCmd := exec.Command("docker", "cp", cid+":"+containerPath(p), tmp.Name())
		if outb, cpErr := cpCmd.CombinedOutput(); cpErr != nil {
			http.Error(w, string(outb), http.StatusInternalServerError)
			return
		}
		data, rerr := os.ReadFile(tmp.Name())
		os.Remove(tmp.Name())
		if rerr != nil {
			http.Error(w, rerr.Error(), http.StatusInternalServerError)
			return
		}
		out = string(data)
		se = ""
		err = nil
	}
	if out == "" && strings.TrimSpace(se) != "" {
		http.Error(w, se, http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"path": p, "content": out})
}

// runVolumeHelper runs a short command in a small helper container that mounts
// the server's persistent volume. It works while the game container is stopped.
func runVolumeHelper(serverID string, args []string, payload []byte) error {
	ctx := context.Background()
	if err := ensureImage(ctx, "alpine:3.19"); err != nil {
		return err
	}
	volumeName := "sp-data-" + serverID
	if err := ensureVolume(volumeName); err != nil {
		return err
	}
	var tmpName string
	if payload != nil {
		tmp, err := os.CreateTemp("", "silentpanel-volume-*")
		if err != nil {
			return err
		}
		tmpName = tmp.Name()
		if _, err := tmp.Write(payload); err != nil {
			tmp.Close()
			os.Remove(tmpName)
			return err
		}
		tmp.Close()
		defer os.Remove(tmpName)
	}
	cfg := &container.Config{
		Image:  "alpine:3.19",
		Cmd:    args,
		Labels: map[string]string{"silentpanel.volume-helper": serverID},
	}
	hostCfg := &container.HostConfig{
		Binds:         []string{volumeName + ":/data"},
		RestartPolicy: container.RestartPolicy{Name: "no"},
	}
	resp, err := dockerClient.ContainerCreate(ctx, cfg, hostCfg, nil, nil, "")
	if err != nil {
		return err
	}
	defer dockerClient.ContainerRemove(ctx, resp.ID, container.RemoveOptions{Force: true})
	if tmpName != "" {
		if out, cpErr := exec.Command("docker", "cp", tmpName, resp.ID+":/payload").CombinedOutput(); cpErr != nil {
			return fmt.Errorf("helper copy: %s", strings.TrimSpace(string(out)))
		}
	}
	if err := dockerClient.ContainerStart(ctx, resp.ID, container.StartOptions{}); err != nil {
		return err
	}
	statusCh, errCh := dockerClient.ContainerWait(ctx, resp.ID, container.WaitConditionNotRunning)
	select {
	case err := <-errCh:
		if err != nil {
			return err
		}
	case st := <-statusCh:
		if st.StatusCode != 0 {
			return fmt.Errorf("helper exited with status %d", st.StatusCode)
		}
	}
	return nil
}

// writeToVolume writes a file into the server volume while the game container
// is stopped, so file writes and add-on installs work without starting it.
func writeToVolume(serverID, logicalPath string, content []byte) error {
	rel := strings.TrimPrefix(logicalPath, "/")
	cmd := "mkdir -p \"$(dirname \"$1\")\" && cp /payload \"$1\""
	return runVolumeHelper(serverID, []string{"sh", "-c", cmd, "_", "/data/" + rel}, content)
}

func mkdirInVolume(serverID, logicalPath string) error {
	rel := strings.TrimPrefix(logicalPath, "/")
	return runVolumeHelper(serverID, []string{"mkdir", "-p", "/data/" + rel}, nil)
}

func appendToVolume(serverID, logicalPath string, content []byte) error {
	rel := strings.TrimPrefix(logicalPath, "/")
	cmd := "mkdir -p \"$(dirname \"$1\")\" && cat /payload >> \"$1\""
	return runVolumeHelper(serverID, []string{"sh", "-c", cmd, "_", "/data/" + rel}, content)
}

func removeInVolume(serverID, logicalPath string) error {
	rel := strings.TrimPrefix(logicalPath, "/")
	return runVolumeHelper(serverID, []string{"rm", "-rf", "/data/" + rel}, nil)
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
	if err != nil || strings.TrimSpace(se) != "" {
		// Stopped containers cannot run exec. Write through the persistent data
		// volume first; this also creates missing parent folders such as /plugins.
		verr := writeToVolume(id, p, []byte(content))
		if verr != nil {
			// Last fallback: docker cp into the stopped container.
			tmp, terr := os.CreateTemp("", "silentpanel-write-*")
			if terr != nil {
				http.Error(w, terr.Error(), http.StatusInternalServerError)
				return
			}
			if _, werr := tmp.WriteString(content); werr != nil {
				tmp.Close()
				os.Remove(tmp.Name())
				http.Error(w, werr.Error(), http.StatusInternalServerError)
				return
			}
			tmp.Close()
			cpCmd := exec.Command("docker", "cp", tmp.Name(), cid+":"+containerPath(p))
			out, cpErr := cpCmd.CombinedOutput()
			os.Remove(tmp.Name())
			if cpErr != nil {
				msg := string(out)
				if msg == "" && err != nil { msg = err.Error() }
				if strings.TrimSpace(se) != "" { msg = se }
				msg = strings.TrimSpace(msg + "; volume write: " + verr.Error())
				http.Error(w, "write failed: "+msg, http.StatusInternalServerError)
				return
			}
		}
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
		if verr := removeInVolume(id, p); verr != nil {
			http.Error(w, "delete failed: "+se+" "+verr.Error(), http.StatusInternalServerError)
			return
		}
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
		if verr := mkdirInVolume(id, p); verr != nil {
			http.Error(w, "mkdir failed: "+se+" "+verr.Error(), http.StatusInternalServerError)
			return
		}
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

// dockerFileAppend appends raw bytes to a file inside the container, creating
// parent directories as needed. It is used by chunked uploads so large files
// never have to be buffered as one request.
func dockerFileAppend(w http.ResponseWriter, r *http.Request) {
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
	raw, err := io.ReadAll(io.LimitReader(r.Body, 16*1024*1024))
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	var payload struct {
		Data    string `json:"data"`
		Content string `json:"content"`
	}
	data := raw
	if len(raw) > 0 && raw[0] == '{' {
		if json.Unmarshal(raw, &payload) == nil {
			if payload.Data != "" {
				dec, err := base64.StdEncoding.DecodeString(payload.Data)
				if err != nil {
					http.Error(w, "invalid base64", http.StatusBadRequest)
					return
				}
				data = dec
			} else if payload.Content != "" {
				data = []byte(payload.Content)
			}
		}
	}
	  cmd := "mkdir -p \"$(dirname \"$1\")\" && cat >> \"$1\""
	_, se, err := execInContainer(cid, []string{"sh", "-c", cmd, "_", containerPath(p)}, string(data))
	if err != nil || strings.TrimSpace(se) != "" {
		// Stopped container: append through the data volume helper.
		if verr := appendToVolume(id, p, data); verr != nil {
			msg := se
			if msg == "" && err != nil { msg = err.Error() }
			http.Error(w, "append failed: "+strings.TrimSpace(msg+" "+verr.Error()), http.StatusInternalServerError)
			return
		}
	}
	w.Header().Set("Content-Type", "application/json")
	fmt.Fprintf(w, `{"ok":true,"bytes":%d}`, len(data))
}

// dockerFileMerge concatenates uploaded chunk files into a single final file and
// removes the temporary chunk directory. Chunk files are named <index>.part.
func dockerFileMerge(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	var body struct {
		UploadID string `json:"uploadId"`
		FinalPath string `json:"finalPath"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if body.UploadID == "" || body.FinalPath == "" {
		http.Error(w, "uploadId and finalPath required", http.StatusBadRequest)
		return
	}
	uid := body.UploadID
	if strings.ContainsAny(uid, "/\\.. ") {
		http.Error(w, "invalid upload id", http.StatusBadRequest)
		return
	}
	fp, err := sanitizePath(body.FinalPath)
	if err != nil || fp == "/" {
		http.Error(w, "invalid final path", http.StatusBadRequest)
		return
	}
	partsDir := containerPath("/.silentpanel-uploads/" + uid)
	final := containerPath(fp)
	  cmd := fmt.Sprintf("mkdir -p \"$(dirname \"%s\")\" && (ls %s/*.part >/dev/null 2>&1 || exit 1) && cat $(ls -v %s/*.part) > %s && rm -rf %s", final, shellQuote(partsDir), shellQuote(partsDir), shellQuote(final), shellQuote(partsDir))
	_, se, err := execInContainer(cid, []string{"sh", "-c", cmd}, "")
	if err != nil || strings.TrimSpace(se) != "" {
		// Merge through the data volume when the game container is stopped.
		volParts := "/data/.silentpanel-uploads/" + uid
		volFinal := "/data/" + strings.TrimPrefix(fp, "/")
		vcmd := fmt.Sprintf("set -e; mkdir -p \"$(dirname \"%s\")\" && (ls %s/*.part >/dev/null 2>&1 || exit 1) && cat $(ls -v %s/*.part) > \"%s\" && rm -rf \"%s\"", volFinal, shellQuote(volParts), shellQuote(volParts), volFinal, volParts)
		if verr := runVolumeHelper(id, []string{"sh", "-c", vcmd}, nil); verr != nil {
			http.Error(w, "merge failed: "+strings.TrimSpace(se+" "+verr.Error()), http.StatusInternalServerError)
			return
		}
	}
	w.Header().Set("Content-Type", "application/json")
	fmt.Fprint(w, `{"ok":true}`)
}

// dockerUploadCleanup removes a temporary upload directory.
func dockerUploadCleanup(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	uid := r.URL.Query().Get("uploadId")
	if uid == "" || strings.ContainsAny(uid, "/\\.. ") {
		http.Error(w, "invalid upload id", http.StatusBadRequest)
		return
	}
	  _, se, err := execInContainer(cid, []string{"rm", "-rf", containerPath("/.silentpanel-uploads/" + uid)}, "")
	if err != nil || strings.TrimSpace(se) != "" {
		if verr := removeInVolume(id, "/.silentpanel-uploads/"+uid); verr != nil {
			http.Error(w, "cleanup failed: "+strings.TrimSpace(se+" "+verr.Error()), http.StatusInternalServerError)
			return
		}
	}
	w.Header().Set("Content-Type", "application/json")
	fmt.Fprint(w, `{"ok":true}`)
}

func shellQuote(s string) string {
	return "'" + strings.ReplaceAll(s, "'", "'\\''") + "'"
}
