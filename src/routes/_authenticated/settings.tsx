import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { deleteAccount } from "@/lib/scans.functions";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/settings")({
  component: SettingsPage,
});

function SettingsPage() {
  const { user, session, profile } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const onConfirm = async () => {
    if (!session?.access_token) return;
    setBusy(true);
    try {
      await deleteAccount({
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      await supabase.auth.signOut();
      toast.success("Account deleted");
      setOpen(false);
      router.navigate({ to: "/auth", search: { mode: "signin" } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete account");
    } finally {
      setBusy(false);
    }
  };

  const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(" ");

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">Manage your account.</p>
      </div>

      <div className="rounded-2xl border border-border bg-card p-6 shadow-card">
        <h2 className="text-lg font-semibold">Profile</h2>
        <dl className="mt-4 grid grid-cols-[120px_1fr] gap-y-2 text-sm">
          <dt className="text-muted-foreground">Name</dt>
          <dd>{fullName || "—"}</dd>
          <dt className="text-muted-foreground">Email</dt>
          <dd>{user?.email ?? "—"}</dd>
          <dt className="text-muted-foreground">User ID</dt>
          <dd className="break-all font-mono text-xs">{user?.id ?? "—"}</dd>
        </dl>
      </div>

      <div className="mt-6 rounded-2xl border border-destructive/40 bg-destructive/5 p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 text-destructive" />
          <div className="flex-1">
            <h2 className="text-lg font-semibold text-destructive">Danger zone</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Permanently delete your account and every scan you own. This action cannot be undone.
            </p>
            <Button
              variant="destructive"
              className="mt-4"
              onClick={() => setOpen(true)}
            >
              <Trash2 className="mr-2 h-4 w-4" /> Delete account
            </Button>
          </div>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
            <DialogDescription>
              This will permanently remove your account, every scan you've run, and any related
              data. You will be signed out and redirected to the login page.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={onConfirm} disabled={busy}>
              {busy ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Deleting…
                </>
              ) : (
                "Yes, delete my account"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
