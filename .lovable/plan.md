

# Stream Alerts Widget

## Overview

A new "Alerts" widget type that displays animated notifications when Twitch events occur (follows, subscriptions, cheers/bits, raids, gift subs). Each alert type has fully configurable visuals, animations, sounds, and effects like confetti, particles, and screen shake.

## How It Works

### Receiving Twitch Events

Twitch provides **EventSub via WebSocket** -- the overlay connects directly to `wss://eventsub.wss.twitch.tv/ws` from the browser. When connected, Twitch sends a welcome message with a session ID. The overlay then subscribes to event types (follow, subscribe, cheer, raid) through the Twitch API.

Since the overlay is a public URL (no logged-in user), we need a **backend function** to:
1. Look up the widget's `user_id`
2. Decrypt their stored Twitch credentials
3. Return a fresh access token + client ID to the overlay
4. Create EventSub subscriptions on behalf of the user

### New Edge Function: `twitch-eventsub`

This function will:
- Accept a widget ID and WebSocket session ID
- Look up the widget owner's Twitch connection (reusing the existing encryption/decryption pattern from `twitch-data`)
- Auto-refresh the token if expiring
- Create EventSub subscriptions for the configured alert types using the Twitch Helix API
- Return the broadcaster info needed for the overlay

### Alert Types Supported

| Alert Type | Twitch EventSub | Data Shown |
|---|---|---|
| New Follower | `channel.follow` | Username |
| Subscription | `channel.subscribe` | Username, tier (1/2/3) |
| Gift Subs | `channel.subscription.gift` | Gifter, amount, tier |
| Bits/Cheer | `channel.cheer` | Username, bits amount, message |
| Raid | `channel.raid` | Raider name, viewer count |

## Configurable Options

### Per Alert Type
- Enable/disable each alert type individually
- Custom message template (e.g., "{user} just followed!")
- Custom alert image (upload via existing scene-images bucket)
- Alert duration (how long it stays on screen)
- Custom sound URL (optional)

### Visual Style (Global)
- Font family (sans/serif/mono/custom)
- Font size for username and message
- Text colors (primary, secondary)
- Text shadow and glow effects
- Background color, opacity, border radius
- Alert box width/height

### Animations (Global with per-type overrides)
- **Entrance**: fade-in, slide-from-top, slide-from-bottom, scale-bounce, flip, zoom-spin
- **Exit**: fade-out, slide-out, scale-down
- **Animation duration** (100ms - 2000ms)
- **Alert position** on screen (top-center, center, bottom-center, or custom)

### Effects
- **Confetti**: Toggle on/off, customize colors, particle count, duration, style (cannon, rain, fireworks)
- **Screen shake**: Toggle, intensity, duration
- **Glow/pulse**: Pulsing border glow effect around the alert box
- **Particle burst**: Stars/hearts/sparkles radiating from alert

## New Files

### Components
- `src/components/AlertWidget.tsx` -- Main alert overlay widget; manages the EventSub WebSocket connection, alert queue, and renders alerts one at a time
- `src/components/alerts/AlertRenderer.tsx` -- Renders a single alert with entrance/exit animations based on config
- `src/components/alerts/ConfettiEffect.tsx` -- Canvas-based confetti particle system (no external dependencies)
- `src/components/alerts/ParticleEffect.tsx` -- Canvas-based particle burst effect (stars, hearts, sparkles)
- `src/components/alerts/AlertStyleControls.tsx` -- Configuration UI with collapsible panels for each setting group

### Pages
- `src/pages/AlertsConfig.tsx` -- Configuration page (following pattern of ChatConfig/SceneConfig) with live preview, test alert button, and all style controls

### Edge Function
- `supabase/functions/twitch-eventsub/index.ts` -- Creates EventSub subscriptions and returns auth credentials for WebSocket connection

## Modified Files

- `src/App.tsx` -- Add `/alerts/:id` route
- `src/pages/Dashboard.tsx` -- Add "Alerts" to the New Widget dropdown with a `Bell` icon, handle navigation to `/alerts/:id`
- `src/pages/WidgetOverlay.tsx` -- Import and render `AlertWidget` for type `'alerts'`, set fullscreen mode

## Technical Details

### EventSub WebSocket Flow (in AlertWidget)

```text
1. Overlay loads -> fetches widget config from DB
2. Overlay connects to wss://eventsub.wss.twitch.tv/ws
3. Receives welcome message with session_id
4. Calls twitch-eventsub edge function with widget_id + session_id
5. Edge function creates EventSub subscriptions via Twitch API
6. Twitch sends events through the WebSocket
7. Overlay parses events and queues alerts
8. Alerts display one at a time with configured animations
```

### Confetti Implementation

Pure canvas-based particle system -- no external libraries. Creates particles with randomized:
- Position, velocity, rotation
- Colors (configurable palette or random rainbow)
- Gravity and air resistance for realistic falling
- Multiple styles: classic rectangles, circles, stars

### Alert Queue

Alerts are queued and displayed one at a time. Each alert shows for its configured duration, then exits with the exit animation before the next one appears. If alerts stack up, they play sequentially.

### Test Alert Button

The config page includes a "Test Alert" button for each type that simulates a fake event so users can preview their styling without needing a live Twitch event.

### Twitch OAuth Scopes

EventSub for these events requires specific scopes. The existing OAuth flow may need the user to re-authenticate with additional scopes if they weren't originally granted. The `channel.follow` subscription requires `moderator:read:followers`. Subscriptions need `channel:read:subscriptions`. Bits need `bits:read`. The config page will show which scopes are needed and prompt reconnection if necessary.

