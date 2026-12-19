# Components and licences

**No third-party packages.** `package.json` has no dependencies and `npm install` is not needed. The release command refuses to run if one is added without updating this page.

| Component | Shipped | Licence | Commercial use | Risk |
|---|---|---|---|---|
| Node.js 22, with SQLite and OpenSSL inside | No, the operator installs it | MIT, public domain, Apache-2.0 | Yes | Update it every month. Node marks `node:sqlite` as experimental in this line: stay on Node 22 and run the tests before changing |
| Host Grotesk | Yes | SIL OFL 1.1 | Yes, not to be sold alone | None in execution |
| Geist Mono | Yes | SIL OFL 1.1 | Yes, not to be sold alone | None in execution |

Works with, not included: Caddy (Apache-2.0), Wazuh (mostly GPL-2.0; the 5.0 analysis engine is AGPL-3.0-or-later, some shared libraries are dual-licensed, indexer and dashboard Apache-2.0; pin the deployed version), CrowdSec (MIT), Nuclei (MIT), Coraza (Apache-2.0), ModSecurity (Apache-2.0). Each is installed by the client under its own licence. Check the terms of rule sets and signatures separately: some are not free for paid services.

Used only to check our work, not shipped: Playwright (Apache-2.0) and axe-core (MPL-2.0).

Reports name MITRE ATT&CK techniques by their numbers. Its terms allow commercial use with a notice of origin: © The MITRE Corporation, reproduced with permission.
