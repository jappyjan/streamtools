

# Central Settings for Twitch & Shared Config

## Current State

- Twitch credentials (client_id, client_secret, tokens) are stored in `twitch_connections` table per user
- Twitch connection UI (entering client ID/secret, OAuth flow, disconnect) lives **only** in `CreditsConfig.tsx`
- Chat widget stores channel name per-widget in its config JSON
- No central "settings" page exists — users can't set their Twitch username once and reuse it

## Design

### New Database Table: `user_settings`

A **public-safe** settings table for non-sensitive data (twitch username, display preferences):

```sql
CREATE TABLE public.user_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  twitch_username text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- RLS: users can CRUD their own row
-- Trigger: auto-update updated_at
```

The existing `twitch_connections` table stays for **sensitive** credential storage (encrypted tokens, client_id, client_secret). No changes needed there.

### New Settings Page (`/settings`)

A central page with sections:
1. **Twitch Account** — set/view twitch username, connect/disconnect Twitch OAuth (move the connection UI from CreditsConfig here)
2. Shows connection status (connected as X, or not connected)

### Refactoring

1. **`CreditsConfig.tsx`**: Remove the entire "Twitch Connection" card (client ID/secret inputs, connect button, disconnect button). Replace with a link/banner: "Configure Twitch in Settings" if not connected, or show "Connected as {username}" with a link to settings.

2. **`ChatConfig.tsx`**: Remove the manual channel name input. Auto-populate from `user_settings.twitch_username`. Show a note like "Channel set from your Twitch settings" with a link to `/settings`. Keep an optional override field if the user wants to display a different channel's chat.

3. **`Dashboard.tsx`**: Add a Settings button/link in the header (gear icon → `/settings`).

4. **`TwitchCallback.tsx`**: After successful OAuth, also upsert `user_settings.twitch_username` with the returned username.

5. **`App.tsx`**: Add `/settings` route.

6. **Chat widget default config**: Remove `channel: ''` from widget config defaults. The chat renderer will receive the channel from settings context or as a prop resolved from settings.

### Data Flow

```text
user_settings (public-safe)        twitch_connections (encrypted secrets)
├── twitch_username                ├── client_id (encrypted)
└── user_id                        ├── client_secret (encrypted)
                                   ├── access_token (encrypted)
                                   ├── refresh_token (encrypted)
                                   └── twitch_user_id
```

Widgets reference the user's twitch_username from `user_settings` instead of storing it per-widget. The chat widget config can optionally override the channel.

### New Hook: `useTwitchSettings`

A shared hook that fetches both `user_settings` and `twitch_connections` (just username + connection status) for the current user. Used by CreditsConfig, ChatConfig, and the new Settings page.

### Migration

One migration:
- Create `user_settings` table with RLS
- Add `updated_at` trigger
- Backfill from existing `twitch_connections` data (copy `twitch_username` into `user_settings`)

### Files Changed

| File | Action |
|------|--------|
| Migration SQL | Create `user_settings` table, RLS, trigger, backfill |
| `src/pages/Settings.tsx` | **New** — central settings page |
| `src/hooks/useTwitchSettings.ts` | **New** — shared hook |
| `src/pages/Dashboard.tsx` | Add Settings link in header |
| `src/pages/CreditsConfig.tsx` | Remove Twitch connection UI, use hook |
| `src/pages/ChatConfig.tsx` | Auto-populate channel from settings |
| `src/pages/TwitchCallback.tsx` | Also upsert `user_settings` |
| `src/App.tsx` | Add `/settings` route |

