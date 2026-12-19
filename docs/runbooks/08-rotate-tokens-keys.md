# 08 Rotate tokens and keys

| What | When | How | Effect |
|---|---|---|---|
| Source token | Every year, when someone who knew it leaves | Settings, Connections, or `m source-rotate ID` | The old one works for one more day |
| Source token that leaked | Now | `m source-revoke ID`, then `m source-add` | That source goes silent until you install the new one. Review what it sent since the leak |
| Encryption key of stored secrets | Every year | Stop Muralla, `m rotate-key`, start | Second factors keep working |
| `RESPONSE_SECRET`, `METRICS_TOKEN`, mail, WhatsApp and SMS credentials | Every year or after a leak | Change in the settings file **and** at the other end, restart | Alerts fail if only one side changes. Press Test |
| `backup.key`, `audit.key`, `anchor.pem` | Only after a compromise | Guide 12 | Old backups and the old log need the old keys |

**After `rotate-key`, make a backup at once (`m backup`) and copy the secrets folder to the safe again.** A backup made before the rotation holds second factors sealed with the old key: keep the old copy of the secrets folder beside it, labelled with the date.

Write each rotation in the client's record. The log also keeps it.
