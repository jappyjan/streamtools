import { useEffect, useState, useRef } from "react";
import "./alert-animations.css";
import type { AlertEvent, AlertsConfig, AlertTypeConfig } from "./types";
import ConfettiEffect from "./ConfettiEffect";
import ParticleEffect from "./ParticleEffect";

interface AlertRendererProps {
  alert: AlertEvent;
  config: AlertsConfig;
  onComplete: () => void;
}

const entranceStyles: Record<string, string> = {
  'fade-in': 'animate-[alertFadeIn_var(--anim-dur)_ease-out_forwards]',
  'slide-from-top': 'animate-[alertSlideTop_var(--anim-dur)_ease-out_forwards]',
  'slide-from-bottom': 'animate-[alertSlideBottom_var(--anim-dur)_ease-out_forwards]',
  'scale-bounce': 'animate-[alertScaleBounce_var(--anim-dur)_cubic-bezier(0.34,1.56,0.64,1)_forwards]',
  'flip': 'animate-[alertFlip_var(--anim-dur)_ease-out_forwards]',
  'zoom-spin': 'animate-[alertZoomSpin_var(--anim-dur)_ease-out_forwards]',
};

const exitStyles: Record<string, string> = {
  'fade-out': 'animate-[alertFadeOut_var(--anim-dur)_ease-in_forwards]',
  'slide-out': 'animate-[alertSlideOut_var(--anim-dur)_ease-in_forwards]',
  'scale-down': 'animate-[alertScaleDown_var(--anim-dur)_ease-in_forwards]',
};

function formatMessage(template: string, alert: AlertEvent): string {
  return template
    .replace('{user}', alert.username)
    .replace('{amount}', String(alert.amount || 0))
    .replace('{tier}', alert.tier || '1')
    .replace('{viewers}', String(alert.viewers || 0))
    .replace('{message}', alert.message || '');
}

export default function AlertRenderer({ alert, config, onComplete }: AlertRendererProps) {
  const [phase, setPhase] = useState<'enter' | 'show' | 'exit'>('enter');
  const [showEffects, setShowEffects] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const alertTypeConfig: AlertTypeConfig = config.alertTypes[alert.type];
  const entrance = alertTypeConfig.entranceAnimation || config.animation.entrance;
  const exit = alertTypeConfig.exitAnimation || config.animation.exit;
  const duration = alertTypeConfig.duration;
  const animDur = config.animation.animationDuration;

  useEffect(() => {
    setShowEffects(true);
    const enterTimer = setTimeout(() => setPhase('show'), animDur);
    const exitTimer = setTimeout(() => setPhase('exit'), duration - animDur);
    const completeTimer = setTimeout(onComplete, duration);
    return () => { clearTimeout(enterTimer); clearTimeout(exitTimer); clearTimeout(completeTimer); };
  }, [animDur, duration, onComplete]);

  // Screen shake
  useEffect(() => {
    if (!config.effects.screenShake) return;
    const el = document.body;
    const intensity = config.effects.screenShakeIntensity;
    const dur = config.effects.screenShakeDuration;
    let frame: number;
    const start = Date.now();
    const shake = () => {
      const elapsed = Date.now() - start;
      if (elapsed > dur) { el.style.transform = ''; return; }
      const decay = 1 - elapsed / dur;
      const x = (Math.random() - 0.5) * intensity * 2 * decay;
      const y = (Math.random() - 0.5) * intensity * 2 * decay;
      el.style.transform = `translate(${x}px, ${y}px)`;
      frame = requestAnimationFrame(shake);
    };
    frame = requestAnimationFrame(shake);
    return () => { cancelAnimationFrame(frame); el.style.transform = ''; };
  }, [config.effects.screenShake, config.effects.screenShakeIntensity, config.effects.screenShakeDuration]);

  // Play sound
  useEffect(() => {
    if (alertTypeConfig.soundUrl) {
      const audio = new Audio(alertTypeConfig.soundUrl);
      audio.play().catch(() => {});
    }
  }, [alertTypeConfig.soundUrl]);

  const { style, effects } = config;
  const message = formatMessage(alertTypeConfig.messageTemplate, alert);

  const fontFamilyMap: Record<string, string> = {
    sans: 'ui-sans-serif, system-ui, sans-serif',
    serif: 'ui-serif, Georgia, serif',
    mono: 'ui-monospace, monospace',
  };

  const positionClass = config.animation.position === 'top-center'
    ? 'items-start pt-16'
    : config.animation.position === 'bottom-center'
    ? 'items-end pb-16'
    : 'items-center';

  const animClass = phase === 'enter'
    ? entranceStyles[entrance] || entranceStyles['fade-in']
    : phase === 'exit'
    ? exitStyles[exit] || exitStyles['fade-out']
    : '';

  const glowStyle = effects.glowPulse
    ? { boxShadow: `0 0 20px ${effects.glowColor}40, 0 0 60px ${effects.glowColor}20`, animation: 'alertGlow 1.5s ease-in-out infinite alternate' }
    : {};

  const rect = containerRef.current?.getBoundingClientRect();

  return (
    <>
      <ConfettiEffect
        active={showEffects && effects.confetti}
        colors={effects.confettiColors}
        particleCount={effects.confettiParticleCount}
        duration={effects.confettiDuration}
        style={effects.confettiStyle}
      />
      <ParticleEffect
        active={showEffects && effects.particleBurst}
        type={effects.particleType}
        count={effects.particleCount}
        centerX={rect ? rect.x + rect.width / 2 : window.innerWidth / 2}
        centerY={rect ? rect.y + rect.height / 2 : window.innerHeight / 2}
      />

      <div className={`fixed inset-0 flex justify-center ${positionClass} pointer-events-none`} style={{ zIndex: 9990 }}>
        <div
          ref={containerRef}
          className={animClass}
          style={{
            ['--anim-dur' as any]: `${animDur}ms`,
            width: style.width,
            maxWidth: '90vw',
            padding: '24px',
            borderRadius: style.borderRadius,
            backgroundColor: `${style.backgroundColor}${Math.round(style.backgroundOpacity * 2.55).toString(16).padStart(2, '0')}`,
            fontFamily: fontFamilyMap[style.fontFamily] || fontFamilyMap.sans,
            textAlign: 'center',
            ...glowStyle,
          } as React.CSSProperties}
        >
          {alertTypeConfig.imageUrl && (
            <img
              src={alertTypeConfig.imageUrl}
              alt="Alert"
              className="mx-auto mb-4"
              style={{ maxHeight: style.height * 0.4, maxWidth: '80%', objectFit: 'contain' }}
            />
          )}

          <div
            style={{
              fontSize: style.usernameFontSize,
              fontWeight: 'bold',
              color: style.secondaryColor,
              textShadow: style.textShadow ? '0 2px 8px rgba(0,0,0,0.8)' : 'none',
              ...(style.textGlow ? { filter: `drop-shadow(0 0 8px ${style.textGlowColor})` } : {}),
              marginBottom: 8,
            }}
          >
            {alert.username}
          </div>

          <div
            style={{
              fontSize: style.messageFontSize,
              color: style.primaryColor,
              textShadow: style.textShadow ? '0 1px 4px rgba(0,0,0,0.6)' : 'none',
            }}
          >
            {message}
          </div>

          {alert.message && alert.type === 'cheer' && (
            <div
              style={{
                fontSize: style.messageFontSize * 0.8,
                color: style.primaryColor,
                opacity: 0.8,
                marginTop: 8,
              }}
            >
              "{alert.message}"
            </div>
          )}
        </div>
      </div>
    </>
  );
}
