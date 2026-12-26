package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"

	"github.com/docker/docker/api/types/container"
	"github.com/docker/docker/api/types/image"
	"github.com/docker/docker/api/types/filters"
	"github.com/docker/docker/api/types/volume"
	"github.com/docker/docker/client"
	"github.com/docker/docker/pkg/stdcopy"
	"github.com/docker/go-connections/nat"
)

var dockerClient *client.Client

func initDocker() error {
	c, err := client.NewClientWithOpts(client.FromEnv, client.WithAPIVersionNegotiation())
	if err != nil {
		return err
	}
	dockerClient = c
	return nil
}

type CreateServerRequest struct {
	ServerID   string            `json:"serverId"`
	Image      string            `json:"image"`
	Cmd        []string          `json:"cmd"`
	Env        []string          `json:"env"`
	MemoryMb   int64             `json:"memoryMb"`
	CPULimit   float64           `json:"cpuLimit"`
	DiskMb     int64             `json:"diskMb"`
	Ports      map[string]string `json:"ports"` // containerPort -> hostPort
	Binds      []string          `json:"binds"`
	WorkingDir string            `json:"workingDir"`
}

func ensureVolume(name string) error {
	ctx := context.Background()
	_, err := dockerClient.VolumeCreate(ctx, volume.CreateOptions{Name: name, Labels: map[string]string{"silentpanel.volume": name}})
	if err != nil && !strings.Contains(strings.ToLower(err.Error()), "already exists") {
		return err
	}
	return nil
}


func ensureImage(ctx context.Context, ref string) error {
	_, _, err := dockerClient.ImageInspectWithRaw(ctx, ref)
	if err == nil {
		return nil
	}
	rc, err := dockerClient.ImagePull(ctx, ref, image.PullOptions{})
	if err != nil {
		return err
	}
	defer rc.Close()
	_, err = io.Copy(io.Discard, rc)
	return err
}

