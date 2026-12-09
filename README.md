# StreamKit (streamtools)

Stream overlays and a Twitch chat bot: timers, credits, scenes, chat, alerts and bot widgets you add to OBS as browser sources.

Originally built with Lovable (Supabase backend). It now runs on:

- **Frontend:** Vite, React, TypeScript, shadcn/ui and Tailwind, hosted on Vercel
- **Backend:** [Convex](https://convex.dev): database, auth ([Convex Auth](https://labs.convex.dev/auth), email + password), file storage, HTTP endpoints for Twitch webhooks, and a cron for timed bot messages

Moving from Lovable? See [MIGRATION.md](MIGRATION.md).

## Local development

```sh
npm install
npx convex dev          # first run: log in and create/link a Convex project; writes .env.local
node scripts/setup-convex-env.mjs --site-url http://localhost:8080   # once per deployment
npm run dev             # http://localhost:8080
```

Keep `npx convex dev` running while you work. It pushes changes in `convex/` and regenerates `convex/_generated`.

## Project layout

| Path | What |
| --- | --- |
| `src/` | React app. `src/lib/convex.ts` creates the client; pages call `api.*` functions. |
| `convex/schema.ts` | Tables: `widgets`, `twitchConnections`, `userSettings`, `files`, `testAlerts`, plus Convex Auth tables |
| `convex/widgets.ts` | Widget CRUD; `getPublic` is the unauthenticated overlay query |
| `convex/twitch.ts` | Twitch OAuth code exchange, credits data, alert EventSub registration, bot start/stop |
| `convex/http.ts` | `/twitch-bot-webhook` (Twitch EventSub) and `/twitch-bot-control` (OBS start/stop) |
| `convex/bot.ts`, `convex/crons.ts` | Chat bot triggers; interval and scheduled messages run every minute |
| `convex/migration.ts` | One-time import from the old Supabase backend |
| `supabase/functions/export-for-convex` | Temporary: the export side of the migration, run on Lovable Cloud. Delete it after migrating. |

## Environment variables (Convex deployment)

Set by `scripts/setup-convex-env.mjs`:

| Name | Purpose |
| --- | --- |
| `JWT_PRIVATE_KEY`, `JWKS` | Convex Auth session signing |
| `SITE_URL` | The frontend URL |
| `TOKEN_ENCRYPTION_KEY` | AES key for stored Twitch client secrets and tokens. Don't rotate it, or stored connections become unreadable. |

## Deploying

Vercel runs `npx convex deploy --cmd 'npm run build'` (see `vercel.json`). That deploys the Convex functions, then builds the frontend against the production Convex URL. Vercel only needs one environment variable: `CONVEX_DEPLOY_KEY`, a production deploy key from the Convex dashboard.

## Notes

- **AI bot triggers are paused.** They used Lovable's AI gateway. Their settings are kept, and the bot editor shows a notice.
- **Passwords use bcrypt** (custom `crypto` in `convex/auth.ts`), so accounts imported from Supabase keep their passwords.
