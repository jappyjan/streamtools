

## Fix: Smart Fallback for Hype Train Authorization Errors

### Problem
The `twitch-eventsub` edge function logs show `403 Forbidden — "subscription missing proper authorization"` for `channel.hype_train.begin` and `channel.hype_train.end`. This means the user's OAuth token lacks the `channel:read:hype_train` scope. The version (v2) is already correct — this is purely a scope/authorization issue.

All other EventSub subscriptions (follow, sub, cheer, raid, chat, etc.) are registering successfully.

### Solution
Update the `twitch-eventsub` edge function to handle 403 errors as non-fatal warnings. When a subscription fails with 403, mark it as `skipped` instead of `error`, and log a clear message about missing permissions. This keeps all other alerts working without noisy error logs.

### Changes

**File: `supabase/functions/twitch-eventsub/index.ts`**
- In the subscription creation loop, catch `403` responses separately
- Mark them as `status: 'skipped'` with a reason like `"missing scope — reconnect Twitch with required permissions"`
- Log at `warn` level instead of `error` level
- Only log at `error` level for truly unexpected failures (5xx, network errors, etc.)

This way:
- Hype Train alerts will automatically work if the user has the scope
- If the scope is missing, the system skips silently with a warning
- No more noisy error logs for expected permission gaps

