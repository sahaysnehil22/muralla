# Every figure and legal statement, and where it comes from

Checked on 19 December 2026. "Primary" means the organization that measured it or the law itself.

## Used on the website

| Statement | Source | Type |
|---|---|---|
| 29 minutes on average to reach a second computer; 82% of detections without malware | [CrowdStrike, 2026 Global Threat Report](https://www.crowdstrike.com/en-us/global-threat-report/) | Primary |
| 14 days, median time an intruder is inside | [M-Trends 2026](https://cloud.google.com/blog/topics/threat-intelligence/m-trends-2026) | Primary |
| 247 days on average to detect and contain; US$4.99 million average cost | [IBM](https://www.ibm.com/think/topics/data-breach) | Primary |
| 31% of breaches start with an unfixed flaw; 48% involve a third party, up 60% | [Verizon](https://www.verizon.com/about/news/breach-industry-wide-dbir-finds) | Primary |
| 48 hours to notify the data authority, only in certain cases | [D.S. 016-2024-JUS, art. 34](https://www.smv.gob.pe/Uploads/DS016_2024_JUS.pdf) | Primary |
| Access review every six months, logs kept two years | Same decree, art. 46 | Primary |
| Not reporting in time is a serious violation | Same decree, art. 133 | Primary |
| Fines of 0.5 to 100 UIT, capped at 10% of gross income | [Law 29733, art. 39](https://www.smv.gob.pe/Uploads/Ley_29733_vigente_2025.pdf) | Primary |
| UIT 2026 is S/5,500 | [D.S. 301-2025-EF](https://busquedas.elperuano.pe/api/visor_html/2469116-1) | Primary |
| AMP, Arkéa, Banco de la Nación and the Korean institutions | ABC News, MoneyVox and Tout sur mes finances, Infobae, Seoul Economic Daily | Press. Written as reported by them |
| Buda | The company's own statement | Primary, one side of the story |
| SBS Resolution 2852-2026, in force since 1 December 2026 | SBS notice and press | **Read the full resolution with a lawyer before quoting it to a client.** We worked from the notice and the coverage |

The 2025 bars in the report (20% and 30%) are worked out from the rises Verizon states (55% and 60%). The page says so.

## Removed because we could not find them in a primary source

- Stolen passwords as the start of 13% of breaches.
- Ransomware in 48% of breaches, and 69% of victims not paying.
- 43 days against 32 to fix a critical flaw.
- US$6.29 million average cost in finance and US$4.65 million in Latin America.

## Claims changed

| Before | Now |
|---|---|
| Map labels "Phishing bloqueado", "Ransomware bloqueado" and four more | "detectado" |
| Hero: each flash is an attack stopped before entering | A simulation in which each flash is a detected attempt |
| "Le avisa al instante" | "Muralla avisa a su equipo" |
| "Vea el ataque a tiempo" | "Detecte antes, responda con pruebas" |
| Arkéa: about €100 million, "by its initial estimate" | €118 million "according to the press". The bank did not confirm it in the coverage we read |
| Step "Frena" | Step "Responde": alerts a person, proposes suspending the account, prepares the draft |
| Demo: "Ataque detenido", "Detenido en 4 segundos" | "Cuenta suspendida (simulación)" |
| Demo: "37 direcciones bloqueadas" | "37 conexiones rechazadas" |
| "48 hours" for any incident | Only when the decree's conditions are met, to be decided with a lawyer |
| S/550,000 as the general maximum | Three levels. Failing to report tops at S/275,000 |

`node tools/claims.mjs` searches the whole project for these words in both languages. Exceptions are whole sentences in `tools/claims-fine.txt`.
