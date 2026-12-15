# ICE Vault

A single-owner emergency address book. Open your site in a modern browser over HTTPS, type one memorized passphrase and tap a number to call. No phone, inbox or authenticator required to unlock. Intended for a short list of critical contacts, not your only safety plan.

## Publish on your own Cloudflare account

You need Git, a current Node.js LTS release (22 or 24 recommended), npm and a Cloudflare account. Use a trusted computer for setup. No separate database creation or custom domain is needed. Run in PowerShell or a terminal:

```sh
git clone https://github.com/JAYDEEP94220/ice-vault-emergency-contacts.git
cd ice-vault-emergency-contacts
npm ci
npx wrangler login
npm run deploy
```

Follow the browser authorization prompt. If prompted, pick a short workers.dev subdomain you can remember. Save the HTTPS address printed by Wrangler. The new app refuses initialization until a setup secret exists.

1. Generate a random setup code on your own computer using the first command below. Keep the output private. Run the second command and paste the code at its hidden prompt. Never put it in the repository.
   
   ```sh
   node -p "require('node:crypto').randomBytes(24).toString('hex')"
   npx wrangler secret put SETUP_CODE
   ```

2. Open the deployed URL, enter that same code and choose a unique passphrase of at least six independently random words and 24 characters. Keep an offline copy in a safe place. Avoid quotes, song lyrics and personal details. The setup code cannot open an existing vault.
3. Add emergency contacts with international dialing codes. Mark the most urgent ones as priority. Lock, then verify on a second device. Once verified, remove the now-unneeded setup secret with `npx wrangler secret delete SETUP_CODE`. Existing vaults do not need it.
4. Memorize the exact address and practice unlocking periodically. Carry a paper copy of critical numbers in case of an outage. Do not use a public link shortener for a passphrase entry page.

For updates, use the same Cloudflare account, Worker name, Durable Object class and migration history, then run `npm run deploy`. Do not delete the Worker or its storage. The deployment serves both assets and the API; GitHub Pages alone cannot run the backend.

**Cost:** Designed for the [Workers Free plan](https://developers.cloudflare.com/workers/platform/pricing/) with a [SQLite-backed Durable Object](https://developers.cloudflare.com/durable-objects/platform/pricing/). Stay on Free; daily quotas can interrupt availability. See [Cloudflare secrets](https://developers.cloudflare.com/workers/configuration/secrets/) for setup details.

## Borrowed devices

Use a private window on a device you trust. Verify the URL before typing. Decline password saving. Tap a contact number, or read it on a PC. Lock and close the window. Switching apps or hiding the page locks it, as does two minutes of inactivity. Calls can remain in the dialer history. Private browsing does not protect against monitoring software, malicious extensions or cameras.

## Security and limits

- Contact fields are encrypted together in the browser with AES-256-GCM and a new 96-bit IV for each save. PBKDF2-SHA-256 (600,000 iterations, 16-byte random salt) and HKDF separate encryption and API authorization keys. The server stores a hash of the authorization value, encrypted data, public salt and revision. The passphrase and encryption key are not sent to the API.
- The authorization value is reusable and sensitive. HTTPS and trustworthy hosting are essential. The server can see request metadata. Compromised hosting could serve altered JavaScript. A database copy permits offline passphrase guesses. IP rate limiting (30 POSTs per minute per location) is not a guarantee against abuse.
- Anyone who knows the passphrase can read or edit the vault. There is no identity check, reset, recovery, or in-app passphrase rotation. If exposed, create a fresh deployment with a new passphrase and retire the old one after verification. This project is not independently audited.
- Up to 100 manually entered contacts. Concurrent stale writes are rejected. The app does not store contacts in browser storage, but cannot control password managers, device history, or screenshots. No real data belongs in GitHub.

## Development

Run `npm test` for cryptography tests. For local testing only, put `SETUP_CODE=your-random-test-code-at-least-20-characters` in an ignored .dev.vars file, then run `npm run dev`. Use fictional data. Local state stays under .wrangler and is separate from your deployed vault. Run `npx wrangler deploy --dry-run` to check packaging. The static demo uses public/config.js with demo enabled in a separate build, never the production config.
