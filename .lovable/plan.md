

## Fix: Nth Message Sound Alerts — Additional Causes

### Investigation Results

The sound-only fast path is correctly implemented and the DB config looks correct (`messageTemplate: ""`, `soundUrl` set, `repeatNth: true`, `messageNumber: 1`). However, there are several additional issues that could cause sounds to not play:

### Bug 1: Silent audio failures

`playSoundImmediate` swallows all errors with `.catch(() => {})`. If the browser blocks autoplay (no user gesture), or the sound URL fails to load, or the browser hits concurrent audio limits — you'd never know. The sound silently doesn't play.

**Fix**: Add error logging and an `onerror` handler on the Audio element.

### Bug 2: Audio garbage collection

`playSoundImmediate` creates `new Audio()` but doesn't hold a reference. The GC can collect the audio object before it finishes playing. Under rapid-fire messages, this becomes more likely.

**Fix**: Keep a `Set<HTMLAudioElement>` ref of active audio objects. Add each to the set, remove on `ended` event. This prevents GC and also lets us limit concurrent sounds.

### Bug 3: Browser concurrent audio limit

Browsers typically limit concurrent media elements (~6-16 depending on browser). If messages arrive very fast, you can exhaust this limit and new sounds silently fail.

**Fix**: Cap concurrent sound-only audio instances (e.g. max 5). If the limit is hit, skip or stop the oldest.

### Bug 4: No diagnostic logging

There's zero logging when an nth message alert fires or when a sound plays. Impossible to debug in production.

**Fix**: Add `console.log` when:
- A chat message increments a user's count
- `shouldFire` evaluates to true
- Sound is played via fast path
- Sound play fails (with reason)

### Bug 5: `processingRef` is a no-op

Lines 17, 24-29: `processingRef.current` is set to `true` and immediately back to `false` in the same synchronous block. It never actually prevents anything. It's dead code but harmless.

**Fix**: Remove it for clarity.

### Implementation

**File: `src/components/AlertWidget.tsx`**

1. Replace `playSoundImmediate` with a robust version that:
   - Maintains a `Set<HTMLAudioElement>` ref of active sounds
   - Caps concurrent audio at 5
   - Logs play/error/end events
   - Cleans up on `ended` event

2. Add diagnostic logging to the `channel.chat.message` handler

3. Remove dead `processingRef` code

### Files Modified
- `src/components/AlertWidget.tsx`

