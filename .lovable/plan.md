

## Bot Widget Code Review — Issues Found

### Bug 1: `refreshTokenIfNeeded` returns encrypted token instead of plaintext (all 4 edge functions)

In `refreshTokenIfNeeded`, when the token is NOT expired (the `else` branch on line 55-66 in each function), it returns `connection.access_token`. But by that point, the caller has already **decrypted** the access token and passed the **plaintext** value as `connection.access_token`. So the non-refresh path correctly returns plaintext.

However, in `twitch-bot-manage` (line 128-129), the decrypted access token is stored as `accessTokenEnc` (misleading name) and assigned to `connection.access_token`. The `refreshTokenIfNeeded` call's return value is **never used** — it refreshes tokens in DB but the function proceeds to use an app access token instead. This is harmless but wasteful.

**Verdict**: Not a bug, but the variable name `accessTokenEnc` is misleading since it holds the decrypted plaintext. No fix needed.

### Bug 2: Race condition — config overwrites between concurrent webhook invocations

This is the most serious issue. The `twitch-bot-webhook` function:
1. Reads `config` from DB (line 419)
2. Mutates it in memory (chat counts, trigger state, chat history)
3. Writes the entire config back (line 658-671)

If two chat messages arrive simultaneously (common in active chat), both read the same config, both increment counts independently, and the last write wins — **losing data** from the other invocation. This causes:
- Lost `streamChatCounts` increments (nth message triggers may not fire correctly)
- Lost `recentChatHistory` entries (AI gets incomplete context)
- Lost `lastFiredAt` updates (triggers could double-fire)

**Fix**: Use a Supabase RPC function with `jsonb_set` for atomic increments instead of read-modify-write. At minimum, use an optimistic locking pattern (version column) or narrow the update to only the changed fields.

### Bug 3: `twitch-bot-manage` uses `getClaims` which may not exist

Line 108: `supabaseAuth.auth.getClaims(token)` — this is not a standard Supabase JS client method. The standard method is `getUser(token)`. If this works, it's likely a custom/newer API, but it could fail on certain Supabase versions.

**Fix**: Replace with `supabase.auth.getUser(token)` which is the standard, documented approach.

### Bug 4: `twitch-bot-webhook` double-decrypts `client_secret` for stream context

Lines 612-618: The code decrypts `connRaw.client_secret` twice — once in the destructured array (index 1, discarded) and again explicitly on line 617. Wasteful but not a bug.

### Bug 5: `twitch-bot-timed` fetches ALL bot widgets, not just active ones

Line 311-314: Queries all bot widgets, then filters `botActive` in JS (line 329). Should filter in the query to reduce DB load.

**Fix**: Add `.eq('config->>botActive', 'true')` or filter with a proper JSONB query. Actually, JSONB filtering in Supabase `.eq` on nested config is unreliable — the current JS filter is acceptable, but wasteful at scale.

### Bug 6: `twitch-bot-control` scans all bot widgets to find matching secret

Lines 141-150: Fetches up to 100 bot widgets and iterates to find the matching `webhookControlSecret`. This is a linear scan and won't scale. Also, if there are >100 bot widgets, it could miss the target.

**Fix**: Not critical now but should eventually use a DB column or index for the control secret.

### Bug 7: No old subscription cleanup before creating new ones (manage + control)

When starting the bot via `twitch-bot-manage` or `twitch-bot-control`, old EventSub subscription IDs in the config are not deleted first. If the bot was previously stopped improperly (e.g., server crash), orphaned subscriptions remain on Twitch's side, consuming your subscription quota.

**Fix**: Before creating new subscriptions, delete any existing ones from `config.eventsubSubscriptionIds`.

### Bug 8: `twitch-bot-webhook` AI trigger — optimistic lock then final write overwrites

Lines 631-637: The AI trigger does an optimistic lock write of `lastFiredAt`. Then lines 658-671 do a SECOND write of the full config. The second write re-includes the AI trigger state, so the optimistic lock write was redundant (the final write supersedes it). Not a bug per se, but it means the "optimistic lock" is only effective during the AI API call window — which is the intent, so this is correct.

### Summary of actionable fixes (priority order)

1. **Race condition on config writes** (Bug 2) — Most impactful. Use atomic DB operations for `streamChatCounts` and `recentChatHistory` instead of read-modify-write.
2. **Clean up old subscriptions before creating new ones** (Bug 7) — Prevents subscription quota exhaustion.
3. **Replace `getClaims` with `getUser`** (Bug 3) — Reliability.
4. **Limit 100 in control secret scan** (Bug 6) — Minor scalability concern.

### Files to modify
- `supabase/functions/twitch-bot-webhook/index.ts` — atomic config updates (Bug 2)
- `supabase/functions/twitch-bot-manage/index.ts` — cleanup old subs (Bug 7), fix auth (Bug 3)
- `supabase/functions/twitch-bot-control/index.ts` — cleanup old subs (Bug 7)
- New DB migration — create an RPC function for atomic chat count increment

