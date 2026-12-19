# Changelog

Versions follow [semver](https://semver.org).

## 2.1.0, 19 December 2026

State: ready for a supervised pilot that alerts and watches. Blocking with approval needs two tests on real servers first: see `docs/PRODUCTION_GATES.md`.

### Added
- **Blocks.** When an address guesses passwords, Muralla can propose blocking it through CrowdSec or Wazuh. Three modes: off, watch and with approval. New installations and upgrades start in watch. There is no automatic mode.
- It blames the address that made the guesses, not the one that finally signed in, which may be the owner.
- Never-block list, internal addresses and Muralla's own users excluded, a second question for shared or known addresses, ten blocks an hour, end time on every block, one button to remove them all.
- It warns when an order fails, when it does not know whether it arrived, and when a blocked address keeps arriving.
- Pilot results and the period report count what it would have proposed, and how many were false alarms.
- Guide 14, 24 tests, and settings for CrowdSec and Wazuh.

### Changed
- The data goes to schema 3. The old file is kept beside the backups, as in every upgrade.
- Starting a pilot returns blocking to watch mode.
- An answer cut short by another server now counts as a failure.

## 2.0.0, 19 December 2026

State: ready for a supervised, alert-only pilot. Not production-ready: see `docs/PRODUCTION_GATES.md`.

**Needs manual steps when coming from 1.0:** `INGEST_TOKEN` is gone, one token per source. `RETENTION_DAYS` under 730 needs an extra setting. See `docs/runbooks/10-upgrade-rollback.md`.

### Security fixed
- Rows cut from the log while the server was off could be covered by the next start. They are now found at start and stay marked.
- A deliberate attack could lock an administrator out. The lock now follows the address that fails.
- One token served every source. Each source now has its own, with a list of systems, an expiry date and one day of overlap.
- Second-factor keys were stored in the clear. They are encrypted, and old ones are converted.
- Outgoing webhooks could reach internal addresses. They cannot, unless the operator lists the host.
- The demo had a password written in the code. It is now made up on the first start.

### Added
- Alerts: mail, WhatsApp Cloud, SMS and signed webhook. Retries, confirmation, escalation, quiet hours, limit per incident, test button.
- Detection: 19 rules, from mass download to changed mail rules, each with its reason. Limits by sector, false alarms, protected accounts, alert-only mode.
- Connections: Wazuh, Microsoft 365, Google, CrowdSec, WAF, syslog, Nuclei and a general format. Alert when one falls silent.
- Encrypted backups, restore test every day, outside copy, signed marks of the log.
- People: invitations, password reset links, recovery codes, roles, last administrator.
- 90-day pilot with measures, period report and incident report in Spanish, ready to print.
- Commands for the operator: status, backup, restore, verify, recover an administrator, rotate.
- Website: four sector pages, packages, legal pages marked as pending, contact form, English at its own address, structured data, sitemap.
- `npm test`, smoke check, load and soak tests, inventory of components, checksums, 13 runbooks.

### Changed
- Claims corrected on the whole site, in both languages. The list is in `docs/SOURCES.md`.
- The website is built from one source. The build stops if a translation is missing or a claim breaks the rules.

## 1.0.0, December 2026
- First version: website, simulated console and working console with five attacks recognised.
