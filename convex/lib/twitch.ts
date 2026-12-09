import type { ActionCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { decrypt, encrypt, randomHex } from "./crypto";

export type Connection = Doc<"twitchConnections">;

export async function decryptCredentials(conn: Connection) {
  const [clientId, clientSecret] = await Promise.all([decrypt(conn.clientId), decrypt(conn.clientSecret)]);
  return { clientId, clientSecret };
}

/** Returns a valid user access token for the connection, refreshing it if it expires within 5 minutes. */
export async function getUserAccessToken(ctx: ActionCtx, conn: Connection): Promise<{ clientId: string; accessToken: string }> {
  const { clientId, clientSecret } = await decryptCredentials(conn);
  if (!conn.accessToken || !conn.refreshToken) throw new Error("Twitch connection has no tokens; reconnect it in Settings");
  if (conn.tokenExpiresAt && conn.tokenExpiresAt - Date.now() > 5 * 60 * 1000) {
    return { clientId, accessToken: await decrypt(conn.accessToken) };
  }
  const res = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: await decrypt(conn.refreshToken),
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`Failed to refresh Twitch token: ${await res.text()}`);
  const tokens = await res.json();
  await ctx.runMutation(internal.twitchConnections.updateTokens, {
    id: conn._id,
    accessToken: await encrypt(tokens.access_token),
    refreshToken: await encrypt(tokens.refresh_token),
    tokenExpiresAt: Date.now() + tokens.expires_in * 1000,
  });
  return { clientId, accessToken: tokens.access_token };
}

export async function getAppAccessToken(clientId: string, clientSecret: string): Promise<string> {
  const res = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: "client_credentials" }),
  });
  if (!res.ok) throw new Error("Failed to get app access token: " + (await res.text()));
  return (await res.json()).access_token;
}

export async function helix(path: string, accessToken: string, clientId: string, init?: RequestInit) {
  return fetch(`https://api.twitch.tv/helix${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Client-Id": clientId,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
}

export async function sendChatMessage(ctx: ActionCtx, sender: Connection, broadcasterId: string, message: string) {
  const { clientId, accessToken } = await getUserAccessToken(ctx, sender);
  const res = await helix("/chat/messages", accessToken, clientId, {
    method: "POST",
    body: JSON.stringify({ broadcaster_id: broadcasterId, sender_id: sender.twitchUserId, message }),
  });
  if (!res.ok) {
    console.error("Failed to send chat message:", await res.text());
    return false;
  }
  return true;
}

/** The connection that sends bot messages: config.sendConnectionId if set, else the primary. */
export async function getSendConnection(ctx: ActionCtx, userId: Id<"users">, config: any, primary: Connection) {
  if (config?.sendConnectionId) {
    const conn = await ctx.runQuery(internal.twitchConnections.getById, { userId, id: String(config.sendConnectionId) });
    if (conn) return conn;
  }
  return primary;
}

async function deleteSubscription(appToken: string, clientId: string, id: string) {
  const res = await helix(`/eventsub/subscriptions?id=${encodeURIComponent(id)}`, appToken, clientId, { method: "DELETE" });
  await res.text();
}

async function createWebhookSubscription(
  appToken: string, clientId: string, type: string, condition: Record<string, string>, callback: string, secret: string,
): Promise<string> {
  const res = await helix("/eventsub/subscriptions", appToken, clientId, {
    method: "POST",
    body: JSON.stringify({ type, version: "1", condition, transport: { method: "webhook", callback, secret } }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || `Failed to create EventSub subscription: ${type}`);
  return data.data?.[0]?.id;
}

function existingSubscriptionIds(config: any): string[] {
  const ids: string[] = [...(config?.eventsubSubscriptionIds ?? [])];
  if (config?.eventsubSubscriptionId && !ids.includes(config.eventsubSubscriptionId)) ids.push(config.eventsubSubscriptionId);
  return ids.filter(Boolean);
}

/**
 * Start or stop a bot widget: (re)creates or deletes the EventSub webhook subscriptions
 * that deliver chat messages and stream online/offline events to /twitch-bot-webhook.
 */
export type BotRunResult = { status: "started" | "stopped"; subscriptionId?: string };

export async function setBotRunning(ctx: ActionCtx, widget: Doc<"widgets">, start: boolean): Promise<BotRunResult> {
  const primary: Connection | null = await ctx.runQuery(internal.twitchConnections.getByLabel, { userId: widget.userId, label: "primary" });
  if (!primary || !primary.twitchUserId) {
    throw new Error("No primary Twitch connection found. Please connect your Twitch account in Settings.");
  }
  const { clientId, clientSecret } = await decryptCredentials(primary);
  const appToken = await getAppAccessToken(clientId, clientSecret);
  const config = widget.config ?? {};

  await Promise.all(existingSubscriptionIds(config).map((id) => deleteSubscription(appToken, clientId, id)));

  const reset = { streamChatCounts: {}, streamSessionId: null };
  if (!start) {
    await ctx.runMutation(internal.widgets.patchConfig, {
      id: widget._id,
      patch: { ...reset, webhookSecret: null, eventsubSubscriptionId: null, eventsubSubscriptionIds: [], botActive: false },
    });
    return { status: "stopped" };
  }

  // Store the secret before creating subscriptions: Twitch sends the verification
  // challenge right away and the webhook needs the secret to check its signature.
  const webhookSecret = randomHex(32);
  await ctx.runMutation(internal.widgets.patchConfig, { id: widget._id, patch: { webhookSecret } });

  const callback = `${process.env.CONVEX_SITE_URL}/twitch-bot-webhook?widget_id=${widget._id}`;
  const b: string = primary.twitchUserId;
  const [chatSubId, onlineSubId, offlineSubId]: string[] = await Promise.all([
    createWebhookSubscription(appToken, clientId, "channel.chat.message", { broadcaster_user_id: b, user_id: b }, callback, webhookSecret),
    createWebhookSubscription(appToken, clientId, "stream.online", { broadcaster_user_id: b }, callback, webhookSecret),
    createWebhookSubscription(appToken, clientId, "stream.offline", { broadcaster_user_id: b }, callback, webhookSecret),
  ]);
  await ctx.runMutation(internal.widgets.patchConfig, {
    id: widget._id,
    patch: {
      ...reset,
      eventsubSubscriptionIds: [chatSubId, onlineSubId, offlineSubId],
      eventsubSubscriptionId: chatSubId,
      botActive: true,
    },
  });
  return { status: "started", subscriptionId: chatSubId };
}
