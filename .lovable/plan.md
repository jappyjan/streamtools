

## Add Delay Options for Media, Sound, and Message

### Concept
Add per-element entrance delays so users can stagger when each element (video/image, sound, message text) appears during an alert. Each delay is in milliseconds, controlling when that element begins its fade-in transition after the alert starts.

### Changes to `src/components/alerts/types.ts`
- Add three new fields to `AlertTypeConfig`:
  - `mediaDelay: number` (ms, default 0)
  - `soundDelay: number` (ms, default 0) 
  - `messageDelay: number` (ms, default 0)
- Update `defaultAlertTypeConfig` and `normalizeAlertsConfig` to include defaults (0)

### Changes to `src/components/alerts/AlertRenderer.tsx`
- Track per-element visibility state: `mediaVisible`, `textVisible`
- On mount (non-preview), start `setTimeout` for each delay to flip visibility
- In preview mode, all elements visible immediately
- Media and text each get their own opacity transition (0→1) based on their visible state
- Sound playback delayed by `soundDelay` ms using setTimeout

### Changes to `src/components/alerts/AlertStyleControls.tsx`
- Add three sliders in each alert type section (after Duration, before Transition):
  - "Media Delay: Xs" — slider 0–5000ms, step 100
  - "Sound Delay: Xs" — slider 0–5000ms, step 100
  - "Message Delay: Xs" — slider 0–5000ms, step 100
- Display values as seconds (e.g. "1.5s")

### Files
- `src/components/alerts/types.ts`
- `src/components/alerts/AlertRenderer.tsx`
- `src/components/alerts/AlertStyleControls.tsx`

