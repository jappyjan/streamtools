import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";

export default defineSchema({
  ...authTables,

  // Same as authTables.users, plus `legacyId` = the user's Supabase auth.users id.
  users: defineTable({
    name: v.optional(v.string()),
    image: v.optional(v.string()),
    email: v.optional(v.string()),
    emailVerificationTime: v.optional(v.number()),
    phone: v.optional(v.string()),
    phoneVerificationTime: v.optional(v.number()),
    isAnonymous: v.optional(v.boolean()),
    legacyId: v.optional(v.string()),
  })
    .index("email", ["email"])
    .index("phone", ["phone"])
    .index("by_legacyId", ["legacyId"]),

  widgets: defineTable({
    userId: v.id("users"),
    name: v.string(),
    type: v.string(),
    config: v.any(),
    createdAt: v.number(),
    updatedAt: v.number(),
    // Mirrors config.webhookControlSecret so the OBS control webhook can look it up.
    controlSecret: v.optional(v.string()),
    // Supabase widget UUID, so old overlay URLs (/overlay/<uuid>) keep working.
    legacyId: v.optional(v.string()),
  })
    .index("by_user", ["userId"])
    .index("by_type", ["type"])
    .index("by_controlSecret", ["controlSecret"])
    .index("by_legacyId", ["legacyId"]),

  // Client credentials and OAuth tokens are AES-GCM encrypted with TOKEN_ENCRYPTION_KEY.
  twitchConnections: defineTable({
    userId: v.id("users"),
    label: v.string(),
    twitchUserId: v.optional(v.string()),
    twitchUsername: v.optional(v.string()),
    clientId: v.string(),
    clientSecret: v.string(),
    accessToken: v.optional(v.string()),
    refreshToken: v.optional(v.string()),
    tokenExpiresAt: v.optional(v.number()),
    legacyId: v.optional(v.string()),
  })
    .index("by_user_label", ["userId", "label"])
    .index("by_legacyId", ["legacyId"]),

  userSettings: defineTable({
    userId: v.id("users"),
    twitchUsername: v.optional(v.string()),
  }).index("by_user", ["userId"]),

  files: defineTable({
    userId: v.id("users"),
    storageId: v.id("_storage"),
    url: v.string(),
    legacyPath: v.optional(v.string()), // "<bucket>/<path>" in Supabase storage
  })
    .index("by_url", ["url"])
    .index("by_legacyPath", ["legacyPath"]),

  // "Test on Overlay" button in the alerts editor (replaces a Supabase broadcast channel).
  testAlerts: defineTable({
    widgetId: v.id("widgets"),
    payload: v.any(),
  }).index("by_widget", ["widgetId"]),
});
