# 12 Muralla itself may be compromised

Signs: the alert "El registro de evidencia fue alterado", marks that do not match, people or sources nobody created, an unknown login, or changed program files.

1. **Do not switch it off.** Take the server off the network, except for your own console.
2. Tell the client's decision maker by phone. Muralla's own alerts are no longer to be trusted.
3. Copy the disk, or at least `/var/lib/muralla*`, `/etc/muralla`, the journal and the outside marks. Write down the time and who did it.
4. Work on the copy: `m verify` lists each break. Compare the program with `sha256sum -c SHA256SUMS`. `m evidence FILE` makes a signed export.
5. Cut what it can reach: delete the CrowdSec machine (`cscli machines delete muralla`) and the Wazuh API user, look at the current blocks with `cscli decisions list`, revoke `RESPONSE_SECRET` at the identity system, and the mail, WhatsApp and SMS credentials. Revoke every source token.
6. Build a new server from a clean system and a checked download. Never clean the old one.
7. Restore the last copy made **before** the first sign. Make everyone set a new password and second factor. Create new tokens.
8. New `audit.key`, `backup.key` and `anchor.pem`: start the new installation with an empty data folder and keep the old one, read only, with its own keys, as evidence. This starts a new log. Say so in the record.
9. Decide with the lawyer whether it must be reported. Muralla holds staff data, so it can be an incident of its own.
10. If the fault is in our code, every client hears it from us the same day, with what we know and what we do not.
