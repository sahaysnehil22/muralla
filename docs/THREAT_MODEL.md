# Threat model

Version 2.1.0, 19 December 2026. Written by the people who built the code. It needs an outside review before a paying client depends on it.

## What we protect

| Asset | Why it matters |
|---|---|
| Events, accounts and incidents | They show who works at the client, when, from where, and what went wrong |
| The evidence log | It is what the client shows to the SBS, the data authority or a judge |
| Secrets: `audit.key`, `backup.key`, `master.json`, `anchor.pem`, `mask.key` | With them someone can forge the log or open every backup |
| Source tokens | With one, someone can feed false data |
| The power to suspend an account or block an address | Misused, it locks staff, patients or customers out |
| Credentials for CrowdSec and Wazuh, in the settings file | With them someone can block or unblock without Muralla |
| Availability | A silent Muralla looks the same as a calm day |

## Who could attack

1. Someone outside, with no access.
2. An intruder already inside the client's network.
3. Someone who stole a source token from a Wazuh or a core server.
4. A dishonest employee with an analyst or auditor account.
5. A client administrator whose account was taken, or who wants to hide something.
6. Someone with root on the Muralla server.
7. Us: a Muralla team member, or someone who took over our laptop.

## Trust boundaries and data flows

```
[Client systems] --token over HTTPS--> | Caddy | --> [Muralla server.mjs] --> [SQLite file]
                                                        |          |--> [secrets] [audit head] [backups] --> offsite copy, outside marks
[Browser of staff] --session cookie--> | Caddy | -------|
                                                        |--> mail / WhatsApp / SMS / webhook   (leaves the client's network)
                                                        |--> response webhook: suspend account (client's identity system)
                                                        |--> CrowdSec or Wazuh: block an address, after a person approves
[Public website]   separate server, no connection to any console, no client data
```

Data crosses a border in four places: events coming in, browsers, alerts going out, and backups going out. Alerts carry the system, the rule and a masked account. They do not carry records or patient data.

## Attack paths

| # | Attack | What the code does | What is left |
|---|---|---|---|
| 1 | Guessing passwords | scrypt, 12 characters minimum, lock per address after 5 tries, only known addresses may try after 25 failures in 15 minutes, second factor, same answer for unknown users | Second factor is optional for each person. The evidence screen shows who lacks it |
| 2 | Locking an administrator out on purpose | The lock follows the address that fails, not the person | A wide attack can still force the administrator to use a known address |
| 3 | **Client administrator taken over** | Every change is logged. Removing a second factor, adding people and changing limits raise a record; a removed second factor also raises an alert. Muted rules end after 30 days. The log cannot be edited from the screen | The attacker can weaken limits, revoke sources and mute rules until somebody reads the alert. Keep one alert contact outside the client's IT team |
| 4 | **Stolen source token** | Each token belongs to one source, can be tied to a list of systems, expires, and can be replaced with one day of overlap. It can only write events. Limits per address and per source | False events can open false incidents. If automatic suspension is on, forged events could suspend a real account: keep it off until the client accepts that risk, and mark service and key accounts as protected |
| 5 | Malicious content in events (scripts in a system or account name) | Text is inserted as text, never as HTML. Strict content policy with no inline scripts. Reports escape every value. Length limits. Fuzz tests | None known |
| 6 | Malformed or huge bodies | 2 MB limit (8 MB for scans), 5,000 rows, strict types, 400 instead of a crash | A very large burst slows the screen: see the numbers in OPERATIONS.md |
| 7 | **Muralla used to reach inside the network (SSRF)** | Outgoing addresses are resolved once, every address is checked, and the connection uses the checked one. Private ranges, redirects and plain HTTP are refused unless the operator lists the host in the server settings, not on screen | An operator can list the wrong host |
| 8 | **Stolen backup** | Encrypted with AES-256-GCM. The key is never inside the backup | If the secrets folder is copied to the same place, encryption protects nothing. `before-schema-*.db`, left by an upgrade, is not encrypted: delete it after a week |
| 9 | **Altering the evidence log** | Rows chained with a key. An edit, gap or cut shows and stays shown, even if the server was off. Signed marks kept elsewhere reveal a rewrite by someone who has the key | Root on the server plus write access to the marks folder can rewrite both. Put the marks on storage the server cannot delete from |
| 10 | Request forged from another site | Strict same-site cookie, origin check, own header on every change | None known |
| 11 | Denial of service | Limits per address and per source, at most four password checks at a time, limit of open screens, alert when free disk falls under 1 GB, refuses new events but stays readable when the disk is full | No protection against a flood of traffic: the console must not face the internet |
| 12 | Silencing a source | Silence raises an alert after a time set per source and is recorded as a gap | Activity during the gap is lost unless the source sends it later |
| 13 | Demo data mixed with real data | Demo mode refuses HTTPS, a proxy, any address but this machine, and real data folders, and the reverse | None known |
| 14 | Compromised package | There are no packages. Only Node itself | Node and the operating system must be updated |
| 15 | Our own team | We only get in with an account the client creates. Everything is logged | We write the software: the client needs the checksums and a person who installs updates |
| 16 | Contact form on the website | Off by default. Origin check, hidden field, five per hour per address, private file, deleted after 180 days | Needs a reviewed privacy notice first. The build refuses it without one |
| 17 | **Tricking Muralla into blocking a good address** (forged events with a stolen token, or guesses made from a shared network) | Nothing is blocked without a person. Internal addresses, the never-block list and the addresses of Muralla's own users cannot be approved. Shared, protected or previously good addresses ask twice. All of it is checked again at the moment of approving. Ten blocks an hour at most | A tired person may press the button. Read the reason before approving |
| 18 | **Stolen CrowdSec or Wazuh credentials** | Kept only in the settings file, never shown on screen or in logs. Certificates are always checked. Computers are listed one by one, "all" is refused | Whoever reads that file can use them directly. Give Wazuh's user one permission only: see guide 14 |
| 19 | A block that stays forever | Every order carries an end time that CrowdSec or Wazuh applies by itself, even with Muralla off | Wazuh blocks cannot be ended early from Muralla |
| 20 | A block that does nothing | CrowdSec is asked whether it holds the order. If sign-ins keep arriving after two minutes, an alert goes out | Holding the order does not prove that a firewall applies it. Test it |

## Accepted risks in 2.1.0

- One server and one process. If the server stops, detection stops. Use an uptime check from outside.
- No passkeys and no company sign-in (SSO). Password plus a six-digit code can still be phished.
- Keys are files on the same server. There is no hardware key store.
- Rules are fixed limits and simple habits per account. A patient intruder who stays under them will not be noticed.
- Muralla is never in the path of the traffic. It asks CrowdSec, Wazuh or the identity system to act, and they can fail.
- Attackers change address in seconds. Blocking one slows password guessing. It does not end an attack.
