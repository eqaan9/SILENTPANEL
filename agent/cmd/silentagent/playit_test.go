package main

import (
	"bufio"
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestInterpretPlayitLogsConnected(t *testing.T) {
	lines := []string{
		"starting playit agent",
		`playit connected; tunnels loaded tunnel_count=2 account_status="verified"`,
	}
	res := interpretPlayitLogs(lines)
	if !res.connected {
		t.Fatal("expected connected state from real connected marker")
	}
	if res.tunnelCount != 2 {
		t.Fatalf("expected tunnel_count=2, got %d", res.tunnelCount)
	}
	if res.authError != "" {
		t.Fatalf("unexpected auth error: %q", res.authError)
	}
}

func TestInterpretPlayitLogsNotOnlineWithoutMarker(t *testing.T) {
	res := interpretPlayitLogs([]string{"starting playit agent", "connecting to control relay"})
	if res.connected {
		t.Fatal("must not report connected without the connected marker")
	}
	if res.tunnelCount != 0 {
		t.Fatalf("expected zero tunnels, got %d", res.tunnelCount)
	}
}

func TestInterpretPlayitLogsAuthFailureAfterConnect(t *testing.T) {
	lines := []string{
		`playit connected; tunnels loaded tunnel_count=1`,
		`ERROR failed to authenticate: invalid agent secret`,
	}
	res := interpretPlayitLogs(lines)
	if res.connected {
		t.Fatal("a later authentication failure must override an older connected line")
	}
	if res.authError == "" {
		t.Fatal("expected auth error text")
	}
}

func TestInterpretPlayitLogsAuthFailureBeforeConnect(t *testing.T) {
	lines := []string{
		`ERROR failed to authenticate: invalid agent secret`,
		`playit connected; tunnels loaded tunnel_count=1`,
	}
	res := interpretPlayitLogs(lines)
	if !res.connected {
		t.Fatal("a new connected session after an auth error should report connected")
	}
}

func TestInterpretPlayitLogsLastErrorLine(t *testing.T) {
	res := interpretPlayitLogs([]string{"some info", "ERROR relay dial failed"})
	if res.connected || res.authError != "" {
		t.Fatal("unexpected connected or auth state")
	}
	if !strings.Contains(res.errorLine, "relay dial failed") {
		t.Fatalf("expected error line, got %q", res.errorLine)
	}
}

func TestTrimLogLine(t *testing.T) {
	long := "x" + strings.Repeat("a", 400)
	if got := trimLogLine(" " + long + "\r\n"); len(got) != 300 {
		t.Fatalf("expected 300 characters, got %d", len(got))
	}
	if got := trimLogLine("  hello\r\n"); got != "hello" {
		t.Fatalf("unexpected trim result %q", got)
	}
}

func TestEnsurePlayitSecretFilePermissions(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("SILENTPANEL_PLAYIT_DIR", dir)
	if playitSecretConfigured() {
		t.Fatal("secret must not be configured before writing")
	}
	path, err := ensurePlayitSecretFile("  secret-value-123  \n")
	if err != nil {
		t.Fatal(err)
	}
	if path != filepath.Join(dir, "secret") {
		t.Fatalf("unexpected path %q", path)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0600 {
		t.Fatalf("expected 0600 permissions, got %o", info.Mode().Perm())
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(raw) != "secret-value-123" {
		t.Fatalf("secret content mismatch: %q", string(raw))
	}
	if !playitSecretConfigured() {
		t.Fatal("secret should be configured after writing")
	}
}

func TestVarIntRoundTrip(t *testing.T) {
	for _, v := range []int{0, 1, 127, 128, 255, 25565, 2097151, 2147483647} {
		var buf bytes.Buffer
		writeVarInt(&buf, v)
		got, err := readVarInt(bufio.NewReader(&buf))
		if err != nil {
			t.Fatalf("value %d: %v", v, err)
		}
		if got != v {
			t.Fatalf("expected %d, got %d", v, got)
		}
	}
}

func TestPackMCPacketLength(t *testing.T) {
	payload := make([]byte, 200)
	packet := packMCPacket(payload)
	length, err := readVarInt(bufio.NewReader(bytes.NewReader(packet)))
	if err != nil {
		t.Fatal(err)
	}
	if length != len(payload) {
		t.Fatalf("expected payload length %d, got %d", len(payload), length)
	}
	if len(packet) != 202 {
		t.Fatalf("expected 2-byte varint prefix plus payload, got %d bytes", len(packet))
	}
}
