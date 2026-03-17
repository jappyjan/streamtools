

## Auto-pause bot when stream is offline

Yes, this is very doable. You already receive `stream.online` and `stream.offline` EventSub events in `twitch-bot-webhook`. We can use these to set a `streamOnline` flag in the widget config, then check that flag everywhere before doing work.

### What changes

**1. `twitch-bot-webhook/index.ts`** — Set `streamOnline` flag on stream events
- On `stream.online`: set `config.streamOnline = true`
- On `stream.offline`: set `config.streamOnline = false`
- On `channel.chat.message`: early-return if `config.streamOnline !== true` (skip all trigger processing — chat triggers, nth message, AI triggers)

**2. `twitch-bot-timed/index.ts`** — Skip timed triggers when offline
- After the `if (!config?.botActive) continue;` check, add `if (!config?.streamOnline) continue;` so interval/scheduled messages only fire during live streams

**3. No UI changes needed** — This is fully automatic. The bot activates when the stream goes live and pauses when it goes offline. The `botActive` toggle remains the manual override.

### Edge case handling
- Existing widgets won't have `streamOnline` set yet. We treat `undefined` as `false` (paused) to be safe — the flag gets set to `true` on the next `stream.online` event. Alternatively, we could treat `undefined` as `true` to avoid breaking existing active bots until the next stream cycle. I'll go with treating `undefined` as "enabled" so existing running bots don't suddenly stop.

