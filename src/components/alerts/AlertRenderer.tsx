import { useEffect, useState, useRef } from "react";
import type { AlertEvent, AlertsConfig, AlertTypeConfig } from "./types";

interface AlertRendererProps {
  alert: AlertEvent;
  config: AlertsConfig;
  onComplete?: () => void;
  preview?: boolean;
}

function formatMessage(template: string, alert: AlertEvent): string {
  return template
    .replace('{user}', alert.username || '')
    .replace('{amount}', String(alert.amount ?? 0))
    .replace('{tier}', alert.tier || '1')
    .replace('{viewers}', String(alert.viewers ?? 0))
    .replace('{message}', alert.message || '')
    .replace('{months}', String(alert.months ?? 0))
    .replace('{level}', String(alert.level ?? 0))
    .replace('{total}', String(alert.total ?? 0))
    .replace('{count}', String(alert.count ?? 0));
}

export default function AlertRenderer({ alert, config, onComplete, preview }: AlertRendererProps) {
  const [phase, setPhase] = useState<'enter' | 'show' | 'exit' | 'done'>(preview ? 'show' : 'enter');
  const [mediaVisible, setMediaVisible] = useState(preview ? true : false);
  const [textVisible, setTextVisible] = useState(preview ? true : false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tc = config.alertTypes[alert.type] as AlertTypeConfig | undefined;

  const rawDur = tc?.duration ?? 5;
  const duration = Math.min(Math.max(rawDur, 1), 30) * 1000;
  const transition = tc?.transition || 'fade';
  const hasVideo = !!tc?.videoUrl;
  const hasImage = !hasVideo && !!tc?.imageUrl;
  const playSound = !preview && (!hasVideo || !tc?.useVideoSound);
  const message = tc ? formatMessage(tc.messageTemplate, alert) : '';
  const ms = tc?.messageStyle;

  const mediaDelay = tc?.mediaDelay ?? 0;
  const soundDelay = tc?.soundDelay ?? 0;
  const messageDelay = tc?.messageDelay ?? 0;

  // Phase transitions
  useEffect(() => {
    if (preview || !tc) { if (!tc && onComplete) onComplete(); return; }
    const t1 = setTimeout(() => setPhase('show'), 50);
    const t2 = setTimeout(() => setPhase('exit'), duration - 400);
    const t3 = setTimeout(() => { setPhase('done'); onComplete?.(); }, duration);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [duration, onComplete, tc, preview]);

  // Element delays
  useEffect(() => {
    if (preview || !tc) return;
    const t1 = setTimeout(() => setMediaVisible(true), mediaDelay);
    const t2 = setTimeout(() => setTextVisible(true), messageDelay);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [preview, tc, mediaDelay, messageDelay]);

  // Sound with delay
  useEffect(() => {
    if (playSound && tc?.soundUrl) {
      const t = setTimeout(() => {
        const audio = new Audio(tc.soundUrl);
        audioRef.current = audio;
        audio.play().catch(() => {});
      }, soundDelay);
      return () => {
        clearTimeout(t);
        if (audioRef.current) { audioRef.current.pause(); audioRef.current.currentTime = 0; }
      };
    }
  }, [playSound, tc?.soundUrl, soundDelay]);

  if (!tc || phase === 'done') return null;

  const opacity = phase === 'enter' || phase === 'exit' ? 0 : 1;
  const ty = transition === 'slide-up'
    ? (phase === 'enter' ? 30 : phase === 'exit' ? -30 : 0)
    : transition === 'slide-down'
    ? (phase === 'enter' ? -30 : phase === 'exit' ? 30 : 0)
    : 0;

  const mediaW = tc.mediaWidth || 300;
  const mediaH = tc.mediaHeight || 300;
  const textZIndex = ms?.position === 'above' ? 2 : 0;

  const textEl = (
    <p
      style={{
        position: 'absolute',
        left: `calc(50% + ${ms?.x ?? 0}px)`,
        top: `calc(50% + ${ms?.y ?? 0}px)`,
        transform: 'translate(-50%, -50%)',
        zIndex: textZIndex,
        fontSize: `${ms?.fontSize ?? 24}px`,
        fontFamily: ms?.fontFamily === 'inherit' ? undefined : ms?.fontFamily,
        color: ms?.color ?? '#ffffff',
        backgroundColor: ms?.backgroundColor ?? 'transparent',
        borderRadius: `${ms?.borderRadius ?? 0}px`,
        padding: `${ms?.padding ?? 8}px`,
        textShadow: ms?.shadow ?? '0 2px 6px rgba(0,0,0,0.8)',
        textAlign: 'center' as const,
        fontWeight: 'bold',
        whiteSpace: 'nowrap' as const,
        pointerEvents: 'none' as const,
        opacity: textVisible ? 1 : 0,
        transition: 'opacity 0.4s ease',
      }}
    >
      {message}
    </p>
  );

  const mediaStyle = {
    opacity: mediaVisible ? 1 : 0,
    transition: 'opacity 0.4s ease',
  };

  return (
    <div
      className="absolute inset-0"
      style={{
        opacity,
        transform: `translateY(${ty}px)`,
        transition: transition === 'none' ? 'none' : 'opacity 0.4s ease, transform 0.4s ease',
      }}
    >
      <div className="relative w-full h-full flex items-center justify-center">
        {hasVideo && (
          <video
            src={tc.videoUrl}
            autoPlay
            muted={!tc.useVideoSound}
            playsInline
            style={{ width: mediaW, height: mediaH, objectFit: 'contain', zIndex: 1, position: 'relative', ...mediaStyle }}
          />
        )}
        {hasImage && (
          <img
            src={tc.imageUrl}
            alt=""
            style={{ width: mediaW, height: mediaH, objectFit: 'contain', zIndex: 1, position: 'relative', ...mediaStyle }}
          />
        )}
        {textEl}
      </div>
    </div>
  );
}
