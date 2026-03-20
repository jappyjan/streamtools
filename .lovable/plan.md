

## Fix: Nth Message Sound Alerts Not Firing Reliably

### Root Cause

The alert system uses a **serial queue** — only one alert displays at a time, and each blocks for its full `duration` (1 second in your config). In active chat, messages arrive faster than the queue can drain:

1. Message 1 arrives → alert created, starts playing (1s duration)
2. Messages 2, 3, 4 arrive during that 1 second → queued
3. Each queued alert takes 1 second to process
4. Queue grows faster than it drains → sounds play increasingly delayed, then the queue becomes enormous and alerts feel "missing"

For a "play sound on every chat message" use case, the serial visual-alert queue is the wrong model. You want **immediate, concurrent sound playback** — fire-and-forget without waiting for previous alerts to finish.

### Fix

**In `AlertWidget.tsx`** — Add a **sound-only fast path** for nthMessage alerts (or any alert with no visual media/text):

- When an nthMessage alert fires AND it has no image, no video, and an empty message template → play the sound immediately (fire-and-forget) without adding to the queue
- This bypasses the serial queue entirely — sounds overlap naturally
- Alerts that DO have visuals (image/video/text) still go through the normal queue

```text
channel.chat.message arrives
  └─ shouldFire? yes
     └─ has visuals (image/video/text)?
        ├─ YES → addAlert(event) → normal queue → AlertRenderer
        └─ NO (sound-only) → play sound immediately, skip queue
```

**Also fix a secondary issue**: the `messageTemplate` in your config is empty `""`, but even with no text to show, the AlertRenderer still occupies the queue for `duration` seconds doing nothing visible. The fast path eliminates this waste.

### Implementation Detail

Add a `playSoundImmediate` function in AlertWidget that creates an `Audio` element and plays it directly. In the `channel.chat.message` handler, check if the nthMessage config is "sound-only" (no videoUrl, no imageUrl, empty messageTemplate). If so, call `playSoundImmediate` instead of `addAlert`.

### Files Modified
- `src/components/AlertWidget.tsx` — sound-only fast path for nthMessage alerts

