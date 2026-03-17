

## Message Text Style + Media Size Configuration

### Changes to `src/components/alerts/types.ts`

Add `MessageStyle` interface and `mediaSize` to `AlertTypeConfig`, remove `mediaGap`:

```typescript
export interface MessageStyle {
  fontSize: number;        // px, default 24
  fontFamily: string;      // default 'inherit'
  color: string;           // default '#ffffff'
  backgroundColor: string; // default 'transparent'
  borderRadius: number;    // px, default 0
  padding: number;         // px, default 8
  shadow: string;          // CSS text-shadow
  position: 'above' | 'below'; // z-layer relative to media
  x: number;               // px offset from center, default 0
  y: number;               // px offset from center, default 0
}
```

- Add `messageStyle: MessageStyle` to `AlertTypeConfig`
- Add `mediaWidth: number` (px, default 300) and `mediaHeight: number` (px, default 300) to `AlertTypeConfig`
- Remove `mediaGap`
- Add `defaultMessageStyle()` helper
- Update `normalizeAlertsConfig` to migrate legacy `mediaGap` and fill defaults

### Changes to `src/components/alerts/AlertRenderer.tsx`

- Container uses `position: relative` with centered content
- Media (video/image) rendered with explicit `width`/`height` from config
- Text rendered with `position: absolute`, placed using `left: 50% + x`, `top: 50% + y` with `transform: translate(-50%, -50%)` so x/y are offsets from center in px
- `position: 'above'/'below'` controls `z-index` (above=2, below=0, media=1)
- All message style props applied as inline styles

### Changes to `src/components/alerts/AlertStyleControls.tsx`

Replace "Media / Text Gap" slider with two new sub-sections:

**Media Size** (inside each alert type collapsible):
- Width slider 50–800px
- Height slider 50–800px

**Message Style** (inside each alert type collapsible):
- Font size slider 8–72px
- Font family select (System, Arial, Georgia, Courier, Impact)
- Text color — color input
- Background color — color input
- Border radius slider 0–24px
- Padding slider 0–32px
- Text shadow — text input
- Layer select: Above Media / Below Media
- X offset slider -400 to 400 px
- Y offset slider -400 to 400 px

### Files
- `src/components/alerts/types.ts`
- `src/components/alerts/AlertRenderer.tsx`
- `src/components/alerts/AlertStyleControls.tsx`

