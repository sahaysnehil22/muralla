# 03 Connect Wazuh

1. Muralla, Settings, Connections: name "Wazuh", kind `wazuh`. Copy the token.
2. On the Wazuh manager:
   ```sh
   sudo install -m 750 -o root -g wazuh deploy/custom-muralla /var/ossec/integrations/custom-muralla
   ```
3. In `/var/ossec/etc/ossec.conf`, inside `<ossec_config>`:
   ```xml
   <integration>
     <name>custom-muralla</name>
     <hook_url>https://CONSOLE/api/ingest</hook_url>
     <api_key>TOKEN</api_key>
     <level>3</level>
     <alert_format>json</alert_format>
   </integration>
   ```
   Level 3 is needed: successful logins are level 3, and without them a taken account cannot be recognised.
4. `sudo chmod 640 /var/ossec/etc/ossec.conf && sudo systemctl restart wazuh-manager`
5. Check: fail a login on a test computer ten times, then sign in. An incident "Cuenta tomada" should open within a minute.

**If nothing arrives:** `sudo tail /var/ossec/logs/integrations.log /var/ossec/logs/ossec.log`. A 401 means the token is wrong. A certificate error means the manager does not trust Caddy's certificate: install the root certificate, never turn off the check.

Wazuh calls the script once per alert. Over about 20 alerts a second, filter by group or use a forwarder that sends batches.
