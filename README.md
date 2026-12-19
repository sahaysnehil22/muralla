# Muralla 2.1.0

A console that joins the records a small institution already produces, recognises an attack in them, alerts a person and keeps the evidence. With its public website in Spanish and English.

**State: ready for a supervised, alert-only pilot. Not production-ready.** What is missing is in [docs/PRODUCTION_GATES.md](docs/PRODUCTION_GATES.md).

Muralla detects and alerts. Since 2.1 it can also propose blocking an address through CrowdSec or Wazuh: a person approves each block and it ends on its own. There is no automatic blocking. This part has only been tested against stand-ins, not real CrowdSec or Wazuh servers. Muralla never sits in the path of the traffic, it does not replace the firewall, the antivirus or the backups, and it does not decide what must be reported to an authority. "Muralla" is a working name: search the trademark and the domain before printing it.

## Try it

Install [Node 22](https://nodejs.org) (22.13 or newer, not 23) and run in this folder:

```sh
npm run demo
```

It prints two addresses and a password made up for your computer. The website is at http://127.0.0.1:3000 and the working console at http://127.0.0.1:8080. Press "Simular un ataque" to see it work, then open "Bloqueos" to decide on the address it proposes. Everything in the demo is invented, and it only answers on your own computer.

## What is here

| Folder | What |
|---|---|
| `site/` | Public website. `config.json` is the only file to fill in. `src/` has the pages and texts, `dist/` is the result |
| `app/` | The console: server, rules, connections, commands and tests |
| `deploy/` | Settings example, systemd, Caddy, Docker and the Wazuh script |
| `docs/` | Threat model, production gates, sources, connections, operations, runbooks and templates in Spanish |
| `tools/` | Test, smoke, claims and release commands |

`site/dist/consola.html` is a simulation for visitors. `app/` is the product.

## Commands

| Command | What it does |
|---|---|
| `npm test` | Everything: claims, website, console, and a full install, attack, loss and restore. About 40 seconds |
| `npm run site:build` | Builds the website. Stops if a translation is missing or a claim breaks the rules |
| `npm run site` | Serves it on port 3000 |
| `npm run smoke -- --url https://CONSOLE` | Looks at a running server from outside, changing nothing |
| `npm run load 15` / `npm run soak 10 1000000` | Load and long-run tests |
| `npm run claims` | Searches the project for promises the product cannot keep |
| `npm run release` | Tests, inventory and checksums |

## Fill in the website

Edit `site/config.json` and build again. An empty value hides its part of the page. Nothing shows a placeholder.

| Setting | Example of format | While empty |
|---|---|---|
| `SITE_URL` | `https://example.pe` | No canonical address, share image or sitemap |
| `CONTACT_EMAIL`, `WHATSAPP_NUMBER` | `x@example.pe`, `51` and nine digits | The buttons open the demo instead of a contact form |
| `COMPANY_NAME`, `COMPANY_RUC`, `COMPANY_ADDRESS` | 11 digits for the RUC | No company line in the footer. All three are needed |
| `PRICE_DIAGNOSTIC`, `PRICE_HARDENING`, `PRICE_SOC_MONTHLY` | Whole soles without symbols: `4500` | Packages show without a price. With one, the page adds "más IGV" |
| `PILOT_TERMS_ES`, `PILOT_TERMS_EN` | A sentence | No pilot line |
| `SPECIALIST_*`, `DPO_*` | Name and credentials that can be checked | No team section |
| `LEGAL_REVIEWED_BY`, `LEGAL_REVIEWED_ON` | Lawyer's name and date | Legal pages say "Pendiente de revisión legal" |
| `LEAD_ENDPOINT` | `/contacto` | The form opens WhatsApp or mail and stores nothing |
| `ANALYTICS_SRC`, `ANALYTICS_HOST` | Address of a script | No measurement. With them, visitors are asked first |

Once the lawyer approves the texts, save them as `site/src/legal/privacidad.es.html`, `privacidad.en.html`, and the same for `terminos` and `tratamiento`. Storing contacts and measuring visits stay off until then.

To add a sector, copy an entry in `site/src/data/sectors.mjs`. Other texts: Spanish in `site/src/pages`, English in `site/src/en.json`.

Page weight, compressed and with the typeface: 24 to 41 KB, and 68 KB for the home page. The limit in the tests is 150 KB.

## Install it for a client

Start with [docs/runbooks/01-install.md](docs/runbooks/01-install.md). Read the [threat model](docs/THREAT_MODEL.md) first. All the guides: [docs/runbooks](docs/runbooks/README.md).

## Licences

No third-party packages. See [docs/COMPONENTS.md](docs/COMPONENTS.md). The product itself has no licence yet: the team has to choose one.
