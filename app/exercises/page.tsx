"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useCachedApi, writeCache, readCache } from "@/lib/clientCache";
import ProtectedRoute from "@/components/ProtectedRoute";
import AppShell from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, Plus, Loader2, X, Sparkles } from "lucide-react";
import { toast } from "sonner";

const CATEGORIES = ["all", "chest", "back", "shoulders", "arms", "legs", "core"];
const EXERCISES_KEY = "exercises:all";

function ExercisesInner() {
  // Full list is cached and revalidated in the background, so the Library shows
  // instantly on revisit and filtering/search happen client-side (no round-trip).
  const { data: all, loading } = useCachedApi<any[]>(EXERCISES_KEY, "/exercises");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const router = useRouter();

  const items = useMemo(() => {
    let list = all || [];
    if (filter !== "all") list = list.filter((e) => e.category === filter);
    const q = search.trim().toLowerCase();
    if (q) list = list.filter((e) => e.name.toLowerCase().includes(q));
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [all, filter, search]);

  const firstLoad = loading && !all;

  const onCreated = (exercise: any) => {
    // Optimistically add to the cached list so it appears immediately everywhere.
    const current: any[] = readCache(EXERCISES_KEY) || all || [];
    if (!current.some((e) => e.id === exercise.id)) {
      writeCache(EXERCISES_KEY, [...current, exercise]);
    }
    setShowAdd(false);
    router.push(`/exercises/${exercise.id}`);
  };

  return (
    <div className="max-w-2xl mx-auto px-5 py-6" data-testid="exercises-page">
      <div className="flex items-center justify-between mb-1">
        <div className="text-xs font-mono uppercase tracking-[0.4em] text-primary">/ library</div>
        <button onClick={() => setShowAdd(true)} className="flex items-center gap-1 text-xs font-mono text-primary hover:text-primary/80 transition-colors" data-testid="add-exercise-open">
          <Plus size={14} /> Add exercise
        </button>
      </div>
      <h1 className="font-display text-3xl font-bold mb-4">Exercises</h1>
      <div className="relative mb-3">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
        <Input data-testid="exercise-search" placeholder="Search exercises..." value={search} onChange={(e: any) => setSearch(e.target.value)} className="pl-9 bg-card border-border" />
      </div>
      <div className="flex gap-2 overflow-x-auto pb-2 mb-3 -mx-5 px-5">
        {CATEGORIES.map((c) => (
          <button key={c} data-testid={`filter-${c}`} onClick={() => setFilter(c)} className={`px-3 py-1.5 rounded-full text-[11px] font-mono uppercase tracking-wider whitespace-nowrap border ${filter === c ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground"}`}>{c}</button>
        ))}
      </div>

      <div className="space-y-1.5">
        {firstLoad ? (
          Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="w-full p-3 bg-card border border-border rounded-md animate-pulse" data-testid="exercise-skeleton">
              <div className="h-4 w-1/2 bg-secondary rounded" />
              <div className="h-2.5 w-1/3 bg-secondary/60 rounded mt-2" />
            </div>
          ))
        ) : items.length > 0 ? (
          items.map((e) => (
            <button key={e.id} onClick={() => router.push(`/exercises/${e.id}`)} data-testid={`exercise-item-${e.id}`} className="w-full text-left p-3 bg-card border border-border rounded-md hover:border-primary/50 transition-colors flex items-center justify-between">
              <div>
                <div className="font-display text-base font-semibold">{e.name}</div>
                <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mt-0.5">{e.category} • {e.equipment} • {e.movement}</div>
              </div>
              <div className="text-xs font-mono text-muted-foreground">→</div>
            </button>
          ))
        ) : (
          <div className="text-center py-12" data-testid="exercises-empty">
            <div className="text-muted-foreground text-sm font-mono">no exercises found</div>
            {search.trim() && (
              <Button onClick={() => setShowAdd(true)} className="mt-4" variant="outline" data-testid="add-from-empty">
                <Plus size={14} className="mr-1" /> Add &quot;{search.trim()}&quot;
              </Button>
            )}
          </div>
        )}
      </div>

      {showAdd && <AddExerciseModal initialName={search.trim()} onClose={() => setShowAdd(false)} onCreated={onCreated} />}
    </div>
  );
}

function AddExerciseModal({ initialName, onClose, onCreated }: { initialName: string; onClose: () => void; onCreated: (ex: any) => void }) {
  const [name, setName] = useState(initialName);
  const [youtube, setYoutube] = useState("");
  const [saving, setSaving] = useState(false);

  const create = async () => {
    if (name.trim().length < 2) { toast.error("Enter an exercise name"); return; }
    setSaving(true);
    try {
      const r = await api.post("/exercises", { name: name.trim(), youtube_url: youtube.trim() || undefined });
      if (r.data.existed) toast.info(`"${r.data.exercise.name}" already exists`);
      else toast.success(`Added "${r.data.exercise.name}"`);
      onCreated(r.data.exercise);
    } catch {
      toast.error("Couldn't add that exercise");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-4" onClick={onClose} data-testid="add-exercise-modal">
      <div className="bg-card border border-border rounded-xl w-full max-w-sm p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold">Add exercise</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground" data-testid="add-exercise-close"><X size={18} /></button>
        </div>
        <p className="text-xs text-muted-foreground -mt-2">Saved permanently to your library. We&apos;ll auto-detect the muscles worked and find a how-to video.</p>

        <div>
          <label className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">Exercise name</label>
          <Input autoFocus value={name} onChange={(e: any) => setName(e.target.value)} placeholder="e.g. Spider Curl" className="mt-1 bg-background border-border" data-testid="add-exercise-name" onKeyDown={(e: any) => { if (e.key === "Enter") create(); }} />
        </div>

        <div>
          <label className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">YouTube link <span className="opacity-60">(optional)</span></label>
          <Input value={youtube} onChange={(e: any) => setYoutube(e.target.value)} placeholder="Paste a link, or leave blank to auto-find" className="mt-1 bg-background border-border" data-testid="add-exercise-youtube" />
        </div>

        <Button onClick={create} disabled={saving} className="w-full bg-primary text-primary-foreground hover:bg-primary/90 py-5 font-mono uppercase tracking-wider" data-testid="add-exercise-submit">
          {saving ? <><Loader2 size={16} className="animate-spin mr-2" /> Adding…</> : <><Sparkles size={16} className="mr-2" /> Add to library</>}
        </Button>
      </div>
    </div>
  );
}

export default function ExercisesPage() {
  return (
    <ProtectedRoute>
      <AppShell>
        <ExercisesInner />
      </AppShell>
    </ProtectedRoute>
  );
}
