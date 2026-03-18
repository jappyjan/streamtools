

## Multi-Account Twitch Connections

Allow users to link multiple Twitch accounts (e.g. main streamer account + dedicated bot account) and choose which account sends bot messages.

### Architecture

- **Primary account**: Used for EventSub subscriptions (alerts, stream events, chat listening). Always the broadcaster's own account.
- **Bot account(s)**: Additional accounts that can be selected as the "sender" for bot responses. Each bot widget gets a `sendConnectionId` config field.

### Database Changes

**Migration on `twitch_connections`:**
1. Add `label` column (`text`, default `'primary'`) to distinguish accounts
2. Drop the existing unique constraint on `user_id`
3. Add unique constraint on `(user_id, twitch_user_id)` to prevent linking the same Twitch account twice
4. Add unique constraint on `(user_id, label)` to prevent duplicate labels

### Frontend Changes

**1. Settings page** (`src/pages/Settings.tsx`)
- Show all connected accounts in a list (primary + bot accounts)
- Each card shows label, username, and disconnect button
- "Add Bot Account" button to connect additional accounts
- Primary account cannot be deleted if bot accounts exist

**2. TwitchConnectionCard** (`src/components/TwitchConnectionCard.tsx`)
- Accept a `connectionLabel` prop (default `'primary'`)
- Pass `label` through the OAuth flow so `twitch-oauth` knows whether to upsert primary or insert a new bot connection

**3. Bot Config page** (`src/pages/BotConfig.tsx`)
- Add a "Send messages as" dropdown at the top of the bot config
- Lists all connected Twitch accounts for the user
- Stores selected `sendConnectionId` in widget config
- Defaults to primary if not set

**4. useTwitchSettings hook** (`src/hooks/useTwitchSettings.ts`)
- Add `connections` array to return all linked accounts (id, label, username)

### Backend Changes

**5. `twitch-oauth` function**
- Accept optional `label` parameter (default `'primary'`)
- For `'primary'`: upsert on `(user_id, label)` as before
- For other labels: upsert on `(user_id, twitch_user_id)` or insert new

**6. `twitch-bot-webhook` `sendChatMessage`**
- Accept optional `connectionId` parameter
- If `sendConnectionId` is set in widget config, fetch that specific connection row by `id`
- Fall back to primary connection if not found

**7. `twitch-bot-manage`**
- Still uses primary connection for EventSub subscriptions (app access token + broadcaster scopes)
- No change to subscription logic

**8. `twitch-bot-timed`**
- Same pattern: use `sendConnectionId` from config when sending messages, fall back to primary

### Files Modified
- `supabase/migrations/` — new migration for schema changes
- `src/pages/Settings.tsx` — multi-account list UI
- `src/components/TwitchConnectionCard.tsx` — label-aware connection card
- `src/hooks/useTwitchSettings.ts` — return all connections
- `src/pages/BotConfig.tsx` — "Send as" account selector
- `src/pages/TwitchCallback.tsx` — pass label through OAuth flow
- `supabase/functions/twitch-oauth/index.ts` — label-aware upsert
- `supabase/functions/twitch-bot-webhook/index.ts` — use selected connection for sending
- `supabase/functions/twitch-bot-timed/index.ts` — use selected connection for sending
- `supabase/functions/twitch-bot-manage/index.ts` — always use primary for subscriptions

