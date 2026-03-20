

## Replace Emoji-Based Loop Protection with ID-Based Check

### Current Problem
The bot ignores its own messages by checking `chatMessage.startsWith("🤖")` — fragile and requires prefixing every bot message with an emoji.

### Better Approach
We already know the bot's Twitch user ID. When `sendConnectionId` is configured, we can look up that connection's `twitch_user_id`. If not configured, the bot sends as the primary (broadcaster), whose ID is already in `event.broadcaster_user_id`. We simply skip any message where `chatterUserId` matches the resolved sender ID.

### Changes

**`supabase/functions/twitch-bot-webhook/index.ts`**
1. After resolving the send connection (lines 514-523), extract its `twitch_user_id`
2. Replace the emoji check (line 509) with: `if (chatterUserId === senderTwitchId) return`
3. Remove the `🤖` prefix from all `sendChatMessage` calls in this function

**`supabase/functions/twitch-bot-timed/index.ts`**
- Remove the `🤖` prefix from the message body in `sendChatMessage`

**`supabase/functions/twitch-bot-control/index.ts`**
- Remove the `🤖` prefix from welcome/goodbye messages

### Logic sketch
```typescript
// Resolve who the bot sends as
const senderTwitchId = sendConnectionId
  ? (await getSendConnection(sendConnectionId)).twitch_user_id
  : broadcasterId; // primary = broadcaster

// Skip bot's own messages
if (chatterUserId === senderTwitchId) {
  return new Response("OK", { status: 200, headers: corsHeaders });
}
```

The send connection lookup already happens a few lines later — we just move it earlier (or do a lightweight query for just `twitch_user_id` before the full decrypt).

### Files Modified
- `supabase/functions/twitch-bot-webhook/index.ts` — ID-based skip, remove emoji prefix
- `supabase/functions/twitch-bot-timed/index.ts` — remove emoji prefix
- `supabase/functions/twitch-bot-control/index.ts` — remove emoji prefix

