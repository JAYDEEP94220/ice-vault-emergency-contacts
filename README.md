# ICE Vault
**Access Link:** **[Visit Site](https://ice.dials.workers.dev)**
A community emergency address book with private, independently encrypted vaults. No email or phone is needed to sign in. Do not rely on this service as your only safety plan.

## Use a community vault

Choose **Create a vault**, pick a unique non-identifying ID (4–32 letters, numbers, underscores or hyphens starting with a letter or digit) and a unique passphrase of at least 8 characters (longer is safer). IDs are case insensitive. Remember both: there is no recovery. The original deployment owner continues to sign in with a blank ID and the original passphrase. No migration is required.

Each ID routes to its own Durable Object using a separate namespace from the original owner. The host receives the ID; ID availability is visible. There is no directory, shared address book, verified identity or password reset. Community users can remove their active record in **Vault tools → Account settings → Delete my vault**; the ID becomes reusable. Provider backup retention may still apply. All users share the deployment’s quotas. Review abuse controls, privacy obligations and availability before promoting a public service. Registration is open and rate limited, not bot-proof.

## Import from your phone, vCard or CSV

Export first on a trusted computer. Open **Import** after unlocking, map columns as needed, review the selection and confirm. The browser parses the file locally. Only the resulting encrypted contact list is saved. A [fictional template](public/contacts.csv) is included.

- [Google Contacts](https://support.google.com/contacts/answer/7199294?hl=en-IN): select contacts, More actions → Export → Google CSV → Export.
- [Outlook on the web](https://support.microsoft.com/en-us/Outlook/export-contacts-from-outlook-com-or-outlook-on-the-web): People → Manage contacts → Export contacts → choose contacts → Export.
- Other services: UTF-8 with headings, comma, semicolon, tab or pipe separators, up to 5 MB. Keep numbers as text. Select one phone column or all recognized phone columns. Different numbers count separately. Exact digit matches are skipped, even for different names. Check shared family numbers and country codes. No automatic country code inference, extensions, XLSX, or scientific notation. Remove plaintext files after use.

- Phone: on a compatible device, choose **Choose from phone**. The [Contact Picker API](https://developer.chrome.com/docs/capabilities/web-apis/contact-picker) requests only names and numbers selected by the user, not continuous access. This is not a Google OAuth sync. If the button is missing, export a file.
- vCard: choose a UTF-8 .vcf file up to 5 MB. Common FN, N, ORG, TEL, folded lines, grouped numbers and quoted-printable names are supported. Photos, email and other vCard metadata are intentionally ignored.

## Emergency and backup tools

Choose **Read-only** before unlocking on a borrowed phone for a view/call interface. This is a UI safeguard, not a separate credential or protection from a compromised device. It discards the in-memory write proof. Full mode adds copy, SMS and WhatsApp (use international + country codes). Clipboard data, messages, visited links, call logs and downloaded files can outlast a session.

**Medical card** is optional and stored inside the same encrypted record. Existing contact-only arrays are read without migration. The next save writes an object with contacts and medical fields. Refresh old tabs before making changes. Keep your medical information current; this tool does not verify it.

**Vault tools** includes a print-only 85.6 × 54 mm card for the first five displayed contacts in the unfiltered list (priority first, then alphabetical), contacts-only plaintext CSV, and an encrypted .ice backup including medical data. Restore requires the backup password, a preview and explicit confirmation to replace current data. Backup encryption uses a fresh salt and an independent password. A backup does not reset your sign-in or restore your old ID. To recover into a new vault, create it first and restore there. Changing the vault passphrase requires the current one and re-encrypts all current data with a new salt. Existing copies and backups remain unchanged.

## Publish on your own Cloudflare account

For community signup, configure a managed [Turnstile widget](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) for your hostname. Replace the public site key in public/challenge.js and use `npx wrangler secret put TURNSTILE_SECRET` after deployment. Never commit the private key. Production community signup fails closed without verification; localhost development, original owner setup and unlock do not require a challenge. Keep the signup rate limits as well.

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

2. Open the deployed URL, enter that same code and choose a unique passphrase of at least 8 characters, preferably several random words. Keep an offline copy in a safe place. Avoid quotes, song lyrics and personal details. The setup code cannot open an existing vault.
3. Add emergency contacts with international dialing codes. Mark the most urgent ones as priority. Lock, then verify on a second device. Once verified, remove the now-unneeded setup secret with `npx wrangler secret delete SETUP_CODE`. Existing vaults do not need it.
4. Memorize the exact address and practice unlocking periodically. Carry a paper copy of critical numbers in case of an outage. Do not use a public link shortener for a passphrase entry page.

For updates, use the same Cloudflare account, Worker name, Durable Object class and migration history, then run `npm run deploy`. Do not delete the Worker or its storage. The deployment serves both assets and the API; GitHub Pages alone cannot run the backend.

**Cost:** Designed for the [Workers Free plan](https://developers.cloudflare.com/workers/platform/pricing/) with a [SQLite-backed Durable Object](https://developers.cloudflare.com/durable-objects/platform/pricing/). Stay on Free; daily quotas can interrupt availability. See [Cloudflare secrets](https://developers.cloudflare.com/workers/configuration/secrets/) for setup details.

## Borrowed devices

Use a private window on a device you trust. Verify the URL before typing. Decline password saving. Tap a contact number, or read it on a PC. Lock and close the window. Switching apps or hiding the page locks it, as does two minutes of inactivity. Calls can remain in the dialer history. Private browsing does not protect against monitoring software, malicious extensions or cameras.

## Security and limits

- Contact fields are encrypted together in the browser with AES-256-GCM and a new 96-bit IV for each save. PBKDF2-SHA-256 (600,000 iterations, 16-byte random salt) and HKDF separate encryption and API authorization keys. The server stores a hash of the authorization value, encrypted data, public salt and revision. The passphrase and encryption key are not sent to the API.
- The authorization value is reusable and sensitive. HTTPS and trustworthy hosting are essential. The server can see request metadata. Compromised hosting could serve altered JavaScript. A database copy permits offline passphrase guesses. IP rate limiting (30 POSTs per minute per location) is not a guarantee against abuse.
- Anyone who knows the passphrase can read or edit the vault. There is no identity check or password reset. If exposed, change your passphrase on a trusted device. Previously downloaded data cannot be revoked. This project is not independently audited.
- Up to 1,000 numbers per vault, within the 950 KB encoded request limit. Concurrent stale writes are rejected. The app does not store contacts in browser storage, but cannot control password managers, device history, or screenshots. No real data belongs in GitHub.

## Development

Run `npm test` for cryptography and import/export tests. For local testing only, put `SETUP_CODE=your-random-test-code-at-least-20-characters` in an ignored .dev.vars file, then run `npm run dev`. Use fictional data. Local state stays under .wrangler and is separate from your deployed vault. Run `npx wrangler deploy --dry-run` to check packaging. The static demo uses public/config.js with demo enabled in a separate build, never the production config.