func dockerPullImage(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Image string `json:"image"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.Image) == "" {
		http.Error(w, "image is required", http.StatusBadRequest)
		return
	}
	if dockerClient == nil {
		if err := initDocker(); err != nil {
			http.Error(w, "docker unavailable: "+err.Error(), http.StatusServiceUnavailable)
			return
		}
	}
	ref := strings.TrimSpace(body.Image)
	if err := ensureImage(context.Background(), ref); err != nil {
		http.Error(w, "image pull: "+err.Error(), http.StatusInternalServerError)
		return
	}
	json.NewEncoder(w).Encode(map[string]any{"ok": true, "image": ref})
}

// dockerVolumeClean removes selected files from the server volume with a small
// helper container. It works while the Minecraft container is stopped or
// missing and never deletes the backup directory unless explicitly named.
func dockerVolumeClean(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var body struct {
		Paths            []string `json:"paths"`
		Globs            []string `json:"globs"`
		AllExceptBackups bool     `json:"allExceptBackups"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}
	if dockerClient == nil {
		if err := initDocker(); err != nil {
			http.Error(w, "docker unavailable: "+err.Error(), http.StatusServiceUnavailable)
			return
		}
	}
	var script strings.Builder
	script.WriteString("set -e\n")
	if body.AllExceptBackups {
		script.WriteString("find /data -mindepth 1 -maxdepth 1 ! -name .silentpanel-backups -exec rm -rf -- {} +\n")
	}
	clean := 0
	for _, p := range body.Paths {
		rel := strings.TrimSpace(p)
		rel = strings.TrimPrefix(rel, "/")
		if rel == "" || strings.Contains(rel, "..") || strings.ContainsAny(rel, " \t\r\n'\"`$;&|<>()") {
			http.Error(w, "invalid clean path", http.StatusBadRequest)
			return
		}
		if strings.HasPrefix(rel, ".silentpanel-backups") {
			http.Error(w, "backup directory is protected", http.StatusBadRequest)
			return
		}
		script.WriteString("rm -rf -- " + shellQuote("/data/"+rel) + "\n")
		clean++
	}
	for _, g := range body.Globs {
		pat := strings.TrimSpace(g)
		if pat == "" || strings.Contains(pat, "/") || strings.Contains(pat, "..") || strings.ContainsAny(pat, " \t\r\n'\"`$;&|<>()") {
			http.Error(w, "invalid clean glob", http.StatusBadRequest)
			return
		}
		script.WriteString("find /data -maxdepth 1 -name " + shellQuote(pat) + " -exec rm -rf -- {} +\n")
		clean++
	}
	if !body.AllExceptBackups && clean == 0 {
		http.Error(w, "nothing to clean", http.StatusBadRequest)
		return
	}
	ctx := context.Background()
	if err := ensureImage(ctx, "alpine:3.19"); err != nil {
		http.Error(w, "helper image pull: "+err.Error(), http.StatusInternalServerError)
		return
	}
	volumeName := "sp-data-" + id
	if err := ensureVolume(volumeName); err != nil {
		http.Error(w, "volume: "+err.Error(), http.StatusInternalServerError)
		return
	}
	cfg := &container.Config{
		Image:  "alpine:3.19",
		Cmd:    []string{"sh", "-c", script.String()},
		Labels: map[string]string{"silentpanel.cleanup": id},
	}
	hostCfg := &container.HostConfig{
		Binds:         []string{volumeName + ":/data"},
		RestartPolicy: container.RestartPolicy{Name: "no"},
	}
	resp, err := dockerClient.ContainerCreate(ctx, cfg, hostCfg, nil, nil, "")
	if err != nil {
		http.Error(w, "helper create: "+err.Error(), http.StatusInternalServerError)
		return
	}
	defer dockerClient.ContainerRemove(ctx, resp.ID, container.RemoveOptions{Force: true})
	if err := dockerClient.ContainerStart(ctx, resp.ID, container.StartOptions{}); err != nil {
		http.Error(w, "helper start: "+err.Error(), http.StatusInternalServerError)
		return
	}
	statusCh, errCh := dockerClient.ContainerWait(ctx, resp.ID, container.WaitConditionNotRunning)
	select {
	case err := <-errCh:
		if err != nil {
			http.Error(w, "helper wait: "+err.Error(), http.StatusInternalServerError)
			return
		}
	case st := <-statusCh:
		if st.StatusCode != 0 {
			http.Error(w, fmt.Sprintf("clean failed (exit %d)", st.StatusCode), http.StatusInternalServerError)
			return
		}
	}
	json.NewEncoder(w).Encode(map[string]any{"ok": true})
}

