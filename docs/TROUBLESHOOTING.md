# Troubleshooting

- API port in use: check `lsof -i :3001`.
- DB connection: verify DATABASE_URL and postgres running.
- Services: `systemctl status silentpanel-api`.
- Logs: `silentpanel logs`.