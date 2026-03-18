import { useEffect, useRef, useState, useCallback } from "react";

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
  fontSize: number;
  fontFamily: 'sans' | 'serif' | 'mono';
  messageColor: string;
  messageBgColor: string;
  messageBgEnabled: boolean;
  messageBgOpacity: number;
  messageSpacing: number;
  messagePadding: number;
  messageBorderRadius: number;
  showUsernames: boolean;
  usernameStyle: 'inline' | 'above';
  usernameBold: boolean;
  useUserColors: boolean;
  defaultUsernameColor: string;
  showBadges: boolean;
  badgeSize: number;
  animationStyle: 'none' | 'fade' | 'slide-left' | 'slide-right' | 'slide-up';
  animationDuration: number;
  maxMessages: number;
  scrollDirection: 'bottom-to-top' | 'top-to-bottom';
  textShadowEnabled: boolean;
  textShadowColor: string;
  textShadowBlur: number;
  show7TVEmotes: boolean;
}

interface SevenTVEmote {
  name: string;
  url: string;
  isZeroWidth: boolean;
}

interface TwitchChatRendererProps {
  channel: string;
  style: ChatStyleConfig;
  containerWidth: number;
  containerHeight: number;
  userId?: string; // For stream status polling (Option B)
}

const BADGE_URLS: Record<string, string> = {
  broadcaster: 'https://static-cdn.jtvnw.net/badges/v1/5527c58c-fb7d-422d-b71b-f309dcb85cc1/2',
  moderator: 'https://static-cdn.jtvnw.net/badges/v1/3267646d-33f0-4b17-b3df-f923a41db1d0/2',
  vip: 'https://static-cdn.jtvnw.net/badges/v1/b817aba4-fad8-49e2-b88a-7cc744f6c20a/2',
  subscriber: 'https://static-cdn.jtvnw.net/badges/v1/5d9f2208-5dd8-11e7-8513-2ff4adfae661/2',
  founder: 'https://static-cdn.jtvnw.net/badges/v1/511b78a9-ab37-472f-9569-457753bbe7d3/2',
  premium: 'https://static-cdn.jtvnw.net/badges/v1/bbbe0db0-a598-423e-86d0-f9fb98ca1933/2',
  turbo: 'https://static-cdn.jtvnw.net/badges/v1/bd444ec6-8f34-4bf9-91f4-af1e3428d80f/2',
  partner: 'https://static-cdn.jtvnw.net/badges/v1/d12a2e27-16f6-41d0-ab77-b780518f00a3/2',
  staff: 'https://static-cdn.jtvnw.net/badges/v1/d97c37bd-a6f5-4c38-8f57-4e4bef88af34/2',
  admin: 'https://static-cdn.jtvnw.net/badges/v1/9ef7e029-4cdf-4d4d-a0d5-e2b3fb2571b9/2',
  'global_mod': 'https://static-cdn.jtvnw.net/badges/v1/9384c43e-4ce7-4e94-b2a1-b93656896eba/2',
  'prime': 'https://static-cdn.jtvnw.net/badges/v1/bbbe0db0-a598-423e-86d0-f9fb98ca1933/2',
  bits: 'https://static-cdn.jtvnw.net/badges/v1/73b5c3fb-24f9-4a82-a852-2f475b59411c/2',
  'bits-leader': 'https://static-cdn.jtvnw.net/badges/v1/8bedf8c3-7a6d-4df2-b62f-791b96a5dd31/2',
  'sub-gifter': 'https://static-cdn.jtvnw.net/badges/v1/f1d8486f-eb2e-4553-b316-f3c5de5f75d3/2',
  'sub-gift-leader': 'https://static-cdn.jtvnw.net/badges/v1/21656088-7da2-4467-acd2-55220e1f45ad/2',
  'predictions': 'https://static-cdn.jtvnw.net/badges/v1/bed07283-acec-4c08-8cb1-b9a5aca13641/2',
  'hype-train': 'https://static-cdn.jtvnw.net/badges/v1/fae4086c-3190-44d4-83c8-8ef0cbe1a515/2',
  'verified': 'https://static-cdn.jtvnw.net/badges/v1/d12a2e27-16f6-41d0-ab77-b780518f00a3/2',
  'artist-badge': 'https://static-cdn.jtvnw.net/badges/v1/4300a897-03dc-4e83-8c3e-c5e6d5346443/2',
  'no_audio': 'https://static-cdn.jtvnw.net/badges/v1/aef2cd08-f29b-45a1-8c12-d44f8a34c3c0/2',
  'no_video': 'https://static-cdn.jtvnw.net/badges/v1/199a0dba-58f3-494e-a7fc-1fa0a1b004fb/2',
};

