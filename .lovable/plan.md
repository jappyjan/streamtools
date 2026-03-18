

## Clear Chat Messages — All Three Approaches

### Changes in `src/components/chat/TwitchChatRenderer.tsx`

**Option A — IRC CLEARCHAT/CLEARMSG handling**
- In the `ws.onmessage` handler, detect `CLEARCHAT` (clear all or single user) and `CLEARMSG` (delete single message)
- `CLEARCHAT #channel` with no target → `setMessages([])`
- `CLEARCHAT #channel :username` → filter out messages from that user
- `CLEARMSG` → parse `target-msg-id` tag and remove that specific message

**Option B — Stream status polling**
- Add a 60-second interval that calls the Twitch Helix API (via `twitch-data` edge function or a lightweight new endpoint) to check if the stream is live
- Track `wasLive` ref; on transition from `false` → `true`, call `setMessages([])`
- Uses `roomIdRef.current` (broadcaster ID) already captured from ROOMSTATE

**Option C — Reconnect-based clear**
- Add `setMessages([])` at the top of `ws.onopen` callback

### Backend support for Option B

Need a way to check stream status. The existing `twitch-data` function or a simple fetch in the component using the public Twitch IRC ROOMSTATE isn't enough for live status. Two options:
1. Add a `stream-status` action to the existing `twitch-data` edge function
2. Use the anonymous Twitch API — but this requires auth

I'll add a `stream_status` data type to the existing `twitch-data` function that returns `{ is_live: boolean }` for a given broadcaster ID.

### Files Modified
- `src/components/chat/TwitchChatRenderer.tsx` — all three clear mechanisms
- `supabase/functions/twitch-data/index.ts` — add `stream_status` query support

