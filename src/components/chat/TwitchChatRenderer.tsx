import { useEffect, useRef, useState } from "react";

interface TwitchMessage {
  id: string;
  username: string;
  displayName: string;
  color: string;
  message: string;
  badges: string[];
  emotes: { id: string; positions: [number, number][] }[];
  timestamp: number;
  isAction: boolean;
}

export interface ChatStyleConfig {
  // Message styling
  fontSize: number;
  fontFamily: 'sans' | 'serif' | 'mono';
  messageColor: string;
  messageBgColor: string;
  messageBgEnabled: boolean;
  messageBgOpacity: number;
  messageSpacing: number;
  messagePadding: number;
  messageBorderRadius: number;
  
  // Username styling
  showUsernames: boolean;
  usernameStyle: 'inline' | 'above';
  usernameBold: boolean;
  useUserColors: boolean;
  defaultUsernameColor: string;
  
  // Badges
  showBadges: boolean;
  badgeSize: number;
  
  // Animations
  animationStyle: 'none' | 'fade' | 'slide-left' | 'slide-right' | 'slide-up';
  animationDuration: number;
  
  // Layout
  maxMessages: number;
  scrollDirection: 'bottom-to-top' | 'top-to-bottom';
  
  // Text shadow
  textShadowEnabled: boolean;
  textShadowColor: string;
  textShadowBlur: number;
}

interface TwitchChatRendererProps {
  channel: string;
  style: ChatStyleConfig;
  containerWidth: number;
  containerHeight: number;
}

const BADGE_URLS: Record<string, string> = {
  broadcaster: 'https://static-cdn.jtvnw.net/badges/v1/5527c58c-fb7d-422d-b71b-f309dcb85cc1/2',
  moderator: 'https://static-cdn.jtvnw.net/badges/v1/3267646d-33f0-4b17-b3df-f923a41db1d0/2',
  vip: 'https://static-cdn.jtvnw.net/badges/v1/b817aba4-fad8-49e2-b88a-7cc744f6c20a/2',
  subscriber: 'https://static-cdn.jtvnw.net/badges/v1/5d9f2208-5dd8-11e7-8513-2ff4adfae661/2',
  premium: 'https://static-cdn.jtvnw.net/badges/v1/bbbe0db0-a598-423e-86d0-f9fb98ca1933/2',
  partner: 'https://static-cdn.jtvnw.net/badges/v1/d12a2e27-16f6-41d0-ab77-b780518f00a3/2',
};

