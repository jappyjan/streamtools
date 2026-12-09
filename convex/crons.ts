import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Interval and scheduled bot messages.
crons.interval("bot timed messages", { minutes: 1 }, internal.bot.sendTimedMessages, {});

export default crons;