func dockerCreate(w http.ResponseWriter, r *http.Request) {
	var req CreateServerRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if req.Image == "" {
		req.Image = "itzg/minecraft-server:latest"
	}
	ctx := context.Background()

	if dockerClient == nil {
		if err := initDocker(); err != nil {
			http.Error(w, "docker unavailable: "+err.Error(), http.StatusServiceUnavailable)
			return
		}
	}

	if err := ensureImage(ctx, req.Image); err != nil {
		http.Error(w, "image pull: "+err.Error(), http.StatusInternalServerError)
		return
	}

	volumeName := "sp-data-" + req.ServerID
	if err := ensureVolume(volumeName); err != nil {
		http.Error(w, "volume: "+err.Error(), http.StatusInternalServerError)
		return
	}

	exposed := nat.PortSet{}
	bindings := nat.PortMap{}
	for cport, hport := range req.Ports {
		p := nat.Port(cport)
		exposed[p] = struct{}{}
		bindings[p] = []nat.PortBinding{{HostIP: "0.0.0.0", HostPort: hport}}
	}
	if len(exposed) == 0 {
		p := nat.Port("25565/tcp")
		exposed[p] = struct{}{}
	}

	memBytes := req.MemoryMb * 1024 * 1024
	if memBytes == 0 {
		memBytes = 1024 * 1024 * 1024
	}
	nanoCPUs := int64(req.CPULimit * 1e9)
	if nanoCPUs == 0 {
		nanoCPUs = 1e9
	}

	binds := append([]string{volumeName + ":/data"}, req.Binds...)
	cfg := &container.Config{
		Image:        req.Image,
		Cmd:          req.Cmd,
		Env:          req.Env,
		ExposedPorts: exposed,
		WorkingDir:   req.WorkingDir,
		Labels:       map[string]string{"silentpanel.server": req.ServerID},
	}
	hostCfg := &container.HostConfig{
		PortBindings: bindings,
		Binds:        binds,
		Resources: container.Resources{
			Memory:   memBytes,
			NanoCPUs: nanoCPUs,
		},
		RestartPolicy: container.RestartPolicy{Name: "unless-stopped"},
	}

	// Remove a stale container with the same name before creating a new one.
	if old, err := containerIDFor(req.ServerID); err == nil && old != "" {
		_ = dockerClient.ContainerRemove(ctx, old, container.RemoveOptions{Force: true, RemoveVolumes: false})
	}

	resp, err := dockerClient.ContainerCreate(ctx, cfg, hostCfg, nil, nil, "sp-"+req.ServerID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	json.NewEncoder(w).Encode(map[string]any{"containerId": resp.ID, "warnings": resp.Warnings, "volume": volumeName})
}

func containerIDFor(serverID string) (string, error) {
	ctx := context.Background()
	f := filters.NewArgs()
	f.Add("label", "silentpanel.server="+serverID)
	list, err := dockerClient.ContainerList(ctx, container.ListOptions{All: true, Filters: f})
	if err != nil {
		return "", err
	}
	if len(list) == 0 {
		list, err = dockerClient.ContainerList(ctx, container.ListOptions{All: true, Filters: filters.NewArgs(filters.Arg("name", "sp-"+serverID))})
		if err != nil || len(list) == 0 {
			return "", fmt.Errorf("container not found")
		}
	}
	return list[0].ID, nil
}

func dockerStart(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	if err := dockerClient.ContainerStart(context.Background(), cid, container.StartOptions{}); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	json.NewEncoder(w).Encode(map[string]any{"ok": true})
}

func dockerStop(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	timeout := 30
	if err := dockerClient.ContainerStop(context.Background(), cid, container.StopOptions{Timeout: &timeout}); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	json.NewEncoder(w).Encode(map[string]any{"ok": true})
}

func dockerKill(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	if err := dockerClient.ContainerKill(context.Background(), cid, "KILL"); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	json.NewEncoder(w).Encode(map[string]any{"ok": true})
}

func dockerRestart(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	timeout := 30
	if err := dockerClient.ContainerRestart(context.Background(), cid, container.StopOptions{Timeout: &timeout}); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	json.NewEncoder(w).Encode(map[string]any{"ok": true})
}

func dockerRemove(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	if err := dockerClient.ContainerRemove(context.Background(), cid, container.RemoveOptions{Force: true, RemoveVolumes: false}); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	json.NewEncoder(w).Encode(map[string]any{"ok": true})
}

func dockerInspect(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	info, err := dockerClient.ContainerInspect(context.Background(), cid)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	state := "offline"
	if info.State != nil {
		switch {
		case info.State.Running:
			state = "running"
		case info.State.Restarting || info.State.Status == "restarting":
			state = "starting"
		case info.State.OOMKilled || (info.State.ExitCode != 0 && !info.State.Running):
			state = "crashed"
		case info.State.Dead:
			state = "error"
		}
	}
	json.NewEncoder(w).Encode(map[string]any{"state": state, "running": info.State != nil && info.State.Running, "exitCode": func() int {
		if info.State != nil {
			return info.State.ExitCode
		}
		return 0
	}()})
}

func dockerStats(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	resp, err := dockerClient.ContainerStats(context.Background(), cid, false)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer resp.Body.Close()
	var raw struct {
		CPUStats struct {
			CPUUsage struct {
				TotalUsage uint64 `json:"total_usage"`
			} `json:"cpu_usage"`
			SystemUsage uint64 `json:"system_cpu_usage"`
			OnlineCPUs  uint32 `json:"online_cpus"`
		} `json:"cpu_stats"`
		PreCPUStats struct {
			CPUUsage struct {
				TotalUsage uint64 `json:"total_usage"`
			} `json:"cpu_usage"`
			SystemUsage uint64 `json:"system_cpu_usage"`
		} `json:"precpu_stats"`
		MemoryStats struct {
			Usage uint64            `json:"usage"`
			Limit uint64            `json:"limit"`
			Stats map[string]uint64 `json:"stats"`
		} `json:"memory_stats"`
		Networks map[string]struct {
			RxBytes uint64 `json:"rx_bytes"`
			TxBytes uint64 `json:"tx_bytes"`
		} `json:"networks"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	cpuDelta := float64(raw.CPUStats.CPUUsage.TotalUsage) - float64(raw.PreCPUStats.CPUUsage.TotalUsage)
	sysDelta := float64(raw.CPUStats.SystemUsage) - float64(raw.PreCPUStats.SystemUsage)
	cpus := float64(raw.CPUStats.OnlineCPUs)
	if cpus == 0 {
		cpus = 1
	}
	cpuPercent := 0.0
	if sysDelta > 0 && cpuDelta > 0 {
		cpuPercent = (cpuDelta / sysDelta) * cpus * 100
	}
	memUsed := raw.MemoryStats.Usage
	if cache, ok := raw.MemoryStats.Stats["inactive_file"]; ok && cache < memUsed {
		memUsed -= cache
	}
	// Report actual container disk usage where the Docker API supports it.
	var diskUsed int64
	if du, err := dockerClient.ContainerInspect(context.Background(), cid); err == nil && du.SizeRw != nil {
		diskUsed = *du.SizeRw
	}
	rx, tx := uint64(0), uint64(0)
	for _, n := range raw.Networks {
		rx += n.RxBytes
		tx += n.TxBytes
	}
	json.NewEncoder(w).Encode(map[string]any{
		"cpuPercent":    cpuPercent,
		"memoryUsedMb":  memUsed / (1024 * 1024),
		"memoryLimitMb": raw.MemoryStats.Limit / (1024 * 1024),
		"diskUsedMb":    diskUsed / (1024 * 1024),
		"networkRx":     rx,
		"networkTx":     tx,
	})
}

func dockerLogs(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	tail := r.URL.Query().Get("tail")
	if tail == "" {
		tail = "200"
	}
	opts := container.LogsOptions{ShowStdout: true, ShowStderr: true, Tail: tail, Follow: false}
	rc, err := dockerClient.ContainerLogs(context.Background(), cid, opts)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer rc.Close()
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	var stdout, stderr strings.Builder
	if _, err := stdcopy.StdCopy(&stdout, &stderr, rc); err != nil {
		// Fall back to raw output if the stream is not multiplexed.
		io.Copy(w, io.MultiReader(strings.NewReader(stdout.String()+stderr.String())))
		return
	}
	io.WriteString(w, stdout.String()+stderr.String())
}

func dockerExec(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	var body struct {
		Cmd []string `json:"cmd"`
	}
	json.NewDecoder(r.Body).Decode(&body)
	if len(body.Cmd) == 0 {
		body.Cmd = []string{"/bin/sh", "-c", "echo ok"}
	}
	out, se, err := execInContainer(cid, body.Cmd, "")
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"output": out, "stderr": se})
}

// dockerCommand sends a command to the Minecraft server console through rcon-cli.
func dockerCommand(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	var body struct {
		Command string `json:"command"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.Command) == "" {
		http.Error(w, "command required", http.StatusBadRequest)
		return
	}
	out, se, err := execInContainer(cid, []string{"rcon-cli", "--", body.Command}, "")
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if out == "" {
		out = se
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"output": out})
}

