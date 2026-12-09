#!/usr/bin/env node
// Sets the environment variables the Convex backend needs on the current deployment
// (whatever `npx convex env` targets: your dev deployment, or prod with --prod).
//
//   node scripts/setup-convex-env.mjs --site-url http://localhost:8080
//   node scripts/setup-convex-env.mjs --prod --site-url https://your-app.vercel.app
//
// Generates: JWT_PRIVATE_KEY + JWKS (Convex Auth signing keys) and TOKEN_ENCRYPTION_KEY
// (encrypts stored Twitch credentials). Existing values are kept unless you pass --force,
// because rotating them signs everyone out / makes stored Twitch tokens unreadable.
import { execFileSync } from "node:child_process";
import { generateKeyPairSync, randomBytes, createPublicKey } from "node:crypto";

const args = process.argv.slice(2);
const prod = args.includes("--prod");
const force = args.includes("--force");
const siteUrl = args[args.indexOf("--site-url") + 1];
if (!args.includes("--site-url") || !siteUrl) {
  console.error("Usage: node scripts/setup-convex-env.mjs [--prod] [--force] --site-url <frontend URL>");
  process.exit(1);
}

const convex = (...a) => execFileSync("npx", ["convex", ...a, ...(prod ? ["--prod"] : [])], { encoding: "utf8" });
const existing = new Set(convex("env", "list").split("\n").map((l) => l.split("=")[0]).filter(Boolean));
const set = (name, value) => {
  if (existing.has(name) && !force && name !== "SITE_URL") {
    console.log(`keep  ${name} (already set)`);
    return;
  }
  // `--` so values starting with "-" (PEM keys) are not parsed as flags.
  execFileSync("npx", ["convex", "env", "set", ...(prod ? ["--prod"] : []), "--", name, value], { stdio: ["ignore", "ignore", "inherit"] });
  console.log(`set   ${name}`);
};

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pkcs8 = privateKey.export({ type: "pkcs8", format: "pem" }).trimEnd().replace(/\n/g, " ");
const jwk = createPublicKey(privateKey).export({ format: "jwk" });

if (!existing.has("JWT_PRIVATE_KEY") || !existing.has("JWKS") || force) {
  existing.delete("JWT_PRIVATE_KEY");
  existing.delete("JWKS");
}
set("JWT_PRIVATE_KEY", pkcs8);
set("JWKS", JSON.stringify({ keys: [{ use: "sig", ...jwk }] }));
set("TOKEN_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
set("SITE_URL", siteUrl.replace(/\/$/, ""));
