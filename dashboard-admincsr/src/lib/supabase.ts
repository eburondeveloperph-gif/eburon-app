import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let _client: SupabaseClient | null = null;

/**
 * Returns true when both Supabase env vars are set.
 * Backup operations silently skip when this returns false.
 */
export function isSupabaseEnabled(): boolean {
    return !!(
        process.env.NEXT_PUBLIC_SUPABASE_URL &&
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    );
}

/**
 * Singleton Supabase client. Returns `null` when credentials are missing so
 * callers can guard with a simple `if (!supabase) return;`.
 */
export function getSupabase(): SupabaseClient | null {
    if (!isSupabaseEnabled()) return null;

    if (!_client) {
        _client = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        );
    }

    return _client;
}
