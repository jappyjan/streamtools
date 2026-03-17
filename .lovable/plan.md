

## Preview Behavior & Active Alert Type Changes

### What changes

**1. Track the currently-expanded alert type in `AlertStyleControls`**

- `AlertStyleControls` needs to report which alert type section is currently open so the parent knows which type to preview.
- Add an `onActiveTypeChange: (type: AlertType | null) => void` callback prop.
- When a `Collapsible` opens, call `onActiveTypeChange(type)`. Only one section open at a time (accordion behavior) -- either enforce single-open or just track last-opened.

**2. Rework preview in `AlertsConfig.tsx`**

- Add `activeAlertType` state tracking which alert type is being edited.
- **Static preview mode** (default): When no test is running, render `AlertRenderer` permanently with a fake alert for the `activeAlertType`, but skip the timer/phases -- just show it in the `show` phase indefinitely. This lets users see style changes live.
- **Test mode**: When test button clicked, run the alert with full animation/timer. Show a small indicator (pulsing dot or badge) next to the "Preview" title text.
- Replace the grid of 8 test buttons with a single "Test Alert" button that fires a test for the current `activeAlertType`.

**3. Add a `preview` mode to `AlertRenderer`**

- Add an optional `preview?: boolean` prop. When `true`, skip all timers, stay permanently in `show` phase, don't play sound, don't call `onComplete`.
- This keeps the renderer simple -- same component, just a flag to disable the lifecycle.

### Files to edit
- `src/components/alerts/AlertRenderer.tsx` -- add `preview` prop
- `src/components/alerts/AlertStyleControls.tsx` -- add `onActiveTypeChange` callback, enforce single-open
- `src/pages/AlertsConfig.tsx` -- track active type, static preview, single test button, test indicator badge

