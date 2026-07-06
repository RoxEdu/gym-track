"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import ProtectedRoute from "@/components/ProtectedRoute";
import AppShell from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChevronLeft, Plus, X, Search, Minus, Loader2, Dumbbell } from "lucide-react";

function CustomWorkoutInner() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<any[]>([]); // { exercise, target_sets, rep_range }
  const [showPicker, setShowPicker] = useState(false);
  const [saving, setSaving] = useState(false);

  const addExercise = (ex: any) => {
    if (picked.some((p) => p.exercise.id === ex.id)) {
      setShowPicker(false);
      return;
    }
    setPicked((prev) => [...prev, { exercise: ex, target_sets: 3, rep_range: [8, 12] }]);
    setShowPicker(false);
  };

  const removeExercise = (id: string) => setPicked((prev) => prev.filter((p) => p.exercise.id !== id));
  const setSets = (id: string, delta: number) =>
    setPicked((prev) => prev.map((p) => (p.exercise.id === id ? { ...p, target_sets: Math.max(1, p.target_sets + delta) } : p)));
  const setReps = (id: string, idx: number, val: number) =>
    setPicked((prev) => prev.map((p) => {
      if (p.exercise.id !== id) return p;
      const rr = [...p.rep_range];
      rr[idx] = Math.max(1, val || 1);
      return { ...p, rep_range: rr };
    }));

  const create = async () => {
    if (!picked.length) return;
    setSaving(true);
    try {
      const r = await api.post("/workouts/custom", {
        name: name.trim() || "Custom Workout",
        exercises: picked.map((p) => ({ exercise_id: p.exercise.id, target_sets: p.target_sets, rep_range: p.rep_range })),
      });
      const w = r.data.workout;
      await api.post(`/workouts/${w.id}/start`);
      router.push(`/workout/${w.id}`);
    } catch {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-5 py-6 space-y-5" data-testid="custom-workout-page">
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="sm" onClick={() => router.back()}><ChevronLeft size={16} /> Back</Button>
        <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">{picked.length} exercises</div>
      </div>

      <div>
        <div className="text-xs font-mono uppercase tracking-[0.4em] text-primary mb-1">/ custom workout</div>
        <h1 className="font-display text-3xl font-bold">Build your session</h1>
      </div>

      <div>
        <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-1.5">Workout name</div>
        <Input value={name} onChange={(e: any) => setName(e.target.value)} placeholder="e.g. Chest & Arms Blast" className="bg-card border-border" data-testid="custom-name" />
      </div>

      <div className="space-y-2">
        {picked.length === 0 && (
          <div className="flex flex-col items-center gap-2 p-8 border-2 border-dashed border-border rounded-xl text-center">
            <Dumbbell size={22} className="text-muted-foreground" />
            <div className="text-xs text-muted-foreground font-mono">No exercises yet — add some below.</div>
          </div>
        )}
        {picked.map((p) => (
          <div key={p.exercise.id} className="bg-card border border-border rounded-xl p-3" data-testid={`custom-ex-${p.exercise.id}`}>
            <div className="flex items-center justify-between mb-2">
              <div>
                <div className="font-display text-base font-semibold">{p.exercise.name}</div>
                <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mt-0.5">{p.exercise.category} · {p.exercise.movement}</div>
              </div>
              <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-destructive" onClick={() => removeExercise(p.exercise.id)}><X size={16} /></Button>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono">
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">sets</span>
                <button onClick={() => setSets(p.exercise.id, -1)} className="w-7 h-7 rounded border border-border flex items-center justify-center hover:border-primary"><Minus size={12} /></button>
                <span className="w-5 text-center">{p.target_sets}</span>
                <button onClick={() => setSets(p.exercise.id, 1)} className="w-7 h-7 rounded border border-border flex items-center justify-center hover:border-primary"><Plus size={12} /></button>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-muted-foreground">reps</span>
                <input type="number" value={p.rep_range[0]} onChange={(e) => setReps(p.exercise.id, 0, parseInt(e.target.value))} className="w-12 bg-background border border-border rounded px-1.5 py-1 text-center font-mono" />
                <span className="text-muted-foreground">–</span>
                <input type="number" value={p.rep_range[1]} onChange={(e) => setReps(p.exercise.id, 1, parseInt(e.target.value))} className="w-12 bg-background border border-border rounded px-1.5 py-1 text-center font-mono" />
              </div>
            </div>
          </div>
        ))}

        <button onClick={() => setShowPicker(true)} className="w-full border border-dashed border-border rounded-xl py-4 text-sm font-mono text-muted-foreground hover:border-primary/50 hover:text-primary transition-colors flex items-center justify-center gap-2" data-testid="custom-add-btn">
          <Plus size={16} /> Add exercise
        </button>
      </div>

      <Button onClick={create} disabled={!picked.length || saving} className="w-full bg-primary text-primary-foreground hover:bg-primary/90 py-6 font-mono uppercase tracking-wider" data-testid="custom-create-btn">
        {saving ? <Loader2 size={16} className="animate-spin mr-2" /> : null}
        Create & start
      </Button>

      {showPicker && <ExercisePicker onSelect={addExercise} onClose={() => setShowPicker(false)} />}
    </div>
  );
}

function ExercisePicker({ onSelect, onClose }: any) {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    const tm = setTimeout(() => {
      api.get(`/exercises${search ? `?search=${encodeURIComponent(search)}` : ""}`)
        .then((r) => setResults(r.data || []))
        .finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(tm);
  }, [search]);

  return (
    <div className="fixed inset-0 z-50 bg-background/90 backdrop-blur-sm flex items-end justify-center" data-testid="exercise-picker">
      <div className="bg-card border border-border rounded-t-2xl w-full max-w-2xl max-h-[80vh] flex flex-col">
        <div className="p-4 flex items-center gap-3 border-b border-border">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={15} />
            <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search exercises..." className="w-full bg-background border border-border rounded-lg pl-9 pr-3 py-2 text-sm font-mono outline-none focus:border-primary" data-testid="exercise-search" />
          </div>
          <Button variant="ghost" onClick={onClose} data-testid="exercise-picker-close">Cancel</Button>
        </div>
        <div className="overflow-y-auto flex-1">
          {loading && <div className="px-4 py-3 text-sm font-mono text-muted-foreground">searching...</div>}
          {!loading && results.length === 0 && <div className="px-4 py-6 text-center text-sm text-muted-foreground font-mono">No exercises found</div>}
          {results.map((ex) => (
            <button key={ex.id} onClick={() => onSelect(ex)} className="w-full text-left px-4 py-3 hover:bg-secondary/50 border-b border-border transition-colors" data-testid={`pick-exercise-${ex.id}`}>
              <div className="font-display text-sm font-semibold">{ex.name}</div>
              <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mt-0.5">{ex.category} · {ex.movement}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function CustomWorkoutPage() {
  return (
    <ProtectedRoute>
      <AppShell>
        <CustomWorkoutInner />
      </AppShell>
    </ProtectedRoute>
  );
}
