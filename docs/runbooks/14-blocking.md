# 14 Blocking an address

Muralla proposes, a person decides, and CrowdSec or Wazuh does it. It is for one case: an address that guesses passwords. It does not act on downloads or strange places, because there the address proves little.

**Not yet tested on real servers.** Do "Prove it" below on a test machine before any client uses approval mode.

## Order of work

1. **Watch, at least eight weeks.** This is how every installation starts. "Bloqueos" lists what it would have proposed. Review each one with the client: was any of them legitimate?
2. **Fill in the never-block list:** public addresses of the head office, branches, suppliers and the content delivery network. If a proxy or CDN sits in front of a system and that system records the proxy's address, a block would cut everybody off. Fix the record first.
3. **Connect** CrowdSec or Wazuh and prove it.
4. **Agree in writing** who may approve, and who answers for a wrong block.
5. Choose "Con aprobación". Muralla tests the connection before accepting.

## Connect CrowdSec (recommended)

It can be ended early and it covers the whole network if it runs on the edge firewall.

1. On the CrowdSec server: install the engine and the remediation component for that firewall. Check with `cscli bouncers list` that it is pulling.
2. Both use port 8080. If they share a server, move one.
3. `sudo cscli machines add muralla --password 'A_LONG_PASSWORD' -f /dev/null`. This account can add and remove any decision: treat it like an administrator's.
4. If it is on another server, turn on TLS in CrowdSec. Muralla refuses plain http except on the same machine.
5. Put `CROWDSEC_*` in the settings file and restart. In "Bloqueos", press "Probar conexión".
6. Ask the client whether CrowdSec may share data with its network: `cscli console status`. Muralla's orders count as manual decisions, not shared by default.

## Connect Wazuh

It only protects the computers you list, the block cannot be ended early, and it depends on `iptables` on each one. On systems with `firewalld`, use the command made for it.

1. In the manager's `ossec.conf`, give the command a time limit. **The rule number must be one that does not exist**, or Wazuh will start blocking on its own:
   ```xml
   <active-response>
     <command>firewall-drop</command>
     <location>local</location>
     <rules_id>999999</rules_id>
     <timeout>3600</timeout>
   </active-response>
   ```
   `<timeout>` and `WAZUH_BLOCK_SECONDS` must be equal: Wazuh names the command `firewall-drop3600`.
2. Create an API user with one permission, `active-response:command`, on those agents only. Not the `wazuh` or `wazuh-wui` users.
3. The API's own certificate will not be accepted. Issue one for the server's name and put its authority in `WAZUH_API_CA`.
4. List the computers in `WAZUH_AGENTS`. "all" is refused.

## Prove it

With a test address you control, outside the network:

1. Fail a login eleven times and then sign in. The proposal appears.
2. Approve it for 15 minutes. From that address, try to connect. **It must fail.** If it does not, the order arrived but no firewall applies it.
3. With CrowdSec: press "Retirar" and try again. It must work.
4. Approve again and switch Muralla off. The block must end on its own.
5. Write down the date, versions and result in the client's record.

## Each proposal

1. Read the reason and open the incident. Call the person behind the account.
2. Is it a supplier, a branch, a phone network shared by many people? Then choose "No bloquear" and a reason.
3. Start with one hour. It can be repeated.
4. **Suspend the account too** if a password worked. The attacker can change address in seconds.

| What you see | What it means | What to do |
|---|---|---|
| "orden aceptada" | CrowdSec or Wazuh took it. It does not prove the firewall applies it | Nothing |
| "no se sabe si llegó" | No answer, or Muralla restarted | `cscli decisions list --ip ADDRESS`, or `iptables -L INPUT -n` |
| "Siguen llegando ingresos" | The firewall is not in the path of that system | Block it by hand where the traffic enters |
| "no se pudo retirar" | The order to end it failed | `cscli decisions delete --ip ADDRESS`. Wazuh: `iptables -D INPUT -s ADDRESS -j DROP` and the same for `FORWARD` |

## Someone legitimate was blocked

Press "Retirar". If many are affected, press "Retirar todos los bloqueos": it ends every block it can and returns to watch mode. Analysts and administrators can press it. Add the address to the never-block list and write down what happened.
