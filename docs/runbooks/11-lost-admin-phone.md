# 11 The administrator lost the phone

Try in this order:

1. **Recovery code.** Type one of the ten printed codes instead of the six digits. Each works once. Then turn the second factor off and on again with the new phone.
2. **The other administrator.** Settings, People, remove the second factor of that person. Their sessions close and an alert goes out.
3. **On the server**, when there is nobody else:
   ```sh
   m admin-recover correo@cliente.pe
   ```
   It prints a link that works once. It also removes the second factor and closes the sessions.

**Before 2 or 3, confirm who is asking, by a call to a number you already had.** "I lost my phone" is the most common trick to take over an administrator.

Afterwards: new second factor, new printed codes, and check the log for what that account did since the phone was lost.
