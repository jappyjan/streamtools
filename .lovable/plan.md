
Goal: Fix the alerts preview so test alerts are not stuck forever and test buttons are usable again, while keeping the renderer simple.

What I found
- The widget config currently stores some alert durations as `5000` (milliseconds) instead of seconds.
- The new renderer multiplies `duration * 1000`, so `5000` becomes ~83 minutes, which makes alerts look “permanent”.
- Test buttons are disabled whenever `testAlert` is active, so one stuck alert disables all test buttons.

Implementation plan

1) Add a compatibility normalizer for alert config
- File: `src/components/alerts/types.ts`
- Add helper(s) to sanitize loaded configs:
  - Convert legacy duration values from ms → s when value is clearly ms (e.g. `> 300`).
  - Clamp duration to valid UI range (1–30).
  - Ensure defaults for missing fields (`transition`, `mediaGap`, etc.).
- Export `normalizeAlertsConfig(...)` so all alert entry points use one consistent format.

2) Normalize on load and before save in AlertsConfig
- File: `src/pages/AlertsConfig.tsx`
- Replace manual merge logic with `normalizeAlertsConfig(savedConfig)`.
- Ensure `saveConfig` writes normalized config (prevents re-saving legacy/bad values).
- This fixes preview behavior immediately for existing widgets with old stored durations.

3) Harden runtime timer logic in renderer
- File: `src/components/alerts/AlertRenderer.tsx`
- Compute a safe duration from normalized config (`safeDurationMs`), never allowing huge/invalid values.
- Keep simple phase flow (`enter -> show -> exit -> done`) with guarded timeout math.
- Keep current simple layout: container + media + message (no extra effects).

4) Improve test button behavior
- File: `src/pages/AlertsConfig.tsx`
- Remove global `disabled={!!testAlert}` from test buttons.
- On click, retrigger alert immediately (replace current test alert) so testing never gets blocked.

5) Keep overlay behavior consistent
- File: `src/components/AlertWidget.tsx`
- Normalize incoming config once before using it, so live overlays are also protected from legacy duration values.

Technical details
- Duration normalization rule:
  - If duration is missing/invalid → `5`
  - If duration is very large (legacy ms) → `Math.round(duration / 1000)`
  - Clamp final result to `1..30`
- No database migration required for this fix; compatibility is handled in code and persisted on next save.

Acceptance checks
- Clicking any test button shows alert inside preview container and it auto-hides after expected seconds.
- Buttons remain clickable even while previewing.
- Old widgets with legacy `5000` duration no longer get stuck.
- Overlay runtime also respects normalized durations.
