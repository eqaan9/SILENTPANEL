package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
)

// dockerTps collects TPS/MSPT from a running Minecraft server through rcon.
func dockerTps(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	cid, err := containerIDFor(id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}

	resp := map[string]any{
		"available": false,
		"reason":    "TPS/MSPT not available from this server.",
		"source":    "rcon",
	}

	out, se, err := execInContainer(cid, []string{"rcon-cli", "--", "tps"}, "")
	if err != nil {
		resp["reason"] = "Could not run rcon command: " + err.Error()
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(resp)
		return
	}
	text := out
	if strings.TrimSpace(text) == "" {
		text = se
	}
	text = stripMinecraftColors(text)
	lower := strings.ToLower(text)
	if strings.Contains(lower, "unknown command") || strings.Contains(lower, "command not found") ||
		strings.Contains(lower, "connection refused") {
		resp["reason"] = "Server does not support the tps command via rcon."
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(resp)
		return
	}

	tpsVals := parseTPS(text)
	msptVals := parseMSPT(text)

	if msptVals == nil {
		out2, se2, err2 := execInContainer(cid, []string{"rcon-cli", "--", "mspt"}, "")
		if err2 == nil {
			text2 := stripMinecraftColors(out2)
			if strings.TrimSpace(text2) == "" {
				text2 = stripMinecraftColors(se2)
			}
			if v := parseMSPT(text2); v != nil {
				msptVals = v
			}
			if tpsVals == nil {
				if v := parseTPS(text2); v != nil {
					tpsVals = v
				}
			}
		}
	}

	if tpsVals == nil && msptVals == nil {
		resp["reason"] = "Server did not return TPS or MSPT values."
		if strings.TrimSpace(text) != "" {
			resp["raw"] = strings.TrimSpace(text)
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(resp)
		return
	}

	resp["available"] = true
	delete(resp, "reason")
	if tpsVals != nil {
		resp["tps"] = tpsVals
	}
	if msptVals != nil {
		resp["mspt"] = msptVals
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
}

// stripMinecraftColors removes ANSI escape codes and Minecraft color codes so
// parser regexes work on real console output such as "§a20.0, §a20.0, §a20.0".
func stripMinecraftColors(s string) string {
	reAnsi := regexp.MustCompile(`\x1b\[[0-9;]*[A-Za-z]`)
	reCode := regexp.MustCompile(`(?i)(?:§|&)[0-9a-fk-or]`)
	s = reAnsi.ReplaceAllString(s, "")
	return reCode.ReplaceAllString(s, "")
}

// parseTPS extracts TPS values. Supports Paper output:
// "TPS from last 1m, 5m, 15m: 20.0, 20.0, 20.0"
func parseTPS(text string) map[string]float64 {
	text = stripMinecraftColors(text)
	re := regexp.MustCompile(`(?i)TPS from last[^:]*:\s*([0-9*.,\s]+)`)
	m := re.FindStringSubmatch(text)
	if len(m) < 2 {
		// Some builds print only the values, for example "*20.0, *20.0, *20.0".
		re2 := regexp.MustCompile(`(?i)TPS[^0-9*]{0,80}([0-9]+\.?[0-9]*\s*,\s*[0-9]+\.?[0-9]*)`)
		m = re2.FindStringSubmatch(text)
		if len(m) < 2 {
			return nil
		}
	}
	parts := strings.Split(m[1], ",")
	vals := make([]float64, 0, len(parts))
	for _, p := range parts {
		p = strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(p), "*"))
		v, err := strconv.ParseFloat(p, 64)
		if err != nil {
			continue
		}
		vals = append(vals, v)
	}
	if len(vals) == 0 {
		return nil
	}
	out := map[string]float64{}
	if len(vals) > 0 {
		out["oneMin"] = vals[0]
	}
	if len(vals) > 1 {
		out["fiveMin"] = vals[1]
	}
	if len(vals) > 2 {
		out["fifteenMin"] = vals[2]
	}
	return out
}

// parseMSPT extracts MSPT values. Supports Paper output:
// "MSPT from last 5s, 1m, 5m: 2.1, 2.0, 2.0"
func parseMSPT(text string) map[string]float64 {
	text = stripMinecraftColors(text)
	re := regexp.MustCompile(`(?i)MSPT from last[^:]*:\s*([0-9*.,\s]+)`) 
	m := re.FindStringSubmatch(text)
	if len(m) < 2 {
		// Try generic "MSPT: x, y, z"
		re2 := regexp.MustCompile(`(?i)MSPT[:\s]+([0-9*.,\s]+)`)
		m = re2.FindStringSubmatch(text)
		if len(m) < 2 {
			return nil
		}
	}
	parts := strings.Split(m[1], ",")
	vals := make([]float64, 0, len(parts))
	for _, p := range parts {
		p = strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(p), "*"))
		v, err := strconv.ParseFloat(p, 64)
		if err != nil {
			continue
		}
		vals = append(vals, v)
	}
	if len(vals) == 0 {
		return nil
	}
	out := map[string]float64{}
	keys := []string{"fiveSec", "oneMin", "fiveMin"}
	for i, v := range vals {
		if i < len(keys) {
			out[keys[i]] = v
		}
	}
	return out
}

var _ = context.Background
var _ = fmt.Sprintf
