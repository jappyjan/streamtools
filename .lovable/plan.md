

## AI Bot Trigger

Add a new "AI" trigger type that uses Lovable AI to autonomously decide whether to respond to chat messages based on a user-defined personality and instructions.

### How It Works

The AI trigger is evaluated on every incoming chat message (in the webhook). The entire recent chat history (last N messages) plus the bot's personality/instructions are sent to Lovable AI. The AI decides: respond with a message, or do nothing. This is implemented via tool calling — the AI calls either `send_message(text)` or `do_nothing()`.

### Config Shape

```typescript
interface AiTrigger {
  id: string;
  triggerType: 'ai';
  enabled: boolean;
  personality: string;      // e.g. "You are a sarcastic bot that roasts viewers"
  instructions: string;     // e.g. "Only respond to ~20% of messages. Never be truly mean."
  cooldownSeconds: number;  // min seconds between AI responses (default 30)
  historySize: number;      // how many recent messages to include as context (default 20)
  lastFiredAt?: number;
}
```

### Changes

#### `src/pages/BotConfig.tsx`
- Add `AiTrigger` interface to the trigger union
- Add new "AI" tab with `Brain` icon from lucide
- UI fields: personality textarea, instructions textarea, cooldown slider, history size input
- Add/update/delete helpers following the same pattern as other triggers
- "How It Works" section explaining the AI behavior

#### `supabase/functions/twitch-bot-webhook/index.ts`
- Maintain a rolling chat history buffer in widget config (`recentChatHistory: {user, message, timestamp}[]`), capped at max history size
- On each `channel.chat.message`: append to history buffer, then check AI triggers
- For each enabled AI trigger (respecting cooldown): call Lovable AI Gateway with the personality as system prompt, instructions + recent chat history as context, and two tools: `send_message` and `do_nothing`
- If AI calls `send_message`, send the message to Twitch chat and update `lastFiredAt`
- If AI calls `do_nothing`, skip silently
- Save updated history buffer back to widget config

#### New edge function: `supabase/functions/twitch-bot-ai/index.ts`
Actually, better to keep it inline in the webhook to avoid an extra function call and latency. The Lovable AI call is a simple fetch to the gateway.

### AI Prompt Design

```
System: {personality}

User: 
Instructions: {instructions}

Recent chat (last {N} messages):
[HH:MM] UserA: hello everyone
[HH:MM] UserB: nice stream!
[HH:MM] UserC: lol

Latest message from "{username}": "{message}"

Decide: should you respond? Use send_message if yes, do_nothing if not.
```

Tools:
- `send_message(text: string)` — send a chat message
- `do_nothing()` — stay silent

### Files
- `src/pages/BotConfig.tsx` — new AI tab in UI
- `supabase/functions/twitch-bot-webhook/index.ts` — AI trigger evaluation + chat history tracking

