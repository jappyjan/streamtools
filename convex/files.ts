import { mutation } from "./_generated/server";
import { v, ConvexError } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    if (!(await getAuthUserId(ctx))) throw new ConvexError("Not signed in");
    return await ctx.storage.generateUploadUrl();
  },
});

/** Call after uploading to the URL from generateUploadUrl. Returns the public URL. */
export const saveUpload = mutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, { storageId }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Not signed in");
    const url = await ctx.storage.getUrl(storageId);
    if (!url) throw new ConvexError("Upload not found");
    await ctx.db.insert("files", { userId, storageId, url });
    return url;
  },
});

export const removeByUrl = mutation({
  args: { url: v.string() },
  handler: async (ctx, { url }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new ConvexError("Not signed in");
    const file = await ctx.db.query("files").withIndex("by_url", (q) => q.eq("url", url)).first();
    if (!file || file.userId !== userId) return;
    await ctx.storage.delete(file.storageId);
    await ctx.db.delete(file._id);
  },
});
