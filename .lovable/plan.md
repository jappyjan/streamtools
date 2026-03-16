

# 7TV Emote Support via REST API — Chat Widget

## Changes

### `src/components/chat/TwitchChatRenderer.tsx`
1. **Add `show7TVEmotes: boolean` to `ChatStyleConfig`** (default `true`)
2. **Parse `ROOMSTATE` IRC messages** to extract `room-id` (Twitch user ID for the joined channel)
3. **Fetch 7TV emotes** when `room-id` is captured and `show7TVEmotes` is enabled:
   - Global: `GET https://7tv.io/v3/emote-sets/global` → `emotes[]`
   - Channel: `GET https://7tv.io/v3/users/twitch/{room_id}` → `emote_set.emotes[]`
   - Build a `Map<string, { url: string, isZeroWidth: boolean }>` from both
   - CDN URL pattern: `https://cdn.7tv.app/emote/{emote.id}/2x.webp`
   - Zero-width flag: `emote.flags & 1` (bit 0 = zero-width)
4. **Update `renderMessageWithEmotes`**: After Twitch native emotes are rendered, scan remaining text segments for 7TV emote name matches:
   - Split text by whitespace, check each word against the map
   - Replace matches with `<img>` tags
   - Zero-width emotes render with `position: relative; margin-left: -100%` to overlay the previous emote

### `src/components/chat/ChatStyleControls.tsx`
- Add a "7TV Emotes" toggle in the Badges card section

### `src/components/ChatWidget.tsx` & `src/pages/ChatConfig.tsx`
- Add `show7TVEmotes: true` to `defaultStyleConfig`

