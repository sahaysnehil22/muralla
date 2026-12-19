# 04 Connect a business system

The goal is to know who signs in and who takes out a lot of records. Not what is in them.

1. Ask the owner of the system for its audit table or log, and for a **read-only account limited to that table**. Never use an administrator account.
2. Agree in writing on the fields. See "Never send" in `CONNECTORS.md`.
3. Create a connection of kind `api`. List the names of the systems it may speak for.
4. Run a small job on the client's side every minute. The pattern, in any language:
   - read rows after the last identifier sent;
   - build events with that identifier in `id`;
   - send up to 500 at a time, with a 10-second limit;
   - **move the mark forward only after a 202**. If it fails, try again the next minute.
5. Keep the token in a file that only the job can read.
6. Check with a real download by a colleague. It should appear under "En vivo" within a minute.
7. Set the limits with the person in charge of the business: how many records does a normal person take in a day? Start at double.

Systems without any audit log cannot be watched. Say so in writing: it goes in the diagnostic as a high-priority flaw.
