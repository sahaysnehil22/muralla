# 09 Back up and restore

Muralla writes an encrypted copy every day, opens it again as a test, and copies it to `BACKUP_OFFSITE_DIR`. It keeps `BACKUP_KEEP` copies on the server. Old outside copies are not deleted by Muralla: set the rule there.

**What you need to recover:** one `.mbk` file **and** the copy of the secrets folder. Keep them in different places.

**Check today:** `m status`. `m inspect FILE` says what a copy contains.

**The server is lost**
1. Install on a new server up to step 4 of guide 01. Do not start it.
2. Put the copy of the secrets in `/var/lib/muralla-secrets` (owner `muralla`, mode 700, files 600).
3. `m restore /path/to/FILE.mbk`. It must say "Log: whole".
4. Start it. Sign in. `m verify`.

**The data is damaged but the server works**
1. `sudo systemctl stop muralla`
2. `m restore FILE.mbk --force`. The old data is moved aside, not deleted.
3. Start it and check.

**After restoring**
- What arrived between the copy and the loss is gone. Ask the sources to send that period again if they can.
- If a signed mark was made after that copy, `m verify` will say `row_missing_or_changed`. Those are the rows you lost. Write down which, rename `anchors.jsonl` with the date, and keep it.

**Once a quarter** restore on another machine, time it and write it down. The automatic test proves that the file opens. It does not prove that your team knows how.

Measured in our tests: 8.8 seconds to copy and test a 181 MB database.
