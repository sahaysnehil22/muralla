# Connections

Every connection sends data **to** `POST https://CONSOLE/api/ingest` with `Authorization: Bearer <token of that source>`. Muralla never signs in to the client's systems.
Scans go to `/api/import/nuclei`. A token of one kind cannot be used for the other.

Create the token in Settings, Connections, or with `node cli.mjs source-add "Core" api`. It is shown once.

| Kind | What sends it | Permission needed on the other side | What Muralla keeps | Alert if silent for |
|---|---|---|---|---|
| `api` | Any business system: core, medical record, CRM | Read its own audit table | System, type, account, address, count, time, optional country, network, device, 240 characters of text | 24 h |
| `wazuh` | `deploy/custom-muralla` on the Wazuh manager | None beyond running the script | Agent, rule groups and level, account, address, rule description | 1 h |
| `m365` | A job that reads the Office 365 Management Activity API | `ActivityFeed.Read`, read only | Operation, person, address, workload | 4 h |
| `google` | A job that reads the Admin SDK Reports API | `admin.reports.audit.readonly` | Event name, person, address | 4 h |
| `crowdsec` | CrowdSec HTTP notification | None | Scenario, address, count | 24 h |
| `waf` | ModSecurity 3 or Coraza, JSON log | None | Host, address, most severe rule. Not the request body | 24 h |
| `syslog` | A log forwarder that can post lines | None | One line up to 240 characters. Logins are read from `sshd` only | 4 h |
| `nuclei` | `nuclei -jsonl` output | Authorization in writing to scan | Finding, severity, system | 7 days |

The time before a silence alert can be changed per source. Events are kept 730 days and incident evidence 5 years, unless the server settings say otherwise.

## Answers and what the sender should do

| Answer | Meaning | Sender |
|---|---|---|
| 202 `{accepted, duplicate}` | Stored. Repeated identifiers are counted once | Go on |
| 400 | The content is wrong, nothing was stored | Fix it. Do not repeat as it is |
| 401 | Token wrong, revoked or expired | Ask for a new one |
| 403 | Wrong kind, or a system not on the list of that token | Fix the list |
| 413 | Over 2 MB (8 MB for scans) | Split it |
| 429 | Too many requests | Wait a minute and repeat |
| 507, 5xx | Disk full or restarting | Repeat later, for up to a day |

Include `id` in each event so that repeating is safe.

## The `api` format

```json
{"events":[{"id":"core-98123","time":"2026-12-19T15:04:05Z","system":"Core","type":"export","account":"jperez","ip":"10.0.4.8","count":340}]}
```

Types: `login_failed`, `login_ok`, `export`, `file_changed`, `file_renamed`, `file_deleted`, `alert`, `web_attack`, `privilege_granted`, `admin_created`, `mfa_disabled`, `backup_deleted`, `backup_failed`, `backup_ok`, `mail_forward`.

**Never send** names of patients or customers, document numbers, account balances, diagnoses or passwords. `count` is enough to notice a download.

## Going out

| What | When | Content |
|---|---|---|
| Alert webhook | On each alert | JSON signed with HMAC: headers `x-muralla-time` and `x-muralla-signature` |
| CrowdSec (`CROWDSEC_*`) | When a person approves a block, removes one, or tests the connection | Address, duration, incident number. Sent as a manual decision, which CrowdSec does not share with its network unless the client turned that on |
| Wazuh API (`WAZUH_*`) | When a person approves a block or tests the connection | Address, to the listed computers only |
| Response webhook (`RESPONSE_WEBHOOK`) | When a person presses suspend, or on its own if the client turned that on | `{"id","action":"suspend_account","incident","account","at"}` signed in `x-muralla-signature`. Check the signature and treat a repeated `id` as done |
