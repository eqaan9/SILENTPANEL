package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"

	"github.com/docker/docker/api/types"
	"github.com/docker/docker/api/types/container"
	"github.com/docker/docker/api/types/filters"
	"github.com/docker/docker/client"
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
	ServerID    string            `json:"serverId"`
	Image       string            `json:"image"`
	Cmd         []string          `json:"cmd"`
	Env         []string          `json:"env"`
	MemoryMb    int64             `json:"memoryMb"`
	CPULimit    float64           `json:"cpuLimit"`
	DiskMb      int64             `json:"diskMb"`
	Ports       map[string]string `json:"ports"` // containerPort -> hostPort
	Binds       []string          `json:"binds"`
	WorkingDir  string            `json:"workingDir"`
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

	// port bindings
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
		Binds:        req.Binds,
		Resources: container.Resources{
			Memory:   memBytes,
			NanoCPUs: nanoCPUs,
		},
		RestartPolicy: container.RestartPolicy{Name: "unless-stopped"},
	}

	resp, err := dockerClient.ContainerCreate(ctx, cfg, hostCfg, nil, nil, "sp-"+req.ServerID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	json.NewEncoder(w).Encode(map[string]any{"containerId": resp.ID, "warnings": resp.Warnings})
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
		// try name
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
	dockerClient.ContainerStop(context.Background(), cid, container.StopOptions{Timeout: &timeout})
	json.NewEncoder(w).Encode(map[string]any{"ok": true})
}

func dockerKill(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	dockerClient.ContainerKill(context.Background(), cid, "KILL")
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
	dockerClient.ContainerRestart(context.Background(), cid, container.StopOptions{Timeout: &timeout})
	json.NewEncoder(w).Encode(map[string]any{"ok": true})
}

func dockerRemove(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	dockerClient.ContainerRemove(context.Background(), cid, container.RemoveOptions{Force: true, RemoveVolumes: false})
	json.NewEncoder(w).Encode(map[string]any{"ok": true})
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
	b, _ := io.ReadAll(resp.Body)
	w.Header().Set("Content-Type", "application/json")
	w.Write(b)
}

func dockerLogs(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	opts := container.LogsOptions{ShowStdout: true, ShowStderr: true, Tail: "200", Follow: false}
	rc, err := dockerClient.ContainerLogs(context.Background(), cid, opts)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer rc.Close()
	w.Header().Set("Content-Type", "text/plain")
	io.Copy(w, rc)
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
	execCfg := types.ExecConfig{Cmd: body.Cmd, AttachStdout: true, AttachStderr: true}
	execID, err := dockerClient.ContainerExecCreate(context.Background(), cid, execCfg)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	attach, err := dockerClient.ContainerExecAttach(context.Background(), execID.ID, types.ExecStartCheck{})
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer attach.Close()
	w.Header().Set("Content-Type", "text/plain")
	io.Copy(w, attach.Reader)
}
