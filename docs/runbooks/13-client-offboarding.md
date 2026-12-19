# 13 A client leaves

The data is theirs. Returning it is not a favour and does not wait for an invoice.

1. Agree on the last day in writing. Remind them that nobody will be watching from then on.
2. Give them, on encrypted media and against a signed receipt:
   - `m evidence entrega.json`: incidents and log, signed, with the public key to check it;
   - the period report printed as PDF for the whole contract;
   - the last `.mbk` copy **and** the secrets folder, on two different media.
3. Revoke each source (`m source-revoke ID`) and delete the jobs and the Wazuh integration on their side.
4. Ask them to revoke: the read-only accounts, the response webhook secret, our accounts and VPN access.
5. Wait for the period in the contract. If an incident is under investigation, the lawyer decides how long the evidence stays.
6. Delete the server, the outside copies and the marks. On a virtual machine, delete the disk **and** its snapshots.
7. Send a deletion record: what, where, when and who. Keep only that and the contract.

A person asking for their own data during the contract: Settings, Copies and data, "export". To erase a person's data, the same screen replaces their account name. Evidence on hold is not erased, and the log keeps the name in entries already chained: the lawyer must know this before answering the request.
