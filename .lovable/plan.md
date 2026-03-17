

## Root Cause: Missing `user:bot` and `channel:bot` Scopes

The Twitch docs for `channel.chat.message` EventSub state:

> Requires `user:read:chat` scope from the chatting user. **If app access token used**, then additionally requires `user:bot` scope from chatting user, and either `channel:bot` scope from broadcaster or moderator status.

We are using an **app access token** (client credentials) to create the webhook EventSub subscription -- which is correct and required by Twitch for webhook transport. However, this means we need **two additional scopes** that the user must have authorized:

- `user:bot` -- allows the user's account to act as a bot
- `channel:bot` -- allows a bot to join the user's channel

We currently request `user:read:chat` and `user:write:chat`, which are needed for WebSocket-based EventSub and sending messages, but they are **not sufficient** for webhook-based EventSub with app access tokens.

## Plan

### 1. Add missing scopes to OAuth request
**File: `src/components/TwitchConnectionCard.tsx`**
- Add `user:bot` and `channel:bot` to the scopes array

### 2. Update re-auth dialog text
**File: `src/pages/BotConfig.tsx`**
- Update the dialog description to mention the `user:bot` and `channel:bot` scopes instead of (or in addition to) the current `user:read:chat` / `user:write:chat` text

### User action required
After implementation, the user must disconnect and reconnect their Twitch account to authorize the new scopes.

