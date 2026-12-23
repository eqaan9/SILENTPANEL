# Troubleshooting

- API port in use: check `lsof -i :3001`.
- DB connection: verify DATABASE_URL and postgres running.
- Services: `systemctl status silentpanel-api`.
- Logs: `silentpanel logs`.
- cloudflared package repository fails: the installer reports the actual error and tries official Cloudflare release files. Check HTTPS access to `pkg.cloudflare.com` and `github.com`, then run option 3 again.
- Tunnel not connected: check the token in the Cloudflare dashboard and run `journalctl -u cloudflared -n 100 --no-pager`.
- Container without systemd: persistent services cannot run there. Use a normal VPS with systemd.
- Panel URL not reachable through Cloudflare: check the tunnel Public Hostname (HTTP `localhost:80`) and the proxied CNAME record for the panel domain.