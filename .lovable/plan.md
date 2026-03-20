

## Fix: Alerts Flaky + Bot Chat Bugs

### Issue 1: AlertWidget WebSocket reconnects too aggressively

The AlertWidget hardcodes a 15-second keepalive timeout. Twitch sends the actual `keepalive_timeout_seconds` in the `session_welcome` message, but the code ignores it and only starts the timeout after the first `session_keepalive` message. This causes unnecessary reconnects, which means brief windows where events are missed (alerts don't fire).

**Fix in `src/components/AlertWidget.tsx`:**
- Read `payload.session.keepalive_timeout_seconds` from the welcome message
- Start the keepalive timeout immediately after welcome (with the correct duration + buffer)
- Use `(keepalive_timeout_seconds + 5) * 1000` as the timeout instead of hardcoded 15000ms
- This reduces unnecessary reconnects and avoids missing events

### Issue 2: `twitch-bot-timed` uses wrong broadcaster_id with bot accounts

When a bot account is configured as the sender (`sendConnectionId`), the timed function uses the bot's `twitch_user_id` as both `broadcaster_id` AND `sender_id` in the Helix chat/messages API call. This is wrong — `broadcaster_id` must always be the streamer's channel ID (primary connection), while `sender_id` should be the bot account.

**Fix in `supabase/functions/twitch-bot-timed/index.ts`:**
- Always fetch the primary connection to get the broadcaster's `twitch_user_id`
- Pass the primary's `twitch_user_id` as `broadcaster_id` and the send connection's `twitch_user_id` as `sender_id`
- Update `sendChatMessage` signature to accept separate `broadcasterId` and `senderId` parameters (matching `twitch-bot-webhook` and `twitch-bot-control`)

### Files Modified
- `src/components/AlertWidget.tsx` — dynamic keepalive timeout from session welcome
- `supabase/functions/twitch-bot-timed/index.ts` — fix broadcaster_id when using bot accounts

