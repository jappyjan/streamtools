

## Bot Widget -- Server-Side Architecture

You're right. Running bot logic client-side is a bad idea: multiple browser tabs = duplicate replies, and it exposes Twitch credentials. The bot must run entirely server-side.

### Architecture

The bot uses **Twitch EventSub webhooks** (not WebSocket). Twitch POSTs chat messages to our edge function, which checks them against stored triggers and responds.

```text
Twitch Chat Message
       │
       ▼
  EventSub Webhook (POST)
       │
       ▼
  twitch-bot-webhook edge function
       │
       ├─ Verify Twitch signature
       ├─ Look up widget config (triggers)
       ├─ Match message against triggers
       ├─ Apply cooldowns (in-memory or DB)
       └─ Send response via Twitch Helix API
```

### New Edge Function: `twitch-bot-webhook`

Handles two request types:
1. **Webhook verification** -- Twitch sends a challenge on subscription creation; we echo it back
2. **Chat message events** (`channel.chat.message`) -- Match against triggers, send response if matched

The function:
- Verifies the `Twitch-Eventsub-Message-Signature` header using HMAC-SHA256 with a per-widget webhook secret
- Loads the bot widget's trigger config from the `widgets` table
- Runs match logic (exact, contains, startsWith, regex, case-insensitive)
- Replaces placeholders (`{user}`, `{message}`) in the response
- Sends the reply via `POST https://api.twitch.tv/helix/chat/messages` using the owner's decrypted credentials
- Tracks cooldowns per trigger (stored in a `bot_cooldowns` table or managed via timestamps in widget config)

### New Edge Function: `twitch-bot-manage`

Called from the config page to start/stop the bot:
- **Start**: Creates an EventSub webhook subscription for `channel.chat.message` pointing to the `twitch-bot-webhook` URL, stores the webhook secret in the widget config
- **Stop**: Deletes the EventSub subscription

### Cooldown Storage

Add a simple `bot_trigger_cooldowns` table:
- `widget_id` (uuid), `trigger_id` (text), `last_fired_at` (timestamptz)
- Primary key on (widget_id, trigger_id)
- Public read RLS (edge function uses service role anyway)

Alternatively, keep it simpler: store `last_fired_at` per trigger in the widget's `config` JSON, updated by the webhook function. This avoids a new table but means concurrent edits could conflict. Given low frequency, this is acceptable for now.

**Decision**: Store cooldowns in widget config JSON to avoid a new table.

### Config Page: `BotConfig.tsx`

Two-panel layout:
- **Left**: Trigger list with add/edit/delete. Each trigger has:
  - Match type dropdown (exact, contains, startsWith, regex, case-insensitive)
  - Pattern input
  - Response input with placeholder docs (`{user}`, `{message}`)
  - Cooldown (seconds)
  - Enable/disable toggle
- **Right**: Bot status panel showing:
  - Start/Stop button (calls `twitch-bot-manage`)
  - Connection status indicator
  - Recent trigger matches log (future enhancement)

### Overlay

`BotWidget.tsx` returns `null`. The overlay renders nothing.

### Files to Create

| File | Purpose |
|---|---|
| `supabase/functions/twitch-bot-webhook/index.ts` | Receives Twitch EventSub webhooks, matches triggers, sends replies |
| `supabase/functions/twitch-bot-manage/index.ts` | Creates/deletes EventSub webhook subscriptions for bot start/stop |
| `src/pages/BotConfig.tsx` | Config UI for trigger management and bot start/stop |
| `src/components/BotWidget.tsx` | Empty overlay component (returns null) |

### Files to Modify

| File | Change |
|---|---|
| `src/App.tsx` | Add `/bot/:id` route |
| `src/pages/Dashboard.tsx` | Add bot to widget creation dropdown and type grouping (icon: `Bot`) |
| `src/pages/WidgetOverlay.tsx` | Add `case 'bot': return null` |
| `supabase/config.toml` | Add `[functions.twitch-bot-webhook]` and `[functions.twitch-bot-manage]` with `verify_jwt = false` |

### Twitch Scopes Required

`channel.chat.message` EventSub requires `user:read:chat` scope. Sending messages requires `user:write:chat`. The config page will check if the user's connection has these scopes and prompt re-auth if needed.

### Webhook URL

The webhook URL will be: `https://ajjyuynekxhcazzizsya.supabase.co/functions/v1/twitch-bot-webhook`

The webhook secret is generated per-widget when the bot is started and stored in the widget config. This secret is used to verify incoming Twitch signatures.

