
Root-cause analysis (from code + backend logs):
- Your DB config for `Message Sound` is correct (`nthMessage.enabled=true`, `messageNumber=1`, `repeatNth=true`, sound URL set).
- `twitch-eventsub` logs show frequent re-registrations for the same two alert widgets every ~20–30s, which strongly indicates websocket churn/reconnect loops.
- In `AlertWidget.tsx`, keepalive timeout is only reset on `session_keepalive`, not on normal `notification` messages. During active chat, keepalives may not arrive, so the socket can be closed even while healthy.
- `session_reconnect` handling creates a new `WebSocket` without reattaching handlers (critical bug), which can leave a “connected-looking but non-processing” socket.
- With two OBS alert sources, these reconnect bugs can cause event gaps and flaky nth-message sounds.

Implementation plan (exhaustive fix set):

1) Harden websocket liveness in `src/components/AlertWidget.tsx`
- Introduce a single `bumpLivenessTimer()` helper.
- Call it on every inbound EventSub message (`session_welcome`, `session_keepalive`, `notification`, `session_reconnect`) instead of only keepalive.
- Wrap JSON parsing and message handling in try/catch so one bad payload never kills processing.

2) Replace reconnect flow with a single socket lifecycle function
- Refactor to `openSocket(url)` that always attaches `onopen/onmessage/onerror/onclose`.
- On `session_reconnect`, call `openSocket(reconnect_url)` (not raw `new WebSocket(...)`).
- Prevent duplicate reconnect timers and stale sockets (clear old timers before scheduling new reconnect).
- Add `isUnmounted` guard so cleanup doesn’t spawn zombie reconnects.

3) Reduce missed-event windows during reconnects
- Lower reconnect delay for unexpected close (e.g. 1s with capped backoff) so gaps are smaller.
- Ensure EventSub registration is only done when needed for fresh sessions; for reconnect URL sessions, preserve continuity and avoid unnecessary extra churn.

4) Reduce EventSub load to avoid hidden subscription pressure
- In `supabase/functions/twitch-eventsub/index.ts`, build subscriptions from widget config instead of always creating all event types.
  - Subscribe to `channel.chat.message` only if `nthMessage.enabled`.
  - Subscribe to `stream.online/offline` only if `nthMessage.enabled` (for count resets).
  - Subscribe follow/sub/etc only if those alert types are enabled.
- Return explicit per-type status and surface non-created `channel.chat.message` in overlay logs.

5) Improve observability for this exact bug pattern
- In `AlertWidget.tsx`, add concise logs for:
  - socket opened/closed + reason,
  - liveness timer reset source,
  - `channel.chat.message` received,
  - nth trigger decision + sound dispatch.
- Keep current sound fast-path, but add optional periodic cleanup of stale `activeSoundsRef` entries in edge cases where media events don’t fire in OBS CEF.

Validation plan (must pass before closing):
- Test with both OBS sources loaded simultaneously (`Arc Casette` + `Message Sound`).
- Send burst chat, pause 2–5s, send again repeatedly for several minutes.
- Confirm no dead period after pauses, and confirm `twitch-eventsub` registration logs are no longer cycling every ~20–30s.
- Confirm nth-message sound keeps firing on every incoming message after idle intervals.

Files to update:
- `src/components/AlertWidget.tsx`
- `supabase/functions/twitch-eventsub/index.ts`
