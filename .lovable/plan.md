

## Alerts Widget Full Refactor

### What changes

**Delete** all existing alert component files:
- `src/components/alerts/types.ts`
- `src/components/alerts/AlertRenderer.tsx`
- `src/components/alerts/AlertStyleControls.tsx`
- `src/components/alerts/ConfettiEffect.tsx`
- `src/components/alerts/ParticleEffect.tsx`
- `src/components/alerts/alert-animations.css`

**Rewrite** from scratch:
- `src/components/alerts/types.ts`
- `src/components/alerts/AlertRenderer.tsx`
- `src/components/alerts/AlertStyleControls.tsx`
- `src/components/AlertWidget.tsx`
- `src/pages/AlertsConfig.tsx`

**Create** new storage bucket for alert media:
- `alert-media` bucket (public, like `scene-images`)

**Update** the EventSub function to subscribe to more event types.

---

### Alert types (from Twitch EventSub docs)

| Alert Type | EventSub Type | Key Data |
|---|---|---|
| Follow | `channel.follow` v2 | username |
| Subscribe | `channel.subscribe` v1 | username, tier |
| Resub | `channel.subscription.message` v1 | username, tier, months, message |
| Gift Sub | `channel.subscription.gift` v1 | username, total, tier |
| Cheer (Bits) | `channel.cheer` v1 | username, bits, message |
| Raid | `channel.raid` v1 | username, viewers |
| Hype Train Begin | `channel.hype_train.begin` v1 | level, total |
| Hype Train End | `channel.hype_train.end` v1 | level, total |

Additional scopes needed: `channel:read:hype_train` for hype train events (add to OAuth scopes).

---

### New data model (simplified)

Per alert type config:
```typescript
interface AlertTypeConfig {
  enabled: boolean;
  messageTemplate: string;
  // Media (mutually exclusive: video OR image, not both)
  videoUrl: string;      // uploaded video URL
  imageUrl: string;      // uploaded image/gif URL
  useVideoSound: boolean; // default true when video set
  soundUrl: string;       // uploaded sound URL (disabled when useVideoSound is on)
  duration: number;       // seconds, default = media length or 5s
  transition: 'none' | 'fade' | 'slide-up' | 'slide-down';
}
```

Global config is gone -- no more style cards, effects cards, confetti, particles, screen shake, glow. Each alert type just has its media + duration + transition.

---

### Config page (`AlertsConfig.tsx`)

Left panel: collapsible sections per alert type, each containing:
- Enable/disable toggle
- Message template input with variable hints
- **Video upload** (file input accepting video/mp4,video/webm)
- **Image/GIF upload** (file input accepting image/*) -- disabled when video is set
- "Use video sound" checkbox (shown only when video is set, default on)
- **Sound upload** (file input accepting audio/*) -- disabled when useVideoSound is on
- Duration slider (1-30s, default 5s)
- Transition select (none/fade/slide-up/slide-down)

Right panel: preview area with test buttons per alert type.

File uploads use the `alert-media` storage bucket following the same pattern as scene-images (`userId/uuid.ext`).

---

### Renderer (`AlertRenderer.tsx`)

Simplified renderer:
- Shows video OR image (full container)
- Plays sound (if not using video sound)
- Shows message overlay text at bottom
- CSS transitions for enter/exit (simple opacity/transform, no complex keyframes)
- Calls `onComplete` after duration

---

### Overlay widget (`AlertWidget.tsx`)

Keep the same WebSocket-based EventSub approach. Update the event mapping to handle the new alert types (resub, hype train). Queue logic stays the same.

---

### EventSub function update

Add new subscription types to `twitch-eventsub/index.ts`:
- `channel.subscription.message` v1 (resub with message)
- `channel.hype_train.begin` v1
- `channel.hype_train.end` v1

Add `channel:read:hype_train` to OAuth scopes in `TwitchConnectionCard.tsx`.

---

### Database migration

Create `alert-media` storage bucket with public access and RLS policies for authenticated uploads.

---

### Files changed summary

| File | Action |
|---|---|
| `src/components/alerts/types.ts` | Rewrite |
| `src/components/alerts/AlertRenderer.tsx` | Rewrite |
| `src/components/alerts/AlertStyleControls.tsx` | Rewrite |
| `src/components/alerts/ConfettiEffect.tsx` | Delete |
| `src/components/alerts/ParticleEffect.tsx` | Delete |
| `src/components/alerts/alert-animations.css` | Delete |
| `src/components/AlertWidget.tsx` | Rewrite |
| `src/pages/AlertsConfig.tsx` | Rewrite |
| `supabase/functions/twitch-eventsub/index.ts` | Update (add event types) |
| `src/components/TwitchConnectionCard.tsx` | Add hype train scope |
| Migration | Create `alert-media` bucket + RLS |

