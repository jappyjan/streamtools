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

const transitionEnter: Record<string, React.CSSProperties> = {
  none: { opacity: 1 },
  fade: { opacity: 0, transition: 'opacity 0.4s ease-out' },
  'slide-up': { opacity: 0, transform: 'translateY(40px)', transition: 'opacity 0.4s ease-out, transform 0.4s ease-out' },
  'slide-down': { opacity: 0, transform: 'translateY(-40px)', transition: 'opacity 0.4s ease-out, transform 0.4s ease-out' },
};

const transitionActive: React.CSSProperties = {
  opacity: 1,
  transform: 'translateY(0)',
};

const transitionExit: Record<string, React.CSSProperties> = {
  none: { opacity: 0 },
  fade: { opacity: 0, transition: 'opacity 0.4s ease-in' },
  'slide-up': { opacity: 0, transform: 'translateY(-40px)', transition: 'opacity 0.4s ease-in, transform 0.4s ease-in' },
  'slide-down': { opacity: 0, transform: 'translateY(40px)', transition: 'opacity 0.4s ease-in, transform 0.4s ease-in' },
};

export default function AlertRenderer({ alert, config, onComplete }: AlertRendererProps) {
  const [phase, setPhase] = useState<'enter' | 'show' | 'exit' | 'done'>('enter');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tc = config.alertTypes[alert.type] as AlertTypeConfig | undefined;

  if (!tc) {
    onComplete();
    return null;
  }

  const duration = tc.duration * 1000;
  const transition = tc.transition || 'fade';
  const hasVideo = !!tc.videoUrl;
  const hasImage = !hasVideo && !!tc.imageUrl;
  const playSound = !hasVideo || !tc.useVideoSound;
  const message = formatMessage(tc.messageTemplate, alert);

  useEffect(() => {
    // Enter → show after a frame
    const enterTimer = requestAnimationFrame(() => setPhase('show'));
    const exitTimer = setTimeout(() => setPhase('exit'), duration - 400);
    const doneTimer = setTimeout(() => {
      setPhase('done');
      onComplete();
    }, duration);
    return () => {
      cancelAnimationFrame(enterTimer);
      clearTimeout(exitTimer);
      clearTimeout(doneTimer);
    };
  }, [duration, onComplete]);

  // Play sound
  useEffect(() => {
    if (playSound && tc.soundUrl) {
      const audio = new Audio(tc.soundUrl);
      audioRef.current = audio;
      audio.play().catch(() => {});
      return () => { audio.pause(); audio.currentTime = 0; };
    }
  }, [playSound, tc.soundUrl]);

  if (phase === 'done') return null;

  const style: React.CSSProperties =
    phase === 'enter' ? transitionEnter[transition]
    : phase === 'exit' ? { ...transitionActive, ...transitionExit[transition] }
    : { ...transitionEnter[transition], ...transitionActive };

  return (
    <div className="fixed inset-0 flex items-center justify-center pointer-events-none" style={{ zIndex: 9990 }}>
      <div
        className="flex flex-col items-center max-w-[90vw]"
        style={style}
      >
        {hasVideo && (
          <video
            src={tc.videoUrl}
            autoPlay
            muted={!tc.useVideoSound}
            playsInline
            className="max-h-[60vh] max-w-full rounded-lg"
          />
        )}
        {hasImage && (
          <img
            src={tc.imageUrl}
            alt="Alert"
            className="max-h-[60vh] max-w-full rounded-lg object-contain"
          />
        )}
        <div
          className="mt-3 px-6 py-3 rounded-lg text-center"
          style={{
            backgroundColor: 'rgba(0,0,0,0.7)',
            color: '#fff',
            fontSize: '24px',
            fontWeight: 'bold',
            textShadow: '0 2px 8px rgba(0,0,0,0.8)',
          }}
        >
          {message}
        </div>
      </div>
    </div>
  );
}
