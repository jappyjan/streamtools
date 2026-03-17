

## Add "Nth Message" Chat Trigger

A new trigger type that fires when a user sends their Nth message in the current stream session. Requires tracking stream online/offline state and per-user message counts, all server-side.

### New Trigger Type

```typescript
interface NthMessageTrigger {
  id: string;
  triggerType: 'nthMessage';
  enabled: boolean;
  response: string;        // supports {user}, {count}
  messageNumber: number;   // fire on the Nth message (e.g. 1 = first message)
  cooldownPerUser: boolean; // only fire once per user per stream (default true)
}
```

### Stream Session & Message Count Tracking

Store in widget config:
- `streamSessionId: string | null` — current stream session identifier
- `streamChatCounts: Record<string, number>` — maps `chatter_user_id` to message count in current session

**Stream detection approach**: Subscribe to `stream.online` and `stream.offline` EventSub events alongside the existing `channel.chat.message` subscription. When `stream.online` fires, reset `streamChatCounts` to `{}` and set a new `streamSessionId`. When `stream.offline`, clear it.

### Changes

#### `supabase/functions/twitch-bot-manage/index.ts`
- On `start`: create two additional EventSub subscriptions for `stream.online` and `stream.offline` (same webhook URL, same secret)
- Store all three subscription IDs in config (`eventsubSubscriptionIds: string[]`)
- On `stop`: delete all three subscriptions

#### `supabase/functions/twitch-bot-webhook/index.ts`
- Handle `stream.online` notifications: reset `streamChatCounts` to `{}`, set `streamSessionId`
- Handle `stream.offline` notifications: clear session data
- On every `channel.chat.message`: increment `streamChatCounts[chatterUserId]`
- After incrementing, check all `nthMessage` triggers: if count equals `messageNumber`, fire the response
- Add `{count}` placeholder support to `buildResponse`

#### `src/pages/BotConfig.tsx`
- Add `NthMessageTrigger` interface and include in `BotTrigger` union
- Add new tab "Nth Message" with icon `Hash` (from lucide)
- UI per trigger: enable/disable, message number input (default 1), response textarea with `{user}` and `{count}` placeholders
- Filter and render like other trigger types
- Update "How It Works" card with description
- Update `normalizeTrigger` to handle the new type

### UI for the trigger card
- **Message Number**: number input, min 1 — "React when a user sends their Nth message"
- **Response**: textarea with placeholder hints for `{user}` and `{count}`
- Simple and clean, matches existing trigger card layout

### Files
- `src/pages/BotConfig.tsx`
- `supabase/functions/twitch-bot-webhook/index.ts`
- `supabase/functions/twitch-bot-manage/index.ts`

