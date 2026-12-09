import type { QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";

/** Resolve a widget by Convex id or by its old Supabase UUID. */
export async function findWidget(ctx: QueryCtx, id: string): Promise<Doc<"widgets"> | null> {
  const nid = ctx.db.normalizeId("widgets", id);
  if (nid) return await ctx.db.get(nid);
  return await ctx.db
    .query("widgets")
    .withIndex("by_legacyId", (q) => q.eq("legacyId", id))
    .unique();
}

/** The row shape the frontend used with Supabase (snake_case). */
export function toClient(w: Doc<"widgets">) {
  return {
    id: w._id as string,
    name: w.name,
    type: w.type,
    config: w.config,
    user_id: w.userId as string,
    created_at: new Date(w.createdAt).toISOString(),
    updated_at: new Date(w.updatedAt).toISOString(),
  };
}

// Bot state the server owns. Saving from the editor must not overwrite it.
const SERVER_OWNED_KEYS = [
  "botActive",
  "webhookSecret",
  "eventsubSubscriptionId",
  "eventsubSubscriptionIds",
  "streamChatCounts",
  "recentChatHistory",
  "streamOnline",
  "streamSessionId",
];
const SERVER_OWNED_TRIGGER_KEYS = ["lastFiredAt", "lastHeartbeatAt", "firedUsers"];

// Never sent to the public overlay page.
const SECRET_KEYS = ["webhookSecret", "webhookControlSecret", "recentChatHistory", "streamChatCounts"];

export function sanitizeForOverlay(config: any) {
  if (!config || typeof config !== "object") return config;
  const copy = { ...config };
  for (const k of SECRET_KEYS) delete copy[k];
  return copy;
}

function mergeTriggerState(incoming: any[] | undefined, current: any[] | undefined) {
  if (!Array.isArray(incoming)) return incoming;
  const byId = new Map((current ?? []).map((t: any) => [t?.id, t]));
  return incoming.map((t: any) => {
    const cur = byId.get(t?.id);
    if (!cur) return t;
    const merged = { ...t };
    for (const k of SERVER_OWNED_TRIGGER_KEYS) {
      if (cur[k] !== undefined) merged[k] = cur[k];
    }
    return merged;
  });
}

/** Apply an editor save to a bot config without clobbering server-managed runtime state. */
export function mergeBotConfig(incoming: any, current: any) {
  const merged = { ...incoming };
  for (const k of SERVER_OWNED_KEYS) {
    if (current && k in current) merged[k] = current[k];
    else delete merged[k];
  }
  merged.triggers = mergeTriggerState(incoming?.triggers, current?.triggers);
  merged.nthMessageTriggers = mergeTriggerState(incoming?.nthMessageTriggers, current?.nthMessageTriggers);
  merged.aiTriggers = mergeTriggerState(incoming?.aiTriggers, current?.aiTriggers);
  return merged;
}
