# 10 Upgrade and roll back

**Upgrade**
1. Read `CHANGELOG.md`. Check `sha256sum -c SHA256SUMS`.
2. `m backup` and `m version`. Note both.
3. `sudo systemctl stop muralla && sudo mv /srv/muralla/app /srv/muralla/app.previous`
4. Copy the new `app`. Start. If the data needs a change, Muralla saves `before-schema-N-DATE.db` in the backups folder and then changes it.
5. `m version`, `m verify`, the smoke check with `--url`, and one test alert.

**Roll back, same schema:** stop, swap the folders back, start.

**Roll back, different schema.** The old version refuses newer data on purpose, so nothing gets damaged.
1. Stop. Move `muralla.db`, `muralla.db-wal` and `muralla.db-shm` aside.
2. Copy `before-schema-N-DATE.db` as `muralla.db`. Swap the program folders back. Start.
3. What arrived since the upgrade is not in it. Keep the files you moved aside.

`before-schema-*.db` is **not encrypted**. Delete it once the new version has worked for a week.

**From 2.0 to 2.1:** nothing to change by hand. Blocking starts in watch mode: it writes down what it would propose and touches nothing.

**From 1.0 to 2.0:** `INGEST_TOKEN` no longer exists. Create one token per source and install it before restarting the senders. The retention setting cannot be under 730 days without an extra line.

Checked by us: real data from 1.0 upgraded to 2.0 with the log whole, and back to 1.0 from the saved file.
