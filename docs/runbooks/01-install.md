# 01 Install

One server per client, inside the client's network. Two processors, 4 GB of memory, 40 GB of disk, Ubuntu 24.04 or Debian 12. Time: two hours.

1. Check the files you received: `sha256sum -c SHA256SUMS`.
2. Install Node 22 (22.13 or newer, not 23) and Caddy from their own repositories.
3. Create the user and copy the program:
   ```sh
   sudo useradd --system --home /var/lib/muralla --shell /usr/sbin/nologin muralla
   sudo mkdir -p /srv/muralla /etc/muralla && sudo cp -r app /srv/muralla/ && sudo chown -R root:root /srv/muralla
   sudo install -m 640 -o root -g muralla deploy/muralla.env.example /etc/muralla/muralla.env
   ```
4. Edit `/etc/muralla/muralla.env`. Use a first password nobody else knows.
5. Start it:
   ```sh
   sudo cp deploy/muralla.service /etc/systemd/system/
   sudo systemd-analyze verify /etc/systemd/system/muralla.service
   sudo systemctl daemon-reload && sudo systemctl enable --now muralla
   curl -s http://127.0.0.1:8080/api/health
   ```
6. Put the console part of `deploy/Caddyfile` in `/etc/caddy/Caddyfile` with the real name. `caddy validate --config /etc/caddy/Caddyfile`, then `sudo systemctl reload caddy`. For a name that only exists inside the network, use `tls internal` and install Caddy's root certificate on the staff computers.
7. Firewall: port 443 only from the client's network. Port 8080 never leaves the machine.
8. From another computer: `node tools/smoke.mjs --url https://CONSOLE`.
9. Sign in, turn on your second factor, print the recovery codes, put them in the safe. Then delete `ADMIN_EMAIL` and `ADMIN_PASSWORD` from the settings and restart.
10. Copy `/var/lib/muralla-secrets` to an encrypted USB drive for the client's safe. Without it no backup opens.
11. Set up the outside check described in `OPERATIONS.md`.

**Done when** the smoke check passes, a test alert arrived and `m status` shows a good backup and restore test.
