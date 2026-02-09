export interface AlertTypeConfig {
  enabled: boolean;
  messageTemplate: string;
  imageUrl: string;
  duration: number; // ms
  soundUrl: string;
  entranceAnimation?: string;
  exitAnimation?: string;
}

export interface AlertEffectsConfig {
  confetti: boolean;
  confettiColors: string[];
  confettiParticleCount: number;
  confettiDuration: number;
  confettiStyle: 'cannon' | 'rain' | 'fireworks';
  screenShake: boolean;
  screenShakeIntensity: number;
  screenShakeDuration: number;
  glowPulse: boolean;
  glowColor: string;
  particleBurst: boolean;
  particleType: 'stars' | 'hearts' | 'sparkles';
  particleCount: number;
}

export interface AlertStyleConfig {
  fontFamily: string;
  usernameFontSize: number;
  messageFontSize: number;
  primaryColor: string;
  secondaryColor: string;
  textShadow: boolean;
  textGlow: boolean;
  textGlowColor: string;
  backgroundColor: string;
  backgroundOpacity: number;
  borderRadius: number;
  width: number;
  height: number;
}

export interface AlertAnimationConfig {
  entrance: 'fade-in' | 'slide-from-top' | 'slide-from-bottom' | 'scale-bounce' | 'flip' | 'zoom-spin';
  exit: 'fade-out' | 'slide-out' | 'scale-down';
  animationDuration: number;
  position: 'top-center' | 'center' | 'bottom-center';
}

export interface AlertsConfig {
  alertTypes: {
    follow: AlertTypeConfig;
    subscription: AlertTypeConfig;
    giftSub: AlertTypeConfig;
    cheer: AlertTypeConfig;
    raid: AlertTypeConfig;
  };
  style: AlertStyleConfig;
  animation: AlertAnimationConfig;
  effects: AlertEffectsConfig;
}

export interface AlertEvent {
  id: string;
  type: 'follow' | 'subscription' | 'giftSub' | 'cheer' | 'raid';
  username: string;
  message?: string;
  amount?: number;
  tier?: string;
  viewers?: number;
  timestamp: number;
}

export const defaultAlertTypeConfig = (type: string): AlertTypeConfig => ({
  enabled: true,
  messageTemplate: type === 'follow' ? '{user} just followed!' 
    : type === 'subscription' ? '{user} subscribed!' 
    : type === 'giftSub' ? '{user} gifted {amount} subs!'
    : type === 'cheer' ? '{user} cheered {amount} bits!'
    : '{user} raided with {viewers} viewers!',
  imageUrl: '',
  duration: 5000,
  soundUrl: '',
});

export const defaultAlertsConfig: AlertsConfig = {
  alertTypes: {
    follow: defaultAlertTypeConfig('follow'),
    subscription: defaultAlertTypeConfig('subscription'),
    giftSub: defaultAlertTypeConfig('giftSub'),
    cheer: defaultAlertTypeConfig('cheer'),
    raid: defaultAlertTypeConfig('raid'),
  },
  style: {
    fontFamily: 'sans',
    usernameFontSize: 32,
    messageFontSize: 24,
    primaryColor: '#ffffff',
    secondaryColor: '#a855f7',
    textShadow: true,
    textGlow: false,
    textGlowColor: '#a855f7',
    backgroundColor: '#000000',
    backgroundOpacity: 80,
    borderRadius: 12,
    width: 500,
    height: 300,
  },
  animation: {
    entrance: 'scale-bounce',
    exit: 'fade-out',
    animationDuration: 500,
    position: 'center',
  },
  effects: {
    confetti: true,
    confettiColors: ['#a855f7', '#ec4899', '#3b82f6', '#22c55e', '#eab308', '#ef4444'],
    confettiParticleCount: 100,
    confettiDuration: 3000,
    confettiStyle: 'cannon',
    screenShake: false,
    screenShakeIntensity: 5,
    screenShakeDuration: 500,
    glowPulse: true,
    glowColor: '#a855f7',
    particleBurst: false,
    particleType: 'sparkles',
    particleCount: 30,
  },
};
