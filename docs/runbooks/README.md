# Runbooks

Commands run on the Muralla server as the `muralla` user, from `/srv/muralla/app`, with the settings loaded:

```sh
sudo -u muralla bash
cd /srv/muralla/app
set -a; . /etc/muralla/muralla.env; set +a
alias m='node --disable-warning=ExperimentalWarning cli.mjs'
```

The settings file belongs to root with mode 600, so give the operator a way to read it: `sudo install -m 640 -o root -g muralla …`.

| When | Guide |
|---|---|
| New server | [01 Install](01-install.md) |
| New client | [02 Onboard a client](02-onboard-client.md) |
| Connecting Wazuh | [03 Wazuh](03-connect-wazuh.md) |
| Connecting a core, medical record or CRM | [04 Business system](04-connect-business-system.md) |
| Too many false alarms | [05 Tune](05-tune-false-positives.md) |
| An incident opens | [06 Respond](06-incident-response.md) |
| An account must be suspended | [07 Suspend safely](07-suspend-account.md) |
| Blocking addresses | [14 Blocking](14-blocking.md) |
| A token or key leaked, or it is time | [08 Rotate](08-rotate-tokens-keys.md) |
| Backups, or the server is lost | [09 Backup and restore](09-backup-restore.md) |
| New version | [10 Upgrade and roll back](10-upgrade-rollback.md) |
| The administrator lost the phone | [11 Lost phone](11-lost-admin-phone.md) |
| Muralla itself may be compromised | [12 Compromise](12-muralla-compromise.md) |
| The client leaves | [13 Offboarding](13-client-offboarding.md) |
