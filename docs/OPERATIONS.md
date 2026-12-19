# Running Muralla

## What to watch

| Address | Who can read it | Use |
|---|---|---|
| `/api/health` | Anyone who reaches the server | It is alive |
| `/api/ready` | Same | 503 if the database cannot be written, the disk is low, the last backup is over two days old, a restore test failed or the log is broken |
| `/api/metrics` | With `METRICS_TOKEN` | Prometheus format |
| `/api/version` | Signed-in people | Version, schema and Node |
| `journalctl -u muralla` | Server operator | One JSON line per event of the server, without passwords or tokens |

Muralla cannot say that it is dead. **Check `/api/ready` every minute from another machine**, with Uptime Kuma, the client's monitoring or a scheduled `curl`, and send that alert by a channel that is not Muralla.

Muralla itself alerts when a source falls silent, a token is about to expire, a backup or restore test fails, the disk is low, the log was altered or an alert could not be delivered.

## Measured limits

On 2 processors, 8 GB of memory and Node 22.23.5. Commands: `npm run load 15`, `npm run soak 10 1000000`.

| Test | Result |
|---|---|
| 15, 40 and 80 computers, each sending 30 times the normal amount | 95% of deliveries in 6, 5 and 4 ms. None refused |
| Burst, as fast as possible | 1,869 events a second, 95% under 927 ms, 90 MB of memory |
| From the attack to the incident on screen | Half in 12 ms, worst 33 ms |
| Ten minutes on top of a million past events | 12,870 events, none refused. 95% in 18 ms. Screen 95% in 316 ms. Memory 58 MB at the start and 242 MB after a backup of a 181 MB database |
| Backup plus restore test of that database | 8.8 s |
| Disk full | New events refused with 507, the screen still answers, the log stays whole |

The backup reads the whole database into memory. Plan free memory of three times the database size, and free disk of three times too.

Not tested: more than 100 sources, more than 8 people with the screen open, more than a million events, weeks without a restart.

## SQLite: the risk and the way out

Good for one client on one server: nothing to administer and a backup that is one file. The limits are one writer, no standby copy and no second server.

Move to PostgreSQL when any of these is true: the database passes 5 GB, deliveries pass 500 ms for 95% over a day, the client needs a standby server, or several clients share one installation.

How: all the database access is in `app/lib/store.mjs` and the queries next to it. The steps are (1) make `store.q` asynchronous, (2) translate four SQLite details: `INSERT OR IGNORE`, `PRAGMA user_version`, `VACUUM INTO`, and `AUTOINCREMENT`, (3) keep the log rows byte for byte, because the chain depends on them, (4) replace the backup with `pg_dump` inside the same encrypted file, (5) run the same tests against both. Estimate: three to four weeks for one developer. It is a plan, not finished work.

## Releases

Versions follow semver: a change of the first number may need manual steps, written in `CHANGELOG.md`. `npm run release` runs all the tests, writes `SBOM.json` and `SHA256SUMS`, and stops if anything fails. The client checks the files with `sha256sum -c SHA256SUMS`.
