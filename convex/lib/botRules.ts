// Pure trigger logic for the chat bot (no I/O).

export function matchesTrigger(message: string, t: any): boolean {
  if (!t.enabled || !t.pattern) return false;
  try {
    switch (t.matchType) {
      case "exact": return message === t.pattern;
      case "contains": return message.includes(t.pattern);
      case "startsWith": return message.startsWith(t.pattern);
      case "regex": return new RegExp(t.pattern).test(message);
      case "caseInsensitive": return message.toLowerCase().includes(String(t.pattern).toLowerCase());
      default: return false;
    }
  } catch {
    return false;
  }
}

export function buildResponse(template: string, username: string, message: string, count?: number): string {
  let r = template.replace(/\{user\}/g, username).replace(/\{message\}/g, message);
  if (count !== undefined) r = r.replace(/\{count\}/g, String(count));
  return r;
}

export function isTestModeActive(config: any, now: number) {
  return !!config?.testModeUntil && new Date(config.testModeUntil).getTime() > now;
}

/** Bots pause while the stream is offline, unless test mode is on. */
export function isPaused(config: any, now: number) {
  return config?.streamOnline === false && !isTestModeActive(config, now);
}

export function isIntervalDue(t: any, now: number): boolean {
  if (!t.enabled || !t.response) return false;
  if (!t.lastFiredAt) return true;
  return (now - t.lastFiredAt) / 60000 >= t.intervalMinutes;
}

export function isScheduledDue(t: any, now: Date): boolean {
  if (!t.enabled || !t.response || !t.days?.length || !t.time) return false;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: t.timezone || "UTC",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  if (!t.days.includes(get("weekday"))) return false;
  const [th, tm] = String(t.time).split(":").map(Number);
  // Intl may render midnight as "24".
  const currentMinutes = (Number(get("hour")) % 24) * 60 + Number(get("minute"));
  if (currentMinutes !== th * 60 + tm) return false;
  if (t.lastFiredAt && now.getTime() - new Date(t.lastFiredAt).getTime() < 2 * 60 * 1000) return false;
  return true;
}
