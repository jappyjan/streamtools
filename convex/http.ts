import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { auth } from "./auth";
import { hmacSha256Hex } from "./lib/crypto";
import { getSendConnection, sendChatMessage, setBotRunning } from "./lib/twitch";

const http = httpRouter();
auth.addHttpRoutes(http);

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

/** Twitch EventSub webhook for bot widgets (was the twitch-bot-webhook edge function). */
http.route({
  path: "/twitch-bot-webhook",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const widgetId = new URL(req.url).searchParams.get("widget_id");
    if (!widgetId) return new Response("Missing widget_id", { status: 400 });
    const widget = await ctx.runQuery(internal.widgets.getInternal, { id: widgetId });
    if (!widget) return new Response("Widget not found", { status: 404 });
    const secret = widget.config?.webhookSecret;
    if (!secret) return new Response("No webhook secret configured", { status: 400 });

    const body = await req.text();
    const msgId = req.headers.get("Twitch-Eventsub-Message-Id") ?? "";
    const timestamp = req.headers.get("Twitch-Eventsub-Message-Timestamp") ?? "";
    const signature = req.headers.get("Twitch-Eventsub-Message-Signature") ?? "";
    const expected = "sha256=" + (await hmacSha256Hex(secret, msgId + timestamp + body));
    if (expected !== signature) return new Response("Invalid signature", { status: 403 });
    if (Math.abs(Date.now() - new Date(timestamp).getTime()) > 10 * 60 * 1000) {
      return new Response("Stale message", { status: 400 });
    }

    const payload = JSON.parse(body);
    const messageType = req.headers.get("Twitch-Eventsub-Message-Type");

    if (messageType === "webhook_callback_verification") {
      return new Response(payload.challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
    }
    if (messageType === "revocation") {
      console.log("Subscription revoked:", payload.subscription?.type);
      await ctx.runMutation(internal.widgets.patchConfig, {
        id: widget._id,
        patch: { botActive: false, eventsubSubscriptionId: null, eventsubSubscriptionIds: [] },
      });
      return new Response("OK");
    }
    if (messageType !== "notification" || !payload.event) return new Response("OK");

    const type = payload.subscription?.type;
    const event = payload.event;
    if (type === "stream.online" || type === "stream.offline") {
      await ctx.runMutation(internal.bot.setStreamOnline, { widgetId: widget._id, online: type === "stream.online", sessionId: event.id });
      return new Response("OK");
    }
    if (type === "channel.chat.message") {
      // Ignore the bot's own messages.
      const primary = await ctx.runQuery(internal.twitchConnections.getByLabel, { userId: widget.userId, label: "primary" });
      const sender = primary ? await getSendConnection(ctx, widget.userId, widget.config, primary) : null;
      const senderTwitchId = sender?.twitchUserId ?? event.broadcaster_user_id;
      if (event.chatter_user_id === senderTwitchId) return new Response("OK");

      const messages = await ctx.runMutation(internal.bot.recordChatMessage, {
        widgetId: widget._id,
        chatterId: String(event.chatter_user_id),
        username: event.chatter_user_name || event.chatter_user_login || "",
        message: event.message?.text ?? "",
      });
      // Reply asynchronously so Twitch gets its 2xx quickly.
      if (messages.length) await ctx.scheduler.runAfter(0, internal.bot.sendMessages, { widgetId: widget._id, messages });
    }
    return new Response("OK");
  }),
});

/** Start/stop/toggle a bot from OBS (was the twitch-bot-control edge function). */
http.route({
  path: "/twitch-bot-control",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }
    const { secret, action, scene } = body ?? {};
    if (!secret || typeof secret !== "string") return json({ error: "Missing or invalid secret" }, 400);
    if (!["start", "stop", "toggle"].includes(action)) {
      return json({ error: 'Invalid action. Use "start", "stop", or "toggle".' }, 400);
    }
    const widget = await ctx.runQuery(internal.widgets.getByControlSecret, { secret });
    if (!widget || widget.type !== "bot") return json({ error: "Invalid secret" }, 403);

    const config = widget.config ?? {};
    const active = !!config.botActive;
    const shouldStart = action === "toggle" ? !active : action === "start";
    if (shouldStart === active) return json({ status: active ? "started" : "stopped", scene: scene ?? null, changed: false });

    try {
      const primary = await ctx.runQuery(internal.twitchConnections.getByLabel, { userId: widget.userId, label: "primary" });
      const sendGreeting = async (msg?: string) => {
        if (!msg || !primary?.twitchUserId) return;
        const sender = await getSendConnection(ctx, widget.userId, config, primary);
        await sendChatMessage(ctx, sender, primary.twitchUserId, msg);
      };
      if (!shouldStart) await sendGreeting(config.webhookGoodbyeMessage);
      await setBotRunning(ctx, widget, shouldStart);
      if (shouldStart) await sendGreeting(config.webhookWelcomeMessage);
      return json({ status: shouldStart ? "started" : "stopped", scene: scene ?? null, changed: true });
    } catch (e: any) {
      console.error("Bot control error:", e);
      return json({ error: e.message ?? String(e) }, 400);
    }
  }),
});

http.route({
  path: "/twitch-bot-control",
  method: "OPTIONS",
  handler: httpAction(async () => new Response(null, { headers: cors })),
});

export default http;
