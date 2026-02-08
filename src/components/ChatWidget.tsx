import { useEffect, useRef } from "react";

interface ChatConfig {
  channel: string;
  theme: 'light' | 'dark';
  width: number;
  height: number;
  showHeader: boolean;
  borderRadius: number;
  opacity: number;
  backgroundColor: string;
  showBackground: boolean;
}

interface ChatWidgetProps {
  config: ChatConfig;
  isPreview?: boolean;
}

export default function ChatWidget({ config, isPreview = false }: ChatWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const embedUrl = config.channel
    ? `https://www.twitch.tv/embed/${config.channel}/chat?parent=${window.location.hostname}&darkpopout`
    : null;

  const containerStyle: React.CSSProperties = {
    width: isPreview ? '100%' : `${config.width}px`,
    height: isPreview ? '100%' : `${config.height}px`,
    borderRadius: `${config.borderRadius}px`,
    overflow: 'hidden',
    opacity: config.opacity / 100,
    backgroundColor: config.showBackground ? config.backgroundColor : 'transparent',
  };

  if (!config.channel) {
    return (
      <div
        ref={containerRef}
        style={containerStyle}
        className="flex items-center justify-center"
      >
        <p className="text-muted-foreground text-center p-4">
          Enter a Twitch channel name to display chat
        </p>
      </div>
    );
  }

  return (
    <div ref={containerRef} style={containerStyle}>
      <iframe
        src={embedUrl || undefined}
        width="100%"
        height="100%"
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-modals"
        style={{
          border: 'none',
          borderRadius: `${config.borderRadius}px`,
        }}
        title={`${config.channel} Twitch Chat`}
      />
    </div>
  );
}
