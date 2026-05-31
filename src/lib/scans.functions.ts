import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const listScans = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data, error } = await supabase
      .from("scans")
      .select("id, url, status, depth, summary, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (error) {
      throw new Error(error.message);
    }

    return data ?? [];
  });

export const getScan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ scan_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: scan, error } = await supabase
      .from("scans")
      .select("*")
      .eq("id", data.scan_id)
      .eq("user_id", userId)
      .single();

    if (error || !scan) {
      throw new Error(error?.message || "Scan not found");
    }

    return scan;
  });

export const createScanRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        url: z.string().min(3).max(500),
        depth: z.string().min(1).max(20),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: scan, error } = await supabase
      .from("scans")
      .insert({
        user_id: userId,
        url: data.url,
        depth: data.depth,
        status: "pending",
      })
      .select("id")
      .single();

    if (error || !scan) {
      throw new Error(error?.message || "Failed to create scan");
    }

    return scan;
  });

export const markScanFailed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        scan_id: z.string().uuid(),
        error: z.string().min(1).max(1000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("scans")
      .update({
        status: "failed",
        error: data.error,
      })
      .eq("id", data.scan_id)
      .eq("user_id", userId);

    if (error) {
      throw new Error(error.message);
    }

    return { ok: true };
  });

export const deleteScan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ scan_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("scans")
      .delete()
      .eq("id", data.scan_id)
      .eq("user_id", userId);

    if (error) {
      throw new Error(error.message);
    }

    return { ok: true };
  });

export const deleteAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;

    // 1. Delete all scans owned by user (service role bypasses RLS).
    const { error: scansError } = await supabaseAdmin
      .from("scans")
      .delete()
      .eq("user_id", userId);
    if (scansError) {
      throw new Error(`Failed to delete scans: ${scansError.message}`);
    }

    // 2. Delete profile row (will also cascade when auth user is removed, but be explicit).
    await (supabaseAdmin.from("users" as never) as any).delete().eq("id", userId);

    // 3. Delete the auth user itself.
    const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (authError) {
      throw new Error(`Failed to delete account: ${authError.message}`);
    }

    return { ok: true };
  });
