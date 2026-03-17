import { useEffect, useState, useRef } from "react";
import type { AlertEvent, AlertsConfig, AlertTypeConfig } from "./types";

interface AlertRendererProps {
  alert: AlertEvent;
  config: AlertsConfig;
  onComplete: () => void;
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
    .replace('{total}', String(alert.total ?? 0));
}

export default function AlertRenderer({ alert, config, onComplete }: AlertRendererProps) {
  const [phase, setPhase] = useState<'enter' | 'show' | 'exit' | 'done'>('enter');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tc = config.alertTypes[alert.type] as AlertTypeConfig | undefined;

  const rawDur = tc?.duration ?? 5;
  const duration = Math.min(Math.max(rawDur, 1), 30) * 1000;
  const transition = tc?.transition || 'fade';
  const hasVideo = !!tc?.videoUrl;
  const hasImage = !hasVideo && !!tc?.imageUrl;
  const playSound = !hasVideo || !tc?.useVideoSound;
  const message = tc ? formatMessage(tc.messageTemplate, alert) : '';

  useEffect(() => {
    if (!tc) { onComplete(); return; }
    const t1 = setTimeout(() => setPhase('show'), 50);
    const t2 = setTimeout(() => setPhase('exit'), duration - 400);
    const t3 = setTimeout(() => { setPhase('done'); onComplete(); }, duration);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [duration, onComplete, tc]);

  useEffect(() => {
    if (playSound && tc?.soundUrl) {
      const audio = new Audio(tc.soundUrl);
      audioRef.current = audio;
      audio.play().catch(() => {});
      return () => { audio.pause(); audio.currentTime = 0; };
    }
  }, [playSound, tc?.soundUrl]);

  if (!tc || phase === 'done') return null;

  const opacity = phase === 'enter' || phase === 'exit' ? 0 : 1;
  const ty = transition === 'slide-up'
    ? (phase === 'enter' ? 30 : phase === 'exit' ? -30 : 0)
    : transition === 'slide-down'
    ? (phase === 'enter' ? -30 : phase === 'exit' ? 30 : 0)
    : 0;

  const gap = tc.mediaGap ?? 8;

  return (
    <div
      className="absolute inset-0 flex items-center justify-center p-4"
      style={{
        opacity,
        transform: `translateY(${ty}px)`,
        transition: transition === 'none' ? 'none' : 'opacity 0.4s ease, transform 0.4s ease',
      }}
    >
      <div className="flex flex-col items-center" style={{ gap: `${gap}px` }}>
      {hasVideo && (
        <video
          src={tc.videoUrl}
          autoPlay
          muted={!tc.useVideoSound}
          playsInline
          className="max-w-full max-h-[70%] object-contain"
        />
      )}
      {hasImage && (
        <img
          src={tc.imageUrl}
          alt=""
          className="max-w-full max-h-[70%] object-contain"
        />
      )}
      <p
        className="px-4 py-2 text-center text-white font-bold text-lg"
        style={{ textShadow: '0 2px 6px rgba(0,0,0,0.8)' }}
      >
        {message}
      </p>
      </div>
    </div>
  );
}
