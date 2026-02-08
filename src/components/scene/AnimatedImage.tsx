import { useEffect, useState, useRef } from 'react';

export type ImageAnimationType = 'dvd-bounce' | 'float' | 'spin' | 'none';

export interface AnimatedImageConfig {
  id: string;
  src: string;
  width: number;
  height: number;
  x: number;
  y: number;
  zIndex: number;
  animation: ImageAnimationType;
  speed: number;
  opacity: number;
}

interface AnimatedImageProps {
  config: AnimatedImageConfig;
  containerWidth: number;
  containerHeight: number;
  isPreview?: boolean;
}

export function AnimatedImage({ config, containerWidth, containerHeight, isPreview }: AnimatedImageProps) {
  const [position, setPosition] = useState({ x: config.x, y: config.y });
  const [velocity, setVelocity] = useState({ x: 2, y: 2 });
  const [rotation, setRotation] = useState(0);
  const [hue, setHue] = useState(0);
  const animationRef = useRef<number>();
  const lastTimeRef = useRef<number>(0);

  useEffect(() => {
    if (config.animation === 'none') return;

    const animate = (currentTime: number) => {
      if (!lastTimeRef.current) lastTimeRef.current = currentTime;
      const delta = (currentTime - lastTimeRef.current) / 16.67; // Normalize to 60fps
      lastTimeRef.current = currentTime;

      switch (config.animation) {
        case 'dvd-bounce':
          setPosition(prev => {
            let newX = prev.x + velocity.x * config.speed * delta;
            let newY = prev.y + velocity.y * config.speed * delta;
            let newVelX = velocity.x;
            let newVelY = velocity.y;
            let hitCorner = false;

            // Bounce off walls
            if (newX <= 0 || newX + config.width >= containerWidth) {
              newVelX = -newVelX;
              newX = Math.max(0, Math.min(newX, containerWidth - config.width));
              hitCorner = true;
            }
            if (newY <= 0 || newY + config.height >= containerHeight) {
              newVelY = -newVelY;
              newY = Math.max(0, Math.min(newY, containerHeight - config.height));
              hitCorner = true;
            }

            if (hitCorner) {
              setVelocity({ x: newVelX, y: newVelY });
              setHue(prev => (prev + 60) % 360); // Change color on bounce
            }

            return { x: newX, y: newY };
          });
          break;

        case 'float':
          setPosition(prev => ({
            x: config.x + Math.sin(currentTime / 1000 * config.speed) * 50,
            y: config.y + Math.cos(currentTime / 1500 * config.speed) * 30
          }));
          break;

        case 'spin':
          setRotation(prev => prev + 2 * config.speed * delta);
          break;
      }

      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);
    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [config.animation, config.speed, config.width, config.height, config.x, config.y, containerWidth, containerHeight, velocity]);

  const style: React.CSSProperties = {
    position: 'absolute',
    left: config.animation === 'float' || config.animation === 'dvd-bounce' ? position.x : config.x,
    top: config.animation === 'float' || config.animation === 'dvd-bounce' ? position.y : config.y,
    width: config.width,
    height: config.height,
    zIndex: config.zIndex,
    opacity: config.opacity,
    transform: config.animation === 'spin' ? `rotate(${rotation}deg)` : undefined,
    filter: config.animation === 'dvd-bounce' ? `hue-rotate(${hue}deg)` : undefined,
    pointerEvents: isPreview ? 'auto' : 'none',
  };

  return (
    <img
      src={config.src}
      alt=""
      style={style}
      className="object-contain"
      draggable={false}
    />
  );
}
