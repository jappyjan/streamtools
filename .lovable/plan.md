

## Plan: Bot Emoji Prefix for Loop Protection

### Approach
1. **`supabase/functions/twitch-bot-webhook/index.ts`**: 
   - Prefix all bot responses with `🤖 ` before sending via Helix API
   - Change the self-message guard from a blanket skip to: skip only if `chatterUserId === broadcasterId` **AND** message starts with `🤖`

This way the broadcaster can still send `!lurk` and trigger the bot, but the bot's own `🤖 Lurking...` reply won't re-trigger anything.

### Files changed
- `supabase/functions/twitch-bot-webhook/index.ts` (2 small edits)

