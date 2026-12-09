import TwitchChatRenderer, { type ChatStyleConfig } from "./chat/TwitchChatRenderer";

interface ChatConfig {
  channel: string;
  width: number;
  height: number;
  opacity: number;
  backgroundColor: string;
  showBackground: boolean;
  style?: ChatStyleConfig;
}

const defaultStyleConfig: ChatStyleConfig = {
  fontSize: 16,
  fontFamily: 'sans',
  messageColor: '#ffffff',
  messageBgColor: '#000000',
  messageBgEnabled: false,
  messageBgOpacity: 50,
  messageSpacing: 4,
  messagePadding: 8,
  messageBorderRadius: 4,
  showUsernames: true,
  usernameStyle: 'inline',
  usernameBold: true,
  useUserColors: true,
  defaultUsernameColor: '#9147ff',
  showBadges: true,
  badgeSize: 18,
  animationStyle: 'fade',
  animationDuration: 300,
  maxMessages: 50,
  scrollDirection: 'bottom-to-top',
  textShadowEnabled: true,
  textShadowColor: '#000000',
  textShadowBlur: 2,
  show7TVEmotes: true,
};

interface ChatWidgetProps {
  config: ChatConfig;
  isPreview?: boolean;
  /** Overlay widget id; enables stream-status polling (clears chat when the stream goes live). */
  widgetId?: string;
}

export default function ChatWidget({ config, isPreview = false, widgetId }: ChatWidgetProps) {
  const style = { ...defaultStyleConfig, ...(config.style || {}) };

  const containerStyle: React.CSSProperties = {
    width: isPreview ? '100%' : `${config.width}px`,
    height: isPreview ? '100%' : `${config.height}px`,
    overflow: 'hidden',
    opacity: config.opacity / 100,
    backgroundColor: config.showBackground ? config.backgroundColor : 'transparent',
  };

  if (!config.channel) {
    return (
      <div style={containerStyle} className="flex items-center justify-center">
        <p className="text-muted-foreground text-center p-4">
          Enter a Twitch channel name to display chat
        </p>
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      <TwitchChatRenderer
        channel={config.channel}
        style={style}
        containerWidth={isPreview ? window.innerWidth : config.width}
        containerHeight={isPreview ? window.innerHeight : config.height}
        widgetId={widgetId}
      />
    </div>
  );
}