type backupRequest struct {
	Name string `json:"name"`
}

func dockerBackup(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	var body backupRequest
	json.NewDecoder(r.Body).Decode(&body)
	if body.Name == "" || strings.Contains(body.Name, "..") || strings.ContainsAny(body.Name, "/ \t\n") {
		http.Error(w, "invalid backup name", http.StatusBadRequest)
		return
	}
	archive := "/data/.silentpanel-backups/" + body.Name + ".tar.gz"
	cmd := fmt.Sprintf("mkdir -p /data/.silentpanel-backups && tar czf %s --exclude=.silentpanel-backups -C /data . && sha256sum %s && stat -c %%s %s", shellQuote(archive), shellQuote(archive), shellQuote(archive))
	out, se, err := execInContainer(cid, []string{"sh", "-c", cmd}, "")
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if strings.TrimSpace(out) == "" {
		http.Error(w, "backup failed: "+se, http.StatusInternalServerError)
		return
	}
	lines := strings.Split(strings.TrimSpace(out), "\n")
	result := map[string]any{"location": archive, "checksum": "", "size": 0}
	if len(lines) > 0 {
		fields := strings.Fields(lines[0])
		if len(fields) > 0 {
			result["checksum"] = fields[0]
		}
	}
	if len(lines) > 1 {
		var size int64
		fmt.Sscan(strings.TrimSpace(lines[len(lines)-1]), &size)
		result["size"] = size
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(result)
}

func dockerBackupRestore(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	var body struct {
		Location string `json:"location"`
	}
	json.NewDecoder(r.Body).Decode(&body)
	if !strings.HasPrefix(body.Location, "/data/.silentpanel-backups/") || strings.Contains(body.Location, "..") {
		http.Error(w, "invalid backup location", http.StatusBadRequest)
		return
	}
	cmd := fmt.Sprintf("tar xzf %s -C /data", shellQuote(body.Location))
	_, se, err := execInContainer(cid, []string{"sh", "-c", cmd}, "")
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if strings.TrimSpace(se) != "" {
		http.Error(w, "restore failed: "+se, http.StatusInternalServerError)
		return
	}
	json.NewEncoder(w).Encode(map[string]any{"ok": true})
}

func dockerBackupDelete(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	location := r.URL.Query().Get("location")
	if !strings.HasPrefix(location, "/data/.silentpanel-backups/") || strings.Contains(location, "..") {
		http.Error(w, "invalid backup location", http.StatusBadRequest)
		return
	}
	_, se, err := execInContainer(cid, []string{"rm", "-f", location}, "")
	if err != nil || strings.TrimSpace(se) != "" {
		http.Error(w, "delete failed: "+se, http.StatusInternalServerError)
		return
	}
	json.NewEncoder(w).Encode(map[string]any{"ok": true})
}

func dockerBackupVerify(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	var body struct {
		Location string `json:"location"`
		Checksum string `json:"checksum"`
	}
	json.NewDecoder(r.Body).Decode(&body)
	if !strings.HasPrefix(body.Location, "/data/.silentpanel-backups/") || strings.Contains(body.Location, "..") {
		http.Error(w, "invalid backup location", http.StatusBadRequest)
		return
	}
	out, se, err := execInContainer(cid, []string{"sh", "-c", "sha256sum " + shellQuote(body.Location)}, "")
	if err != nil || strings.TrimSpace(out) == "" {
		http.Error(w, "verify failed: "+se, http.StatusInternalServerError)
		return
	}
	actual := strings.Fields(strings.TrimSpace(out))[0]
	json.NewEncoder(w).Encode(map[string]any{"ok": actual == body.Checksum, "checksum": actual})
}
