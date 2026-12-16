# Putting CallHire online

Trial address: `https://drive.karots.lk`. Admin: `https://callhire-admin.karots.lk`. Sticker address, kept forever: `https://go.karots.lk/v`.

1. **Log in:** `bunx wrangler login`
2. **Database:** `bunx wrangler d1 create callhire`, with its `database_id` in `wrangler.jsonc` (done).
3. **Secrets:** kept in `.prod.secrets.json` on the owner's computer. Keep a copy in a password manager. Upload with `bunx wrangler secret bulk .prod.secrets.json`.
   - To change the admin PIN: `bunx wrangler secret put ADMIN_PIN`, 8 or more letters, numbers or symbols. Every admin device is logged out.
   - Never change `VAPID_PRIVATE_JWK`: every driver would have to turn reminders on again.
4. **Deploy, and after every change:** `bun run deploy`. It also serves the sticker address `go.karots.lk`.
5. **Check on real phones** before printing: scan the QR, register, approve, send the WhatsApp login, go available, get the notification after 30 minutes.

## Moving to your own domain later

1. Change `drive.karots.lk` in `package.json` and `SITE` in `src/lib.ts`, and deploy. Stickers follow by themselves and need no change.
2. Keep `drive.karots.lk` redirecting to the new domain. Drivers must install the app and turn on reminders again, because phones tie both to the domain.

Never let `karots.lk` expire while stickers are in use.

## Backup

`bunx wrangler d1 export DB --remote --output backup.sql`. The file contains NIC numbers, so keep it private.
