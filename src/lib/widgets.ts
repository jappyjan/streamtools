import { api } from "@convex/_generated/api";
import { convex } from "./convex";

// Thin wrappers that keep the `{ data, error }` shape the pages used with Supabase.

export async function fetchOwnWidget(id: string) {
  try {
    const data = await convex.query(api.widgets.get, { id });
    return data ? { data, error: null } : { data: null, error: new Error("Widget not found") };
  } catch (error) {
    return { data: null, error };
  }
}

export async function updateWidget(id: string, updates: { name?: string; config?: any; [key: string]: any }) {
  try {
    const args: { id: string; name?: string; config?: any } = { id };
    if (updates.name !== undefined) args.name = updates.name;
    if (updates.config !== undefined) args.config = updates.config;
    await convex.mutation(api.widgets.update, args);
    return { error: null };
  } catch (error) {
    return { error };
  }
}
