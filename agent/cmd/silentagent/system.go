package main

import (
	"bufio"
	"os"
	"strconv"
	"strings"
	"syscall"
)

type SystemInfo struct {
	CPUPercent  float64 `json:"cpuPercent"`
	RAMUsedMb   int     `json:"ramUsedMb"`
	RAMTotalMb  int     `json:"ramTotalMb"`
	DiskUsedGb  float64 `json:"diskUsedGb"`
	DiskTotalGb float64 `json:"diskTotalGb"`
	NetworkRx   uint64  `json:"networkRx"`
	NetworkTx   uint64  `json:"networkTx"`
	Hostname    string  `json:"hostname"`
}

func readSystemInfo() SystemInfo {
	info := SystemInfo{}
	// hostname
	if h, err := os.Hostname(); err == nil {
		info.Hostname = h
	}
	// memory
	f, _ := os.Open("/proc/meminfo")
	defer f.Close()
	sc := bufio.NewScanner(f)
	var total, avail uint64
	for sc.Scan() {
		line := sc.Text()
		fields := strings.Fields(line)
		if len(fields) < 2 {
			continue
		}
		val, _ := strconv.ParseUint(fields[1], 10, 64)
		switch fields[0] {
		case "MemTotal:":
			total = val
		case "MemAvailable:":
			avail = val
		}
	}
	info.RAMTotalMb = int(total / 1024)
	info.RAMUsedMb = int((total - avail) / 1024)

	// disk
	var stat syscall.Statfs_t
	if err := syscall.Statfs("/", &stat); err == nil {
		totalBytes := stat.Blocks * uint64(stat.Bsize)
		freeBytes := stat.Bfree * uint64(stat.Bsize)
		info.DiskTotalGb = float64(totalBytes) / (1024 * 1024 * 1024)
		info.DiskUsedGb = float64(totalBytes-freeBytes) / (1024 * 1024 * 1024)
	}

	// cpu percent (approx via loadavg)
	data, _ := os.ReadFile("/proc/loadavg")
	fields := strings.Fields(string(data))
	if len(fields) > 0 {
		if v, err := strconv.ParseFloat(fields[0], 64); err == nil {
			info.CPUPercent = v * 100
		}
	}
	return info
}

func (s SystemInfo) toMetrics() map[string]any {
	return map[string]any{
		"cpuPercent":  s.CPUPercent,
		"ramUsedMb":   s.RAMUsedMb,
		"ramTotalMb":  s.RAMTotalMb,
		"diskUsedGb":  s.DiskUsedGb,
		"diskTotalGb": s.DiskTotalGb,
		"networkRx":   s.NetworkRx,
		"networkTx":   s.NetworkTx,
	}
}
