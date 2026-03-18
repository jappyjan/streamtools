

## Webhook Bot Control with OBS Lua Scripts

### Overview
Create a public edge function `twitch-bot-control` that allows external tools (OBS) to start/stop bots via a shared secret. Add welcome/goodbye messages on toggle. Provide copy-pasteable OBS Lua scripts in the UI.

### 1. Edge Function: `supabase/functions/twitch-bot-control/index.ts`

- Public endpoint (`verify_jwt = false` in config.toml)
- Accepts `POST { "secret": "...", "action": "start" | "stop" | "toggle", "scene": "..." }`
- Looks up widget by matching `config->>webhookControlSecret` using service role
- Delegates to the same start/stop logic as `twitch-bot-manage` (decrypt primary connection, get app access token, create/delete EventSub subscriptions)
- After toggling, if `welcomeMessage` / `goodbyeMessage` is configured in widget config, send it to chat via the send connection (or primary fallback)
- Returns `{ status: "started" | "stopped", scene: "..." }`

### 2. Config Changes

**`supabase/config.toml`** — add:
```toml
[functions.twitch-bot-control]
verify_jwt = false
```

**`BotConfigType`** — add fields:
```typescript
webhookControlSecret?: string | null;
webhookWelcomeMessage?: string;
webhookGoodbyeMessage?: string;
```

### 3. UI in `src/pages/BotConfig.tsx`

Add a new **"OBS Webhook Control"** card in the right sidebar (below Bot Status), containing:

- **Generate Secret** button — creates a random 64-char hex, saves to widget config
- **Revoke** button — clears the secret
- **Copy Webhook URL** — the full POST URL
- **Welcome Message** — text input for message sent when bot starts via webhook
- **Goodbye Message** — text input for message sent when bot stops via webhook
- **OBS Lua Script** — a collapsible/expandable code block with a ready-to-use Lua script pre-filled with the webhook URL and secret. The script includes:
  - Configurable "active scenes" list (scenes where bot should run)
  - On scene change: if new scene is in active list and bot is stopped → call `start`; if not in list and bot is running → call `stop`
  - Copy button for the entire script

### 4. OBS Lua Script Template

The script will be generated dynamically with the user's webhook URL and secret embedded. It includes:
- `active_scenes` setting (comma-separated scene names where bot should be active)
- Alternatively `inactive_scenes` for blacklist mode
- A toggle for whitelist vs blacklist mode
- On `OBS_FRONTEND_EVENT_SCENE_CHANGED`: check scene name against list, POST to webhook with `start` or `stop` action

### 5. Chat Message on Webhook Toggle

In the `twitch-bot-control` function, after successfully starting/stopping:
- Read `webhookWelcomeMessage` (on start) or `webhookGoodbyeMessage` (on stop) from config
- If non-empty, send it to chat using the Twitch Helix `POST chat/messages` endpoint via the widget's send connection (or primary fallback)
- Uses the same decrypt + refresh token pattern already in `twitch-bot-webhook`

### Files Modified
- `supabase/config.toml` — add function config
- `supabase/functions/twitch-bot-control/index.ts` — new edge function
- `src/pages/BotConfig.tsx` — webhook control UI section with Lua script display