function parseEmotesFromSet(emotes: any[]): Map<string, SevenTVEmote> {
  const map = new Map<string, SevenTVEmote>();
  if (!emotes) return map;
  for (const emote of emotes) {
    const name = emote.name;
    const id = emote.id;
    const flags = emote.flags ?? emote.data?.flags ?? 0;
    const isZeroWidth = (flags & 1) !== 0;
    map.set(name, {
      name,
      url: `https://cdn.7tv.app/emote/${id}/2x.webp`,
      isZeroWidth,
    });
  }
  return map;
}

async function fetch7TVEmotes(roomId: string): Promise<Map<string, SevenTVEmote>> {
  const combined = new Map<string, SevenTVEmote>();

  // Fetch global emotes
  try {
    const globalRes = await fetch('https://7tv.io/v3/emote-sets/global');
    if (globalRes.ok) {
      const globalData = await globalRes.json();
      const globalEmotes = parseEmotesFromSet(globalData.emotes || []);
      globalEmotes.forEach((v, k) => combined.set(k, v));
    }
  } catch {
    // Silently fail for global emotes
  }

  // Fetch channel emotes
  try {
    const channelRes = await fetch(`https://7tv.io/v3/users/twitch/${roomId}`);
    if (channelRes.ok) {
      const channelData = await channelRes.json();
      const channelEmotes = parseEmotesFromSet(channelData.emote_set?.emotes || []);
      channelEmotes.forEach((v, k) => combined.set(k, v));
    }
  } catch {
    // Silently fail for channel emotes
  }

  return combined;
}

