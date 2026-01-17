import { useEffect, useState, useRef } from "react";

interface CreditsSection {
  id: string;
  title: string;
  enabled: boolean;
  dataType: 'subscribers' | 'followers' | 'chatters' | 'cheerers' | 'moderators' | 'vips' | 'custom' | 'top_cheerers_day' | 'top_cheerers_week' | 'recent_followers' | 'recent_subscribers';
  customNames?: string[];
}

interface CreditsConfig {
  sections: CreditsSection[];
  fontSize: number;
  fontColor: string;
  titleFontSize: number;
  titleColor: string;
  scrollSpeed: number;
  backgroundColor: string;
  showBackground: boolean;
  excludedNames?: string[];
}

interface CreditsWidgetProps {
  config: CreditsConfig;
  twitchData?: Record<string, any[]>;
  isPreview?: boolean;
}

export default function CreditsWidget({ config, twitchData = {}, isPreview = false }: CreditsWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [scrollPosition, setScrollPosition] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const [containerHeight, setContainerHeight] = useState(0);

  useEffect(() => {
    if (contentRef.current && containerRef.current) {
      setContentHeight(contentRef.current.scrollHeight);
      setContainerHeight(containerRef.current.clientHeight);
    }
  }, [config, twitchData]);

  useEffect(() => {
    if (isPreview || contentHeight === 0) return;

    const totalScrollDistance = contentHeight + containerHeight;
    const scrollDuration = totalScrollDistance / (config.scrollSpeed || 50) * 1000;

    let animationFrame: number;
    let startTime: number | null = null;

    const animate = (timestamp: number) => {
      if (!startTime) startTime = timestamp;
      const elapsed = timestamp - startTime;
      const progress = (elapsed % scrollDuration) / scrollDuration;
      
      // Start from below the container, scroll up past the top
      const newPosition = containerHeight - (progress * totalScrollDistance);
      setScrollPosition(newPosition);
      
      animationFrame = requestAnimationFrame(animate);
    };

    animationFrame = requestAnimationFrame(animate);

    return () => {
      if (animationFrame) {
        cancelAnimationFrame(animationFrame);
      }
    };
  }, [config.scrollSpeed, contentHeight, containerHeight, isPreview]);

  const getDataForSection = (section: CreditsSection): string[] => {
    let names: string[];
    
    if (section.dataType === 'custom') {
      names = section.customNames || [];
    } else {
      const data = twitchData[section.dataType];
      if (!data || !Array.isArray(data)) return [];
      names = data.map((item: any) => item.user_name || item.name || 'Unknown');
    }
    
    // Filter out excluded names (case-insensitive)
    const excludedLower = (config.excludedNames || []).map(n => n.toLowerCase().trim());
    return names.filter(name => !excludedLower.includes(name.toLowerCase().trim()));
  };

  const enabledSections = config.sections?.filter(s => s.enabled) || [];

  return (
    <div 
      ref={containerRef}
      className="relative overflow-hidden"
      style={{
        width: '100%',
        height: isPreview ? '300px' : '100vh',
        backgroundColor: config.showBackground ? config.backgroundColor : 'transparent',
      }}
    >
      <div
        ref={contentRef}
        className="absolute w-full text-center"
        style={{
          transform: isPreview ? 'none' : `translateY(${scrollPosition}px)`,
          paddingTop: isPreview ? '20px' : '0',
          paddingBottom: isPreview ? '20px' : '0',
        }}
      >
        {enabledSections.map((section) => {
          const names = getDataForSection(section);
          if (names.length === 0 && section.dataType !== 'custom') return null;

          return (
            <div key={section.id} className="mb-8">
              <h2
                style={{
                  fontSize: `${config.titleFontSize || 32}px`,
                  color: config.titleColor || config.fontColor,
                  fontWeight: 'bold',
                  marginBottom: '16px',
                  textTransform: 'uppercase',
                  letterSpacing: '0.1em',
                }}
              >
                {section.title}
              </h2>
              <div className="space-y-2">
                {names.length > 0 ? (
                  names.map((name, idx) => (
                    <p
                      key={idx}
                      style={{
                        fontSize: `${config.fontSize || 24}px`,
                        color: config.fontColor,
                      }}
                    >
                      {name}
                    </p>
                  ))
                ) : (
                  <p
                    style={{
                      fontSize: `${config.fontSize || 24}px`,
                      color: config.fontColor,
                      opacity: 0.5,
                    }}
                  >
                    No data available
                  </p>
                )}
              </div>
            </div>
          );
        })}

        {enabledSections.length === 0 && (
          <p
            style={{
              fontSize: `${config.fontSize || 24}px`,
              color: config.fontColor,
              opacity: 0.5,
            }}
          >
            No sections enabled
          </p>
        )}
      </div>
    </div>
  );
}
