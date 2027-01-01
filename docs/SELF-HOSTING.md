# Self-hosting Loot

Loot stores your library locally. You only need this guide if you want a **build of Loot** that syncs via a server you operate. Never share your OAuth JSON, server secrets or backups. The server can read synced content. There is no end-to-end encryption.

## Build the extension

Use the source repository, Node.js 25 and an unused subdomain on a domain you control in Cloudflare. Replace sync.example.org throughout. From the project root run

```sh
npm ci
npm run self-hosted -- https://sync.example.org
```

Keep the generated folder in dist. Save the printed EXTENSION_IDS and PUBLIC_ORIGIN values. Keep the generated cloud/instance-*.pub file to preserve your installation ID on later builds. Each server build has its own extension ID and storage. Keep the same directory when updating an installation. Use the **same build** on both devices.

## Provision your own Cloudflare account

1. Install Wrangler with `npm install --no-save --package-lock=false wrangler@4`. Run `npx wrangler login` and `npx wrangler whoami`. Check the selected account before proceeding.
2. From the project root, run `npx wrangler d1 create loot-self-hosted --update-config=false`. Choose an account with no existing Worker or D1 database using that name. Keep the database ID. [D1 commands](https://developers.cloudflare.com/workers/wrangler/commands/d1/)
3. Copy cloud/wrangler.example.jsonc to cloud/wrangler.self-hosted.jsonc. Set database_id and both printed variables. Change routes[0].pattern to your hostname without https://. Keep the file valid JSON. [Custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
4. From the project root, initialize the new database and deploy. Enter the one verified Google email allowed to sign in when prompted for LOOT_EMAIL.

```sh
npx wrangler d1 execute loot-self-hosted --config cloud/wrangler.self-hosted.jsonc --remote --file cloud/schema.sql
npx wrangler deploy --config cloud/wrangler.self-hosted.jsonc
npx wrangler secret put LOOT_EMAIL --config cloud/wrangler.self-hosted.jsonc
```

## Connect Google

1. In your own Google Cloud project, configure Google Auth Platform. Create a [Web application OAuth client](https://developers.google.com/workspace/guides/create-credentials) with the exact redirect URI printed during the build, such as https://sync.example.org/auth/callback. Loot requests openid and email.
2. Download the JSON outside the repository. From the root, run `node cloud/setup-oauth.mjs "/path/to/client.json"` to validate it. Repeat with `--apply` appended to store both secrets on the new Worker. The helper refuses to overwrite existing credentials.
3. Check that /health on your server reports configured true. On each device, open chrome://extensions, enable Developer mode and select the generated folder through **Load unpacked**, then follow the [device instructions](cloud-sync.md). Use **Kelola → Ekspor** and **Kelola → Impor** to copy existing data if desired.

## Limits and tests

Sessions last 30 days. Each account has 50 MiB of encoded storage, including deletion markers. A card can use up to 8 MiB before compression and 1,950,000 bytes after compression and Base64. Local storage and server quotas still apply. Logging out does not erase either copy.

Run `node scripts/project.cjs qa-self-hosted` to check an offline build with a temporary profile. Test real login, sync and a second device on your server before relying on it for transfers.
