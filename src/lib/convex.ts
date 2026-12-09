import { ConvexReactClient } from "convex/react";

const url = import.meta.env.VITE_CONVEX_URL as string | undefined;
if (!url) throw new Error("VITE_CONVEX_URL is not set. Run `npx convex dev` to create .env.local.");

export const convex = new ConvexReactClient(url);

/** Base URL of the Convex HTTP routes (convex/http.ts): *.convex.cloud -> *.convex.site, local :3210 -> :3211. */
export const convexSiteUrl: string =
  (import.meta.env.VITE_CONVEX_SITE_URL as string | undefined) ??
  url.replace(/\.convex\.cloud\/?$/, ".convex.site").replace(/:3210\/?$/, ":3211");

/** Human-readable message from a Convex function error. */
export function errorMessage(err: unknown, fallback = "Something went wrong"): string {
  const e = err as any;
  if (typeof e?.data === "string") return e.data;
  if (typeof e?.data?.message === "string") return e.data.message;
  if (typeof e?.message === "string") {
    // Strip Convex's "[CONVEX A(...)] [Request ID: ...] Server Error\nUncaught ..." wrapper.
    const m = e.message.match(/Uncaught (?:ConvexError|Error): ([^\n]+)/);
    return m ? m[1] : e.message;
  }
  return fallback;
}
