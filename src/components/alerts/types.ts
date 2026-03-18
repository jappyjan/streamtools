export const ALERT_TYPES = [
  'follow',
  'subscription',
  'resub',
  'giftSub',
  'cheer',
  'raid',
  'hypeTrainBegin',
  'hypeTrainEnd',
  'nthMessage',
] as const;

export type AlertType = (typeof ALERT_TYPES)[number];

export const ALERT_TYPE_LABELS: Record<AlertType, string> = {
  follow: 'New Follower',
  subscription: 'Subscription',
  resub: 'Resub',
  giftSub: 'Gift Subs',
  cheer: 'Bits / Cheer',
  raid: 'Raid',
  hypeTrainBegin: 'Hype Train Start',
  hypeTrainEnd: 'Hype Train End',
  nthMessage: 'Nth Message',
};

export const ALERT_TYPE_VARIABLES: Record<AlertType, string> = {
  follow: '{user}',
  subscription: '{user}, {tier}',
  resub: '{user}, {tier}, {months}, {message}',
  giftSub: '{user}, {amount}, {tier}',
  cheer: '{user}, {amount}, {message}',
  raid: '{user}, {viewers}',
  hypeTrainBegin: '{level}, {total}',
  hypeTrainEnd: '{level}, {total}',
  nthMessage: '{user}, {count}',
};

export type Transition = 'none' | 'fade' | 'slide-up' | 'slide-down';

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

export function defaultMessageStyle(): MessageStyle {
  return {
    fontSize: 24,
    fontFamily: 'inherit',
    color: '#ffffff',
    backgroundColor: 'transparent',
    borderRadius: 0,
    padding: 8,
    shadow: '0 2px 6px rgba(0,0,0,0.8)',
    position: 'below',
    x: 0,
    y: 0,
  };
}

export interface AlertTypeConfig {
  enabled: boolean;
  messageTemplate: string;
  videoUrl: string;
  videoName?: string;
  imageUrl: string;
  imageName?: string;
  useVideoSound: boolean;
  soundUrl: string;
  soundName?: string;
  duration: number; // seconds
  transition: Transition;
  mediaWidth: number;  // px, default 300
  mediaHeight: number; // px, default 300
  messageStyle: MessageStyle;
  mediaDelay: number;   // ms, default 0
  soundDelay: number;   // ms, default 0
  messageDelay: number; // ms, default 0
  messageNumber?: number; // for nthMessage: fire on Nth message (default 1)
  repeatNth?: boolean;    // for nthMessage: fire on every Nth message (default false)
}

export interface AlertsConfig {
  alertTypes: Record<AlertType, AlertTypeConfig>;
}

export interface AlertEvent {
  id: string;
  type: AlertType;
  username: string;
  message?: string;
  amount?: number;
  tier?: string;
  viewers?: number;
  months?: number;
  level?: number;
  total?: number;
  count?: number; // for nthMessage: the user's message count
  timestamp: number;
}

function defaultTemplate(type: AlertType): string {
  switch (type) {
    case 'follow': return '{user} just followed!';
    case 'subscription': return '{user} subscribed!';
    case 'resub': return '{user} resubscribed for {months} months!';
    case 'giftSub': return '{user} gifted {amount} subs!';
    case 'cheer': return '{user} cheered {amount} bits!';
    case 'raid': return '{user} raided with {viewers} viewers!';
    case 'hypeTrainBegin': return 'Hype Train started! Level {level}';
    case 'hypeTrainEnd': return 'Hype Train ended at level {level}!';
    case 'nthMessage': return 'Welcome {user}! (message #{count})';
  }
}

export function defaultAlertTypeConfig(type: AlertType): AlertTypeConfig {
  return {
    enabled: type !== 'nthMessage', // disabled by default for nthMessage
    messageTemplate: defaultTemplate(type),
    videoUrl: '',
    imageUrl: '',
    useVideoSound: true,
    soundUrl: '',
    duration: 5,
    transition: 'fade',
    mediaWidth: 300,
    mediaHeight: 300,
    messageStyle: defaultMessageStyle(),
    mediaDelay: 0,
    soundDelay: 0,
    messageDelay: 0,
    ...(type === 'nthMessage' ? { messageNumber: 1, repeatNth: false } : {}),
  };
}

export function defaultAlertsConfig(): AlertsConfig {
  const alertTypes = {} as Record<AlertType, AlertTypeConfig>;
  for (const type of ALERT_TYPES) {
    alertTypes[type] = defaultAlertTypeConfig(type);
  }
  return { alertTypes };
}

function safeDuration(d: unknown): number {
  const n = Number(d);
  if (!n || n <= 0) return 5;
  if (n > 300) return Math.round(n / 1000); // legacy ms → s
  return Math.min(Math.max(n, 1), 30);
}

function normalizeMessageStyle(saved: Partial<MessageStyle> | null | undefined, legacyGap?: number): MessageStyle {
  const def = defaultMessageStyle();
  if (!saved) {
    if (typeof legacyGap === 'number') return { ...def, y: legacyGap };
    return def;
  }
  return {
    fontSize: typeof saved.fontSize === 'number' ? saved.fontSize : def.fontSize,
    fontFamily: saved.fontFamily || def.fontFamily,
    color: saved.color || def.color,
    backgroundColor: saved.backgroundColor || def.backgroundColor,
    borderRadius: typeof saved.borderRadius === 'number' ? saved.borderRadius : def.borderRadius,
    padding: typeof saved.padding === 'number' ? saved.padding : def.padding,
    shadow: typeof saved.shadow === 'string' ? saved.shadow : def.shadow,
    position: saved.position === 'above' || saved.position === 'below' ? saved.position : def.position,
    x: typeof saved.x === 'number' ? saved.x : def.x,
    y: typeof saved.y === 'number' ? saved.y : def.y,
  };
}

export function normalizeAlertsConfig(saved: Partial<AlertsConfig> | null | undefined): AlertsConfig {
  const defaults = defaultAlertsConfig();
  if (!saved?.alertTypes) return defaults;
  const merged = { ...defaults.alertTypes };
  for (const type of ALERT_TYPES) {
    const s = saved.alertTypes[type] as any;
    if (s) {
      merged[type] = {
        ...defaults.alertTypes[type],
        ...s,
        duration: safeDuration(s.duration),
        mediaWidth: typeof s.mediaWidth === 'number' ? s.mediaWidth : 300,
        mediaHeight: typeof s.mediaHeight === 'number' ? s.mediaHeight : 300,
        transition: s.transition || 'fade',
        messageStyle: normalizeMessageStyle(s.messageStyle, s.mediaGap),
        mediaDelay: typeof s.mediaDelay === 'number' ? s.mediaDelay : 0,
        soundDelay: typeof s.soundDelay === 'number' ? s.soundDelay : 0,
        messageDelay: typeof s.messageDelay === 'number' ? s.messageDelay : 0,
      };
    }
  }
  return { alertTypes: merged };
}
