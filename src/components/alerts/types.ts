export const ALERT_TYPES = [
  'follow',
  'subscription',
  'resub',
  'giftSub',
  'cheer',
  'raid',
  'hypeTrainBegin',
  'hypeTrainEnd',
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
};

export type Transition = 'none' | 'fade' | 'slide-up' | 'slide-down';

export interface AlertTypeConfig {
  enabled: boolean;
  messageTemplate: string;
  videoUrl: string;
  imageUrl: string;
  useVideoSound: boolean;
  soundUrl: string;
  duration: number; // seconds
  transition: Transition;
  mediaGap: number; // px between media and text, default 8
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
  }
}

export function defaultAlertTypeConfig(type: AlertType): AlertTypeConfig {
  return {
    enabled: true,
    messageTemplate: defaultTemplate(type),
    videoUrl: '',
    imageUrl: '',
    useVideoSound: true,
    soundUrl: '',
    duration: 5,
    transition: 'fade',
    mediaGap: 8,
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

export function normalizeAlertsConfig(saved: Partial<AlertsConfig> | null | undefined): AlertsConfig {
  const defaults = defaultAlertsConfig();
  if (!saved?.alertTypes) return defaults;
  const merged = { ...defaults.alertTypes };
  for (const type of ALERT_TYPES) {
    const s = saved.alertTypes[type];
    if (s) {
      merged[type] = {
        ...defaults.alertTypes[type],
        ...s,
        duration: safeDuration(s.duration),
        mediaGap: typeof s.mediaGap === 'number' ? s.mediaGap : 8,
        transition: s.transition || 'fade',
      };
    }
  }
  return { alertTypes: merged };
}
