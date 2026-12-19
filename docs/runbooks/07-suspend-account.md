# 07 Suspend an account safely

A wrong suspension can leave a clinic without its pharmacy system. Think ten seconds.

**Before:** Is it a person, a supplier or a service? Never suspend a service account without the owner of the system on the phone. Is the person on duty now? Who replaces them?

**By hand (always works)**
1. Suspend it in the identity system (Active Directory, Microsoft 365, Google or the system itself). Do not delete it.
2. **Close its open sessions.** A suspended account with a live session keeps working.
3. In the incident, press that it was suspended by hand. The time is recorded.

**From Muralla**, when `RESPONSE_WEBHOOK` is set: press suspend. The screen says "enviado", not "suspendido": Muralla knows the request was accepted, not that the session is gone. Check it.

**On its own.** Only after the pilot, with written agreement, and only for a taken account or a mass download. First protect the key accounts in Settings, Systems. Test it with a test account in the presence of the client.

**To undo:** change the password, require a second factor, enable the account in the identity system, and note in the incident who approved it.
