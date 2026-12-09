# Migrating from Lovable (Supabase) to Convex

> **Done on 2026-12-09.** All data was imported into production, the bots were moved to Convex, and the Lovable project and its export function were deleted. The export function source (`supabase/`) was removed from the repo; it is still in git history if you ever need to rerun an import. This file is kept as a record.

This moves everything:

- users, who keep their passwords
- widgets, Twitch connections and user settings
- uploaded images, videos and sounds

Old overlay links keep working because widgets keep their old IDs. The import is idempotent, so you can do a test run first and a final run at cutover.

## What gets migrated

| Supabase | Convex | Notes |
| --- | --- | --- |
| `auth.users` (email + bcrypt hash) | `users` + `authAccounts` | Same passwords. Everyone signs in once more, because sessions can't move. |
| `widgets` | `widgets` | Old UUID kept as `legacyId`, so `/overlay/<old-uuid>` still works. File URLs in configs are rewritten. |
| `twitch_connections` | `twitchConnections` | Decrypted by the export, re-encrypted with the new `TOKEN_ENCRYPTION_KEY`. Bot `sendConnectionId`s are remapped. |
| `user_settings` | `userSettings` | |
| Storage buckets `scene-images`, `alert-media` | Convex file storage | |
| Edge functions + `pg_cron` | `convex/twitch.ts`, `convex/http.ts`, `convex/bot.ts`, `convex/crons.ts` | |

## 1. Convex project

```sh
npx convex login
npx convex dev --configure=new      # creates the project and a dev deployment, writes .env.local
node scripts/setup-convex-env.mjs --site-url http://localhost:8080
```

For production, create a **production deploy key** in the Convex dashboard (Project → Settings → Deploy keys), then run:

```sh
export CONVEX_DEPLOY_KEY=prod:...           # or prefix each command below with it
npx convex deploy
node scripts/setup-convex-env.mjs --prod --site-url https://<your-vercel-domain>
```

## 2. Vercel

1. In Vercel, choose **Import** and pick the GitHub repo. `vercel.json` already sets the build command.
2. Add the environment variable `CONVEX_DEPLOY_KEY` (the production key) and deploy.
3. If the domain differs from what you passed as `--site-url`, rerun `setup-convex-env.mjs --prod --site-url ...`.

## 3. Export from Lovable

The export function is already in the repo at `supabase/functions/export-for-convex/index.ts`. Its token comes from a secret, so the token never lands in this public repo.

1. Generate a token with `openssl rand -hex 32`. It must be at least 32 characters.
2. In Lovable, ask:
   > Add a secret named `CONVEX_EXPORT_TOKEN`, then deploy the existing edge function `export-for-convex` from `supabase/functions/export-for-convex/index.ts` without modifying it.

   Paste the token into Lovable's secret form, never into the chat.
3. Check that it works:
   ```sh
   curl -s -X POST -H "x-export-token: <token>" https://<project-ref>.supabase.co/functions/v1/export-for-convex | head -c 300
   ```
   Look at `warnings` in the output. If it says password hashes were not exported, stop and sort that out first, or those users won't be able to sign in.

## 4. Import (test run)

```sh
npx convex run --prod migration:importFromSupabase \
  '{"exportUrl":"https://<project-ref>.supabase.co/functions/v1/export-for-convex","token":"<token>"}'
npx convex run --prod migration:stats
```

Sign in on the new site with your old password and check your widgets and overlays.

## 5. Cutover

1. Re-run the import so it picks up anything changed since the test run.
2. Move running bots over to Convex:
   ```sh
   npx convex run --prod migration:restartActiveBots
   ```
   This deletes each running bot's Twitch EventSub subscriptions (which point at the old Supabase webhook) and re-creates them against Convex. From then on the old Lovable app no longer receives bot events.
3. **Delete the `export-for-convex` function and the `CONVEX_EXPORT_TOKEN` secret in Lovable**, then remove `supabase/` from the repo. The function's response contains password hashes and Twitch secrets.

## 6. What users need to update

- **OBS browser sources:** replace the old domain with the new one (`https://<new-domain>/overlay/<same-id>`). If you move a custom domain over to Vercel instead, nothing changes.
- **OBS bot control script:** the webhook URL changed to `https://<deployment>.convex.site/twitch-bot-control`. Copy the new Lua script from the bot page. The secret is unchanged.
- **Twitch developer app:** add `https://<new-domain>/twitch-callback` as an OAuth redirect URL. This only matters when connecting an account again; existing connections keep working.
- **Sign in:** same email and password as before.

## Known differences

- **AI triggers are paused.** They used Lovable's AI gateway. Their configuration is kept.
- **The bot webhook was fixed.** The last Lovable version of `twitch-bot-webhook` referenced undefined variables, so chat triggers and nth-message triggers never fired. They work again.
- **Bot state updates are now transactional.** Chat counts, history and cooldowns update in one Convex mutation, which fixes the race described in Lovable's plan.
- **Secrets stay server-side.** The public overlay query no longer exposes bot secrets. Overlays can only read Twitch data for their own widget, instead of for any user ID.