export default function TwitchChatRenderer({ channel, style, containerWidth, containerHeight }: TwitchChatRendererProps) {
  const [messages, setMessages] = useState<TwitchMessage[]>([]);
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!channel) return;

    const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
    wsRef.current = ws;

    ws.onopen = () => {
      // Anonymous connection - no auth required for reading chat
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      ws.send('NICK justinfan' + Math.floor(Math.random() * 99999));
      ws.send(`JOIN #${channel.toLowerCase()}`);
      setConnected(true);
    };

    ws.onmessage = (event) => {
      const lines = event.data.split('\r\n');
      lines.forEach((line: string) => {
        if (line.startsWith('PING')) {
          ws.send('PONG :tmi.twitch.tv');
          return;
        }

        if (line.includes('PRIVMSG')) {
          const parsed = parseMessage(line);
          if (parsed) {
            setMessages(prev => {
              const newMessages = [...prev, parsed];
              // Keep only the max number of messages
              if (newMessages.length > style.maxMessages) {
                return newMessages.slice(-style.maxMessages);
              }
              return newMessages;
            });
          }
        }
      });
    };

    ws.onclose = () => {
      setConnected(false);
    };

    ws.onerror = () => {
      setConnected(false);
    };

    return () => {
      ws.close();
    };
  }, [channel, style.maxMessages]);

  // Auto-scroll effect
  useEffect(() => {
    if (containerRef.current && style.scrollDirection === 'bottom-to-top') {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [messages, style.scrollDirection]);

  const parseMessage = (raw: string): TwitchMessage | null => {
    try {
      const tagMatch = raw.match(/^@([^ ]+)/);
      const messageMatch = raw.match(/PRIVMSG #[^ ]+ :(.+)$/);
      
      if (!messageMatch) return null;

      const tags: Record<string, string> = {};
      if (tagMatch) {
        tagMatch[1].split(';').forEach(tag => {
          const [key, value] = tag.split('=');
          tags[key] = value || '';
        });
      }

      const isAction = messageMatch[1].startsWith('\u0001ACTION ');
      const messageText = isAction 
        ? messageMatch[1].slice(8, -1) 
        : messageMatch[1];

      const badges = tags['badges'] ? tags['badges'].split(',').map(b => b.split('/')[0]) : [];
      
      const emotes: TwitchMessage['emotes'] = [];
      if (tags['emotes']) {
        tags['emotes'].split('/').forEach(emote => {
          const [id, positions] = emote.split(':');
          const posArray: [number, number][] = positions.split(',').map(pos => {
            const [start, end] = pos.split('-').map(Number);
            return [start, end] as [number, number];
          });
          emotes.push({ id, positions: posArray });
        });
      }

      return {
        id: tags['id'] || Math.random().toString(36),
        username: tags['display-name']?.toLowerCase() || 'anonymous',
        displayName: tags['display-name'] || 'Anonymous',
        color: tags['color'] || '#9147ff',
        message: messageText,
        badges,
        emotes,
        timestamp: Date.now(),
        isAction,
      };
    } catch {
      return null;
    }
  };

  const renderMessageWithEmotes = (msg: TwitchMessage) => {
    if (msg.emotes.length === 0) {
      return msg.message;
    }

    // Sort emotes by position (reverse order for replacement)
    const sortedEmotes = [...msg.emotes]
      .flatMap(e => e.positions.map(p => ({ id: e.id, start: p[0], end: p[1] })))
      .sort((a, b) => b.start - a.start);

    let result: (string | JSX.Element)[] = [msg.message];

    sortedEmotes.forEach(({ id, start, end }) => {
      const newResult: (string | JSX.Element)[] = [];
      result.forEach((part, i) => {
        if (typeof part === 'string') {
          const before = part.slice(0, start);
          const emoteText = part.slice(start, end + 1);
          const after = part.slice(end + 1);
          
          if (before) newResult.push(before);
          newResult.push(
            <img
              key={`${id}-${start}-${i}`}
              src={`https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0`}
              alt={emoteText}
              className="inline-block align-middle"
              style={{ height: `${style.fontSize * 1.5}px` }}
            />
          );
          if (after) newResult.push(after);
        } else {
          newResult.push(part);
        }
      });
      result = newResult;
    });

    return result;
  };

  const getFontFamily = () => {
    switch (style.fontFamily) {
      case 'serif': return 'var(--font-serif)';
      case 'mono': return 'var(--font-mono)';
      default: return 'var(--font-sans)';
    }
  };

  const getAnimationClass = () => {
    switch (style.animationStyle) {
      case 'fade': return 'animate-fade-in';
      case 'slide-left': return 'animate-slide-left';
      case 'slide-right': return 'animate-slide-right';
      case 'slide-up': return 'animate-slide-up';
      default: return '';
    }
  };

  const getTextShadow = () => {
    if (!style.textShadowEnabled) return 'none';
    return `0 0 ${style.textShadowBlur}px ${style.textShadowColor}, 0 0 ${style.textShadowBlur * 2}px ${style.textShadowColor}`;
  };

  if (!channel) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground">
        Enter a channel name to display chat
      </div>
    );
  }

  const displayMessages = style.scrollDirection === 'top-to-bottom' 
    ? [...messages].reverse() 
    : messages;

  return (
    <div
      ref={containerRef}
      className="overflow-y-auto overflow-x-hidden scrollbar-hide"
      style={{
        width: containerWidth,
        height: containerHeight,
        fontFamily: getFontFamily(),
        fontSize: `${style.fontSize}px`,
        display: 'flex',
        flexDirection: style.scrollDirection === 'top-to-bottom' ? 'column-reverse' : 'column',
      }}
    >
      <style>{`
        .scrollbar-hide::-webkit-scrollbar { display: none; }
        .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }
        
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes slideLeft {
          from { opacity: 0; transform: translateX(-20px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @keyframes slideRight {
          from { opacity: 0; transform: translateX(20px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in { animation: fadeIn ${style.animationDuration}ms ease-out; }
        .animate-slide-left { animation: slideLeft ${style.animationDuration}ms ease-out; }
        .animate-slide-right { animation: slideRight ${style.animationDuration}ms ease-out; }
        .animate-slide-up { animation: slideUp ${style.animationDuration}ms ease-out; }
      `}</style>
      
      {!connected && (
        <div className="text-muted-foreground text-center p-4">
          Connecting to {channel}...
        </div>
      )}
      
      {displayMessages.map((msg) => (
        <div
          key={msg.id}
          className={getAnimationClass()}
          style={{
            marginBottom: `${style.messageSpacing}px`,
            padding: style.messageBgEnabled ? `${style.messagePadding}px` : '0',
            backgroundColor: style.messageBgEnabled 
              ? `${style.messageBgColor}${Math.round(style.messageBgOpacity * 2.55).toString(16).padStart(2, '0')}`
              : 'transparent',
            borderRadius: `${style.messageBorderRadius}px`,
            textShadow: getTextShadow(),
            color: style.messageColor,
          }}
        >
          {style.usernameStyle === 'above' && style.showUsernames && (
            <div 
              className="flex items-center gap-1 mb-1"
              style={{ 
                color: style.useUserColors ? msg.color : style.defaultUsernameColor,
                fontWeight: style.usernameBold ? 'bold' : 'normal',
              }}
            >
              {style.showBadges && msg.badges.map((badge, i) => (
                BADGE_URLS[badge] && (
                  <img
                    key={i}
                    src={BADGE_URLS[badge]}
                    alt={badge}
                    style={{ width: `${style.badgeSize}px`, height: `${style.badgeSize}px` }}
                    className="inline-block"
                  />
                )
              ))}
              {msg.displayName}
            </div>
          )}
          
          <div>
            {style.usernameStyle === 'inline' && style.showUsernames && (
              <>
                {style.showBadges && msg.badges.map((badge, i) => (
                  BADGE_URLS[badge] && (
                    <img
                      key={i}
                      src={BADGE_URLS[badge]}
                      alt={badge}
                      style={{ 
                        width: `${style.badgeSize}px`, 
                        height: `${style.badgeSize}px`,
                        marginRight: '2px',
                      }}
                      className="inline-block align-middle"
                    />
                  )
                ))}
                <span
                  style={{
                    color: style.useUserColors ? msg.color : style.defaultUsernameColor,
                    fontWeight: style.usernameBold ? 'bold' : 'normal',
                    marginRight: '4px',
                  }}
                >
                  {msg.displayName}:
                </span>
              </>
            )}
            <span style={{ fontStyle: msg.isAction ? 'italic' : 'normal' }}>
              {renderMessageWithEmotes(msg)}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
