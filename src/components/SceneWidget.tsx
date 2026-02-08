import { useRef, useEffect, useState } from 'react';
import { SceneBackground, BackgroundConfig } from './scene/backgrounds';
import { AnimatedImage, AnimatedImageConfig } from './scene/AnimatedImage';
import { TextElement, TextElementConfig } from './scene/TextElement';

export interface SceneConfig {
  background: BackgroundConfig;
  images: AnimatedImageConfig[];
  texts: TextElementConfig[];
}

interface SceneWidgetProps {
  config: SceneConfig;
  isPreview?: boolean;
}

export default function SceneWidget({ config, isPreview = false }: SceneWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 1920, height: 1080 });

  useEffect(() => {
    const updateDimensions = () => {
      if (containerRef.current) {
        setDimensions({
          width: containerRef.current.offsetWidth,
          height: containerRef.current.offsetHeight
        });
      }
    };

    updateDimensions();
    window.addEventListener('resize', updateDimensions);
    return () => window.removeEventListener('resize', updateDimensions);
  }, []);

  return (
    <div 
      ref={containerRef}
      className="relative w-full h-full overflow-hidden"
      style={{ minHeight: isPreview ? 400 : '100vh' }}
    >
      {/* Three.js Background */}
      <SceneBackground config={config.background} />

      {/* Animated Images */}
      {config.images?.map(imageConfig => (
        <AnimatedImage
          key={imageConfig.id}
          config={imageConfig}
          containerWidth={dimensions.width}
          containerHeight={dimensions.height}
          isPreview={isPreview}
        />
      ))}

      {/* Text Elements */}
      {config.texts?.map(textConfig => (
        <TextElement
          key={textConfig.id}
          config={textConfig}
          isPreview={isPreview}
        />
      ))}
    </div>
  );
}
