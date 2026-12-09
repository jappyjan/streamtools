/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as bot from "../bot.js";
import type * as crons from "../crons.js";
import type * as files from "../files.js";
import type * as http from "../http.js";
import type * as lib_botRules from "../lib/botRules.js";
import type * as lib_crypto from "../lib/crypto.js";
import type * as lib_twitch from "../lib/twitch.js";
import type * as lib_widgets from "../lib/widgets.js";
import type * as migration from "../migration.js";
import type * as testAlerts from "../testAlerts.js";
import type * as twitch from "../twitch.js";
import type * as twitchConnections from "../twitchConnections.js";
import type * as users from "../users.js";
import type * as widgets from "../widgets.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  bot: typeof bot;
  crons: typeof crons;
  files: typeof files;
  http: typeof http;
  "lib/botRules": typeof lib_botRules;
  "lib/crypto": typeof lib_crypto;
  "lib/twitch": typeof lib_twitch;
  "lib/widgets": typeof lib_widgets;
  migration: typeof migration;
  testAlerts: typeof testAlerts;
  twitch: typeof twitch;
  twitchConnections: typeof twitchConnections;
  users: typeof users;
  widgets: typeof widgets;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
