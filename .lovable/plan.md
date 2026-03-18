

## Add "Every Nth Message" Toggle to Alerts

### What Changes

**1. Type definition** (`src/components/alerts/types.ts`)
- Add `repeatNth?: boolean` to `AlertTypeConfig` (default `false`)
- Include it in `defaultAlertTypeConfig` for `nthMessage` type
- Normalize it in `normalizeAlertsConfig`

**2. Alert trigger logic** (`src/components/AlertWidget.tsx`)
- Change the condition from `count === messageNumber` to also check `repeatNth`: if enabled, trigger when `count % messageNumber === 0` (and count > 0)

**3. UI controls** (`src/components/alerts/AlertStyleControls.tsx`)
- Add a Switch/toggle labeled "Repeat every Nth" below the message number input
- Update description text dynamically (e.g., "Fire alert on every 2nd message" vs "Fire alert on the 2nd message")

### Technical Details

Trigger logic change in `AlertWidget.tsx`:
```typescript
const n = nthConfig.messageNumber ?? 1;
const shouldFire = nthConfig.repeatNth
  ? (count % n === 0 && count > 0)
  : (count === n);
```

Three files modified, no database or edge function changes needed.

