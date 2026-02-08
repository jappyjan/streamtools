import { CSSProperties } from 'react';

export type TextAnimation = 'none' | 'fade-pulse' | 'glow' | 'typewriter' | 'bounce';

export interface TextElementConfig {
  id: string;
  text: string;
  x: number;
  y: number;
  fontSize: number;
  fontColor: string;
  fontFamily: string;
  fontWeight: string;
  zIndex: number;
  animation: TextAnimation;
  textShadow?: string;
  opacity: number;
}

interface TextElementProps {
  config: TextElementConfig;
  isPreview?: boolean;
}

export function TextElement({ config, isPreview }: TextElementProps) {
  const getAnimationClass = () => {
    switch (config.animation) {
      case 'fade-pulse':
        return 'animate-pulse';
      case 'bounce':
        return 'animate-bounce';
      case 'glow':
        return 'scene-text-glow';
      default:
        return '';
    }
  };

  const style: CSSProperties = {
    position: 'absolute',
    left: `${config.x}%`,
    top: `${config.y}%`,
    fontSize: config.fontSize,
    color: config.fontColor,
    fontFamily: config.fontFamily,
    fontWeight: config.fontWeight as CSSProperties['fontWeight'],
    zIndex: config.zIndex,
    opacity: config.opacity,
    textShadow: config.textShadow || 'none',
    whiteSpace: 'nowrap',
    pointerEvents: isPreview ? 'auto' : 'none',
    transform: 'translate(-50%, -50%)',
  };

  return (
    <div style={style} className={getAnimationClass()}>
      {config.text}
    </div>
  );
}
