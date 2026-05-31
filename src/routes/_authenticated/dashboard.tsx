import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useState, type FormEvent } from "react";
import { Plus, Loader2, AlertCircle, CheckCircle2, Clock, Globe, ArrowRight, Trash2 } from "lucide-react";
import { z } from "zod";
import { startScan } from "@/lib/api";
import { createScanRecord, deleteScan, listScans, markScanFailed } from "@/lib/scans.functions";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: Dashboard,
});

type Scan = {
  id: string;
  url: string;
  status: string;
  depth: string | null;
  summary: {
    headline?: string;
    total?: number;
    risk_score?: number;
    critical?: number;
    high?: number;
  } | null;
  created_at: string;
};

const urlSchema = z
  .string()
  .min(3)
  .max(500)
  .refine(
    (v) => /^https?:\/\//i.test(v) || /^git@|\.git$/i.test(v) || /^[\w-]+\/[\w.-]+$/.test(v),
    "Enter a URL or git repo (https://… or owner/repo)",
  );

function Dashboard() {
  const { user, session, loading: authLoading } = useAuth();
  const [scans, setScans] = useState<Scan[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [depth, setDepth] = useState("single");
  const [submitting, setSubmitting] = useState(false);

  const load = useEffectEvent(async () => {
    if (!session?.access_token) {
      if (!authLoading) {
        setScans([]);
        setLoadError(null);
        setLoading(false);
      }
      return;
    }

    try {
      const data = await listScans({
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      setScans(data as Scan[]);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Unable to load scans");
    } finally {
      setLoading(false);
    }
  });

  useEffect(() => {
    load();
  }, [authLoading, load, session?.access_token]);

  useEffect(() => {
    if (!session?.access_token) return;
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [load, session?.access_token]);

  const onCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !session) return;
    const parsed = urlSchema.safeParse(url.trim());
    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message);
      return;
    }
    setSubmitting(true);
    try {
      const data = await createScanRecord({
        data: { url: parsed.data, depth },
        headers: { Authorization: `Bearer ${session.access_token}` },
      });

      try {
        await startScan({
          scan_id: data.id,
          user_id: user.id,
          url: parsed.data,
          depth,
          access_token: session.access_token,
        });
        toast.success("Scan started");
      } catch (apiErr) {
        await markScanFailed({
          data: {
            scan_id: data.id,
            error: apiErr instanceof Error ? apiErr.message : "Scanner unreachable",
          },
          headers: { Authorization: `Bearer ${session.access_token}` },
        }).catch(() => undefined);
        toast.error(`Scanner unreachable: ${apiErr instanceof Error ? apiErr.message : "unknown"}`);
      }

      setOpen(false);
      setUrl("");
      load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create scan");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Scans</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Run real static-analysis scans and get AI-powered remediation.
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button className="shadow-glow">
              <Plus className="mr-2 h-4 w-4" /> New scan
            </Button>
          </DialogTrigger>
          <DialogContent>
            <form onSubmit={onCreate}>
              <DialogHeader>
                <DialogTitle>New scan</DialogTitle>
                <DialogDescription>Provide a URL or git repository to scan.</DialogDescription>
              </DialogHeader>
              <div className="my-6 space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="url">Target</Label>
                  <Input
                    id="url"
                    autoFocus
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://github.com/owner/repo or https://example.com"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Depth</Label>
                  <Select value={depth} onValueChange={setDepth}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="single">Single (fast)</SelectItem>
                      <SelectItem value="full">Full (thorough)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Starting…
                    </>
                  ) : (
                    "Start scan"
                  )}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {loadError && scans.length > 0 ? (
        <div className="mb-4 rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm text-warning-foreground">
          Could not refresh scans right now: {loadError}. Showing the last successful result.
        </div>
      ) : null}

      {loading ? (
        <div className="flex items-center justify-center py-24 text-muted-foreground">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading scans…
        </div>
      ) : loadError && scans.length === 0 ? (
        <LoadErrorState message={loadError} onRetry={load} />
      ) : scans.length === 0 ? (
        <EmptyState onNew={() => setOpen(true)} />
      ) : (
        <div className="grid gap-4">
          {scans.map((s) => (
            <ScanCard
              key={s.id}
              scan={s}
              onDeleted={(id) => setScans((prev) => prev.filter((x) => x.id !== id))}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function LoadErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-16 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-destructive/15 text-destructive">
        <AlertCircle className="h-6 w-6" />
      </div>
      <h3 className="mt-4 text-lg font-semibold">Could not load scans</h3>
      <p className="mt-1 text-sm text-muted-foreground">{message}</p>
      <Button className="mt-6" variant="outline" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

function EmptyState({ onNew }: { onNew: () => void }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-card/50 p-16 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Globe className="h-6 w-6" />
      </div>
      <h3 className="mt-4 text-lg font-semibold">No scans yet</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Create your first scan to see findings here.
      </p>
      <Button className="mt-6 shadow-glow" onClick={onNew}>
        <Plus className="mr-2 h-4 w-4" /> New scan
      </Button>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { icon: React.ReactNode; cls: string; label: string }> = {
    pending: {
      icon: <Clock className="h-3 w-3" />,
      cls: "bg-muted text-muted-foreground",
      label: "Pending",
    },
    scanning: {
      icon: <Loader2 className="h-3 w-3 animate-spin" />,
      cls: "bg-primary/15 text-primary",
      label: "Scanning",
    },
    completed: {
      icon: <CheckCircle2 className="h-3 w-3" />,
      cls: "bg-success/15 text-success",
      label: "Completed",
    },
    failed: {
      icon: <AlertCircle className="h-3 w-3" />,
      cls: "bg-destructive/15 text-destructive",
      label: "Failed",
    },
  };
  const v = map[status] ?? map.pending;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${v.cls}`}
    >
      {v.icon} {v.label}
    </span>
  );
}

function ScanCard({ scan, onDeleted }: { scan: Scan; onDeleted: (id: string) => void }) {
  const { session } = useAuth();
  const summary = scan.summary;
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const onDelete = async () => {
    if (!session?.access_token) return;
    setDeleting(true);
    try {
      await deleteScan({
        data: { scan_id: scan.id },
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      onDeleted(scan.id);
      toast.success("Scan deleted");
      setConfirmOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete scan");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="group relative flex items-center justify-between rounded-xl border border-border bg-card p-5 shadow-card transition hover:border-primary/50 hover:shadow-glow">
      <Link
        to="/scans/$scanId"
        params={{ scanId: scan.id }}
        className="flex min-w-0 flex-1 items-center justify-between"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3">
            <StatusBadge status={scan.status} />
            {summary?.risk_score !== undefined && (
              <Badge variant="outline">Risk {summary.risk_score}/100</Badge>
            )}
            {summary?.critical ? (
              <Badge className="bg-destructive text-destructive-foreground">
                {summary.critical} critical
              </Badge>
            ) : null}
            {summary?.high ? (
              <Badge className="bg-warning text-warning-foreground">{summary.high} high</Badge>
            ) : null}
          </div>
          <div className="mt-2 truncate font-mono text-sm">{scan.url}</div>
          {summary?.headline && (
            <p className="mt-1 truncate text-sm text-muted-foreground">{summary.headline}</p>
          )}
          <div className="mt-1 text-xs text-muted-foreground">
            {new Date(scan.created_at).toLocaleString()} · {scan.depth ?? "single"}
          </div>
        </div>
        <ArrowRight className="ml-4 h-5 w-5 text-muted-foreground transition group-hover:translate-x-1 group-hover:text-primary" />
      </Link>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Delete scan"
        className="ml-2 text-muted-foreground hover:text-destructive"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setConfirmOpen(true);
        }}
      >
        <Trash2 className="h-4 w-4" />
      </Button>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this scan?</DialogTitle>
            <DialogDescription>
              This permanently removes the scan and its findings. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={onDelete} disabled={deleting}>
              {deleting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Deleting…
                </>
              ) : (
                "Delete"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