export default function TwitchChatRenderer({ channel, style, containerWidth, containerHeight, userId }: TwitchChatRendererProps) {
  const [messages, setMessages] = useState<TwitchMessage[]>([]);
  const [connected, setConnected] = useState(false);
  const [sevenTVEmotes, setSevenTVEmotes] = useState<Map<string, SevenTVEmote>>(new Map());
  const wsRef = useRef<WebSocket | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const roomIdRef = useRef<string | null>(null);
  const wasLiveRef = useRef<boolean | null>(null);
  const streamPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Fetch 7TV emotes when room-id is captured
  const load7TVEmotes = useCallback(async (roomId: string) => {
    if (!style.show7TVEmotes) return;
    const emotes = await fetch7TVEmotes(roomId);
    setSevenTVEmotes(emotes);
  }, [style.show7TVEmotes]);

  // Option B: Stream status polling — clear messages on offline→online transition
  useEffect(() => {
    if (!userId) return;

    const checkStreamStatus = async () => {
      try {
        const res = await fetch(
          `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/twitch-data`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: userId, data_types: ['stream_status'] }),
          }
        );
        if (!res.ok) return;
        const data = await res.json();
        const isLive = data.stream_status?.is_live ?? false;

        if (wasLiveRef.current === false && isLive) {
          console.log('[ChatRenderer] Stream went online — clearing messages');
          setMessages([]);
        }
        wasLiveRef.current = isLive;
      } catch {
        // Silently ignore polling errors
      }
    };

    // Initial check
    checkStreamStatus();
    // Poll every 60 seconds
    streamPollRef.current = setInterval(checkStreamStatus, 60_000);

    return () => {
      if (streamPollRef.current) clearInterval(streamPollRef.current);
    };
  }, [userId]);

  useEffect(() => {
    if (!channel) return;

    const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
    wsRef.current = ws;

    ws.onopen = () => {
      // Option C: Clear messages on every (re)connect
      setMessages([]);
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

        // Parse ROOMSTATE to get room-id for 7TV
        if (line.includes('ROOMSTATE')) {
          const roomIdMatch = line.match(/room-id=(\d+)/);
          if (roomIdMatch && roomIdMatch[1] !== roomIdRef.current) {
            roomIdRef.current = roomIdMatch[1];
            load7TVEmotes(roomIdMatch[1]);
          }
        }

        // Option A: Handle CLEARCHAT — clear all or remove single user's messages
        if (line.includes('CLEARCHAT')) {
          const targetMatch = line.match(/CLEARCHAT #[^ ]+ :(.+)$/);
          if (targetMatch) {
            // Single user ban/timeout — remove their messages
            const bannedUser = targetMatch[1].trim().toLowerCase();
            setMessages(prev => prev.filter(m => m.username !== bannedUser));
          } else {
            // Full chat clear (no target)
            setMessages([]);
          }
          return;
        }

        // Option A: Handle CLEARMSG — delete a single message by ID
        if (line.includes('CLEARMSG')) {
          const targetMsgIdMatch = line.match(/target-msg-id=([^;]+)/);
          if (targetMsgIdMatch) {
            const targetId = targetMsgIdMatch[1];
            setMessages(prev => prev.filter(m => m.id !== targetId));
          }
          return;
        }

        if (line.includes('PRIVMSG')) {
          const parsed = parseMessage(line);
          if (parsed) {
            setMessages(prev => {
              const newMessages = [...prev, parsed];
              if (newMessages.length > style.maxMessages) {
                return newMessages.slice(-style.maxMessages);
              }
              return newMessages;
            });
          }
        }
      });
    };

    ws.onclose = () => setConnected(false);
    ws.onerror = () => setConnected(false);

    return () => { ws.close(); };
  }, [channel, style.maxMessages, load7TVEmotes]);

  // Re-fetch 7TV emotes when the toggle changes
  useEffect(() => {
    if (style.show7TVEmotes && roomIdRef.current) {
      load7TVEmotes(roomIdRef.current);
    } else if (!style.show7TVEmotes) {
      setSevenTVEmotes(new Map());
    }
  }, [style.show7TVEmotes, load7TVEmotes]);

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
      const messageText = isAction ? messageMatch[1].slice(8, -1) : messageMatch[1];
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
    // Step 1: Replace Twitch native emotes by position
    const sortedEmotes = [...msg.emotes]
      .flatMap(e => e.positions.map(p => ({ id: e.id, start: p[0], end: p[1] })))
      .sort((a, b) => b.start - a.start);

    let parts: (string | JSX.Element)[] = [msg.message];

    sortedEmotes.forEach(({ id, start, end }) => {
      const newParts: (string | JSX.Element)[] = [];
      parts.forEach((part, i) => {
        if (typeof part === 'string') {
          const before = part.slice(0, start);
          const emoteText = part.slice(start, end + 1);
          const after = part.slice(end + 1);
          if (before) newParts.push(before);
          newParts.push(
            <img
              key={`tw-${id}-${start}-${i}`}
              src={`https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0`}
              alt={emoteText}
              className="inline-block align-middle"
              style={{ height: `${style.fontSize * 1.5}px` }}
            />
          );
          if (after) newParts.push(after);
        } else {
          newParts.push(part);
        }
      });
      parts = newParts;
    });

    // Step 2: Replace 7TV emotes in remaining text segments
    if (style.show7TVEmotes && sevenTVEmotes.size > 0) {
      const finalParts: (string | JSX.Element)[] = [];
      parts.forEach((part, partIdx) => {
        if (typeof part !== 'string') {
          finalParts.push(part);
          return;
        }
        // Split by spaces, preserving spaces
        const words = part.split(/( +)/);
        words.forEach((word, wordIdx) => {
          const emote = sevenTVEmotes.get(word);
          if (emote) {
            const img = (
              <img
                key={`7tv-${partIdx}-${wordIdx}`}
                src={emote.url}
                alt={emote.name}
                className="inline-block align-middle"
                style={{
                  height: `${style.fontSize * 1.5}px`,
                  ...(emote.isZeroWidth ? { position: 'relative' as const, marginLeft: `-${style.fontSize * 1.5}px` } : {}),
                }}
              />
            );
            finalParts.push(img);
          } else {
            finalParts.push(word);
          }
        });
      });
      parts = finalParts;
    }

    return parts;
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
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes slideLeft { from { opacity: 0; transform: translateX(-20px); } to { opacity: 1; transform: translateX(0); } }
        @keyframes slideRight { from { opacity: 0; transform: translateX(20px); } to { opacity: 1; transform: translateX(0); } }
        @keyframes slideUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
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
                  <img key={i} src={BADGE_URLS[badge]} alt={badge}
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
                    <img key={i} src={BADGE_URLS[badge]} alt={badge}
                      style={{ width: `${style.badgeSize}px`, height: `${style.badgeSize}px`, marginRight: '2px' }}
                      className="inline-block align-middle"
                    />
                  )
                ))}
                <span style={{
                  color: style.useUserColors ? msg.color : style.defaultUsernameColor,
                  fontWeight: style.usernameBold ? 'bold' : 'normal',
                  marginRight: '4px',
                }}>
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
