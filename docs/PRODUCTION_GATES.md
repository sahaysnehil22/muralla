# What stands between Muralla and production

State of 2.0.0 on 19 December 2026: **ready for a supervised pilot in alert-only mode. Not production-ready.**

## Done in code, with tests

- Alerts by mail, webhook, WhatsApp and SMS, with retries, confirmation, escalation, quiet hours and a limit per incident.
- 19 detection rules, reasons for each incident, limits by sector, false alarms, protected accounts.
- One token per connection, second factor with recovery codes, invitations, roles, last-administrator protection.
- Encrypted backups, opened again as a test every day, outside copy, signed outside marks of the log.
- Alert-only pilot mode, pilot metrics, Spanish reports for printing.
- Website without unsupported claims. Every contact detail, price and legal text comes from one file.

## To be done by the operator on each installation

| Task | Proof |
|---|---|
| HTTPS through Caddy on the client's network, not open to the internet | `node tools/smoke.mjs --url https://…` passes |
| Mail server and at least two alert contacts | Test alert received on both |
| Outside backup folder and outside marks folder | `node cli.mjs status` shows both |
| Copy of the secrets folder in the client's safe | Signed receipt |
| Second factor for every person | Evidence screen |
| Uptime check from another machine on `/api/ready` | It alerts when Muralla is stopped on purpose |
| One restore on another machine | Written record with date and time taken |

## Never run by us. Do this before the first pilot

| What | Why not | How |
|---|---|---|
| Docker image and `compose.yml` | No Docker engine where this was built | `docker build app`, then the smoke check |
| `Caddyfile` with a real certificate | No Caddy and no domain | `caddy validate`, then the smoke check |
| The systemd units under systemd | The file was checked with `systemd-analyze verify` and passed, but never started | Follow `runbooks/01-install.md` on a test machine |
| A real mail provider | Tested against our own mail server only | Settings, Alerts, Test |
| WhatsApp Cloud API and SMS | Tested against stand-ins. Needs an account and an approved template | Settings, Alerts, Test |
| A real Wazuh | The script was run with sample alerts | `runbooks/03-connect-wazuh.md` |
| Real Microsoft 365, Google, WAF and CrowdSec records | Tested with records written from their documentation | Compare ten real records with the incident screen |

## Outside gates. No code can close these

| Gate | Who | Status |
|---|---|---|
| Independent penetration test of the console and one installation | Outside firm | Open |
| Review of the report templates, privacy notice, terms and data-processing agreement | Peruvian lawyer and a data officer | Open |
| Full text of SBS Resolution 2852-2026 and 504-2021 against the report template | Lawyer | Open |
| Trademark and domain search for "Muralla" | Lawyer, Indecopi | Open |
| Company, RUC and bank account | Team | Open |
| Professional and cyber insurance | Broker | Open |
| Signed contract with scope, hours, limits of liability and data return | Lawyer | Open |
| On-call rota, if night cover is offered | Team | Open. There is no rota function. Do not promise people at night |

## Known limits of the code

- No passkeys and no SSO.
- Muralla receives data. It does not fetch it from Microsoft 365 or Google: a small job on the client's side has to send it.
- One server, SQLite, one process. See `OPERATIONS.md` for how far it goes and how to leave.
