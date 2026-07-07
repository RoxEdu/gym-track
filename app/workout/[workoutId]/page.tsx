"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, logSetWithQueue } from "@/lib/api";
import ProtectedRoute from "@/components/ProtectedRoute";
import { Button } from "@/components/ui/button";
import NumPad from "@/components/NumPad";
import RestTimer from "@/components/RestTimer";
import { Check, ChevronLeft, Trash2, Youtube, Sparkles, Zap, AlertTriangle, MoreVertical, Plus, X, Repeat, Loader2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const SET_TYPE_META: any = {
  normal: { label: "Normal", badge: null, ring: "border-border" },
  warmup: { label: "Warmup", badge: "WU", ring: "border-muted-foreground/40" },
  dropset: { label: "Dropset", badge: "DROP", ring: "border-orange-400/60" },
  myo: { label: "Myo-rep", badge: "MYO", ring: "border-blue-400/60" },
  cluster: { label: "Cluster", badge: "CLUSTER", ring: "border-purple-400/60" },
};

function ActiveWorkoutInner() {
  const params = useParams();
  const workoutId = params.workoutId as string;
  const router = useRouter();
  const [workout, setWorkout] = useState<any>(null);
  const [sets, setSets] = useState<any[]>([]);
  const [recs, setRecs] = useState<any>({});
  const [readiness, setReadiness] = useState<any>({});
  const [plateauIds, setPlateauIds] = useState<string[]>([]);
  const [editing, setEditing] = useState<any>(null);
  const [showRest, setShowRest] = useState(0);
  const [showVideo, setShowVideo] = useState<any>(null);
  const [pendingType, setPendingType] = useState<any>({});
  const [showFinishConfirm, setShowFinishConfirm] = useState(false);
  const [showAddExercise, setShowAddExercise] = useState(false);
  const [swapping, setSwapping] = useState<any>(null);

  const load = useCallback(async () => {
    const [r1, r2] = await Promise.all([
      api.get(`/workouts/${workoutId}`),
      api.get(`/workouts/${workoutId}/recommendations`),
    ]);
    setWorkout(r1.data.workout);
    setSets(r1.data.sets);
    setRecs(r2.data.recommendations || {});
    setReadiness(r2.data.readiness || {});
    setPlateauIds(r2.data.plateau_exercise_ids || []);
  }, [workoutId]);
  useEffect(() => { load(); }, [load]);

  if (!workout) return <div className="p-6 font-mono">loading...</div>;

  const getSetsForEx = (wexId: string) => sets.filter((s) => s.workout_exercise_id === wexId).sort((a, b) => a.set_index - b.set_index);

  const buildSuggestion = (we: any) => {
    const exSets = getSetsForEx(we.id);
    if (exSets.length > 0) {
      const last = exSets[exSets.length - 1];
      return { weight: last.weight, reps: last.reps, rir: last.rir };
    }
    const r = recs[we.id];
    return r ? { weight: r.weight, reps: r.reps, rir: r.rir } : { weight: 0, reps: we.rep_range[0], rir: 2 };
  };

  const logSet = async (we: any, setIndex: number, weight: number, reps: number, rir = 0, set_type = "normal", seconds: any = null, sloppy_reps = 0) => {
    const r = await logSetWithQueue({
      workout_id: workout.id,
      workout_exercise_id: we.id,
      exercise_id: we.exercise_id,
      set_index: setIndex,
      weight, reps, rir, sloppy_reps, set_type, seconds, completed: true,
    });
    setSets((s) => [...s, r.data]);
    if (set_type !== "warmup") setShowRest(we.rest_seconds || 120);
  };

  const removeSet = async (id: string) => {
    await api.delete(`/sets/${id}`);
    setSets((s) => s.filter((x) => x.id !== id));
  };

  const updateSetField = async (s: any, field: string, value: any) => {
    const upd = { weight: s.weight, reps: s.reps, rir: s.rir, set_type: s.set_type, [field]: value };
    await api.put(`/sets/${s.id}`, upd);
    setSets((arr) => arr.map((x) => (x.id === s.id ? { ...x, [field]: value } : x)));
  };

  const removeExercise = async (weId: string) => {
    await api.delete(`/workouts/${workoutId}/exercises/${weId}`);
    setWorkout((w: any) => ({ ...w, exercises: w.exercises.filter((e: any) => e.id !== weId) }));
    setSets((s) => s.filter((set) => set.workout_exercise_id !== weId));
  };

  const addExercise = async (ex: any) => {
    const r = await api.post(`/workouts/${workoutId}/exercises`, { exercise_id: ex.id });
    setWorkout((w: any) => ({ ...w, exercises: [...w.exercises, r.data.workout_exercise] }));
    setShowAddExercise(false);
  };

  const swapExercise = async (we: any, exercise_id: string) => {
    const r = await api.post(`/workouts/${workoutId}/exercises/${we.id}/swap`, { exercise_id });
    const updated = r.data.workout_exercise;
    setWorkout((w: any) => ({ ...w, exercises: w.exercises.map((e: any) => (e.id === we.id ? updated : e)) }));
    setSwapping(null);
    // Refresh recommendations/readiness so they reflect the new exercise.
    load();
  };

  const finish = async () => {
    await api.post(`/workouts/${workoutId}/complete`);
    router.push("/today");
  };

  const completedCount = sets.filter((s) => s.completed && s.set_type !== "warmup").length;
  const totalTarget = workout.exercises.reduce((a: number, e: any) => a + e.target_sets, 0);

  return (
    <div className="max-w-2xl mx-auto px-4 py-4 pb-32" data-testid="active-workout">
      <div className="flex items-center justify-between mb-4">
        <Button variant="ghost" size="sm" onClick={() => router.push("/today")}><ChevronLeft size={16} /> Back</Button>
        <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">{completedCount} / {totalTarget} sets</div>
      </div>
      <h1 className="font-display text-3xl font-bold">{workout.name}</h1>

      <div className="mt-6 space-y-6">
        {workout.exercises.map((we: any) => {
          const exSets = getSetsForEx(we.id);
          const suggested = buildSuggestion(we);
          const rec = recs[we.id];
          const readyPct = Math.round((readiness[we.id] ?? 1) * 100);
          const isPlateau = plateauIds.includes(we.id);
          return (
            <div key={we.id} className="bg-card border border-border rounded-xl p-4" data-testid={`exercise-${we.id}`}>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <div className="font-display text-xl font-semibold">{we.exercise_name}</div>
                    {isPlateau && (
                      <span className="text-[9px] font-mono uppercase tracking-widest px-1.5 py-0.5 rounded border border-orange-400/50 text-orange-400 flex items-center gap-1" data-testid={`plateau-${we.id}`}>
                        <AlertTriangle size={10} /> plateau
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mt-0.5">target {we.target_sets} × {we.rep_range[0]}-{we.rep_range[1]} • rest {we.rest_seconds}s</div>
                </div>
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="icon" onClick={() => setShowVideo(we.exercise_id)} data-testid={`video-btn-${we.id}`}><Youtube size={18} /></Button>
                  <Button variant="ghost" size="icon" onClick={() => setSwapping(we)} className="text-muted-foreground hover:text-primary" title="Swap for a similar exercise" data-testid={`swap-exercise-${we.id}`}><Repeat size={16} /></Button>
                  <Button variant="ghost" size="icon" onClick={() => removeExercise(we.id)} className="text-muted-foreground hover:text-destructive" data-testid={`remove-exercise-${we.id}`}><X size={16} /></Button>
                </div>
              </div>

              <div className="flex items-center gap-2 mb-3 text-[10px] font-mono">
                {rec && (
                  <span className="px-2 py-1 rounded bg-primary/10 text-primary border border-primary/30 flex items-center gap-1" data-testid={`rec-${we.id}`}>
                    <Sparkles size={10} /> rec {rec.weight}kg × {rec.reps} <span className="text-primary/70 ml-1">({rec.source.replace("_", " ")})</span>
                  </span>
                )}
                <span className={`px-2 py-1 rounded border flex items-center gap-1 ${readyPct < 60 ? "border-orange-400/50 text-orange-400" : "border-border text-muted-foreground"}`} data-testid={`ready-${we.id}`}>
                  <Zap size={10} /> ready {readyPct}%
                </span>
              </div>

              <div className="space-y-1.5">
                {Array.from({ length: Math.max(we.target_sets, exSets.length + 1) }).map((_, i) => {
                  const s = exSets[i];
                  const setKey = `${we.id}-${i}`;
                  const currentType = s?.set_type || pendingType[setKey] || "normal";
                  return (
                    <SetRow
                      key={i}
                      setIndex={i}
                      set={s}
                      suggested={suggested}
                      setType={currentType}
                      onChangeType={(nt: string) => {
                        if (s) updateSetField(s, "set_type", nt);
                        else setPendingType((p: any) => ({ ...p, [setKey]: nt }));
                      }}
                      onEdit={(field: string, value: any) => setEditing({ we, setIndex: i, field, value: String(value || ""), set_type: currentType })}
                      onLog={() => logSet(we, i, suggested.weight, suggested.reps, suggested.rir, currentType)}
                      onDelete={() => s && removeSet(s.id)}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}

        <button onClick={() => setShowAddExercise(true)} className="w-full border border-dashed border-border rounded-xl py-4 text-sm font-mono text-muted-foreground hover:border-primary/50 hover:text-primary transition-colors flex items-center justify-center gap-2" data-testid="add-exercise-btn">
          <Plus size={16} /> Add exercise
        </button>
      </div>

      <Button onClick={() => setShowFinishConfirm(true)} className="fixed bottom-20 left-4 right-4 max-w-2xl mx-auto bg-primary text-primary-foreground hover:bg-primary/90 py-6 font-mono uppercase tracking-wider z-30" data-testid="finish-workout-btn">
        <Check size={18} className="mr-2" /> Finish workout
      </Button>

      {showRest > 0 && <RestTimer seconds={showRest} onClose={() => setShowRest(0)} />}

      {editing && (
        <NumPad
          label={editing.field === "sloppy_reps" ? "sloppy reps" : editing.field}
          value={editing.value}
          onChange={(v: string) => setEditing({ ...editing, value: v })}
          onClose={() => setEditing(null)}
          onConfirm={async (val: number) => {
            const { we, setIndex, field, set_type } = editing;
            const exSets = getSetsForEx(we.id);
            const s = exSets[setIndex];
            if (s) {
              await updateSetField(s, field, val);
            } else {
              const sug = buildSuggestion(we);
              const data: any = { weight: sug.weight, reps: sug.reps, rir: sug.rir || 2, sloppy_reps: 0, [field]: val };
              await logSet(we, setIndex, data.weight, data.reps, data.rir, set_type || "normal", null, data.sloppy_reps);
            }
            setEditing(null);
          }}
        />
      )}

      {showVideo && <VideoModal exerciseId={showVideo} onClose={() => setShowVideo(null)} />}
      {showAddExercise && <ExercisePicker onSelect={addExercise} onClose={() => setShowAddExercise(false)} />}
      {swapping && <SwapModal workoutId={workoutId} we={swapping} onSwap={(exId: string) => swapExercise(swapping, exId)} onClose={() => setSwapping(null)} />}

      {showFinishConfirm && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-end justify-center p-4" data-testid="finish-confirm-overlay">
          <div className="bg-card border border-border rounded-xl p-6 w-full max-w-sm space-y-4">
            <div>
              <h2 className="font-display text-xl font-bold">Mark workout as complete?</h2>
              <p className="text-sm text-muted-foreground mt-1">You&apos;ve logged {completedCount} of {totalTarget} target sets.</p>
            </div>
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => setShowFinishConfirm(false)} data-testid="finish-cancel-btn">Keep going</Button>
              <Button className="flex-1" onClick={finish} data-testid="finish-confirm-btn">Yes, complete</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SetRow({ setIndex, set, suggested, setType, onChangeType, onEdit, onLog, onDelete }: any) {
  const isLogged = !!set;
  const meta = SET_TYPE_META[setType] || SET_TYPE_META.normal;
  const dim = setType === "warmup";
  return (
    <div className={`grid grid-cols-[18px,22px,1fr,1fr,1fr,1fr,34px] gap-1 items-center py-2 px-2 rounded-md border ${meta.ring} ${isLogged ? "bg-primary/5" : "bg-secondary/30"} ${dim ? "opacity-60" : ""}`} data-testid={`set-row-${setIndex}`}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="text-muted-foreground hover:text-foreground" data-testid={`set-type-${setIndex}`}>
            <MoreVertical size={12} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {Object.entries(SET_TYPE_META).map(([k, v]: any) => (
            <DropdownMenuItem key={k} onClick={() => onChangeType(k)} data-testid={`set-type-opt-${k}-${setIndex}`}>
              {v.badge && <span className="text-[9px] font-mono mr-2 px-1 rounded bg-secondary">{v.badge}</span>}
              {v.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <div className="text-xs font-mono text-muted-foreground">#{setIndex + 1}</div>
      <button onClick={() => onEdit("weight", set?.weight ?? suggested.weight)} className="text-left py-1.5 px-2 rounded bg-background border border-border" data-testid={`set-weight-${setIndex}`}>
        <div className="text-[9px] font-mono uppercase text-muted-foreground flex items-center justify-between">
          <span>kg</span>
          {meta.badge && <span className="text-primary/70">{meta.badge}</span>}
        </div>
        <div className="font-mono text-sm">{set?.weight ?? `${suggested.weight}`}</div>
      </button>
      <button onClick={() => onEdit("reps", set?.reps ?? suggested.reps)} className="text-left py-1.5 px-2 rounded bg-background border border-border" data-testid={`set-reps-${setIndex}`}>
        <div className="text-[9px] font-mono uppercase text-muted-foreground">reps</div>
        <div className="font-mono text-sm">{set?.reps ?? `${suggested.reps}`}</div>
      </button>
      <button onClick={() => onEdit("rir", set?.rir ?? suggested.rir ?? 2)} className="text-left py-1.5 px-2 rounded bg-background border border-border" data-testid={`set-rir-${setIndex}`}>
        <div className="text-[9px] font-mono uppercase text-muted-foreground">rir</div>
        <div className="font-mono text-sm">{set?.rir ?? (suggested.rir ?? 2)}</div>
      </button>
      <button onClick={() => onEdit("sloppy_reps", set?.sloppy_reps ?? 0)} className="text-left py-1.5 px-2 rounded bg-background border border-border" title="Reps not in perfect form" data-testid={`set-sloppy-${setIndex}`}>
        <div className="text-[9px] font-mono uppercase text-muted-foreground truncate">sloppy</div>
        <div className={`font-mono text-sm ${(set?.sloppy_reps ?? 0) > 0 ? "text-orange-400" : ""}`}>{set?.sloppy_reps ?? 0}</div>
      </button>
      {isLogged ? (
        <button onClick={onDelete} className="text-muted-foreground hover:text-destructive p-1" data-testid={`set-delete-${setIndex}`}><Trash2 size={14} /></button>
      ) : (
        <button onClick={onLog} className="bg-primary text-primary-foreground rounded p-1.5" data-testid={`set-log-${setIndex}`}><Check size={14} /></button>
      )}
    </div>
  );
}

function VideoModal({ exerciseId, onClose }: any) {
  const [ex, setEx] = useState<any>(null);
  useEffect(() => { api.get(`/exercises/${exerciseId}`).then((r) => setEx(r.data.exercise)); }, [exerciseId]);
  return (
    <div className="fixed inset-0 z-50 bg-background/90 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-card border border-border rounded-xl max-w-xl w-full p-4" onClick={(e) => e.stopPropagation()}>
        <div className="font-display text-xl font-semibold mb-3">{ex?.name}</div>
        {ex?.youtube_id && (
          <div className="aspect-video rounded overflow-hidden">
            <iframe className="w-full h-full" src={`https://www.youtube.com/embed/${ex.youtube_id}`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" />
          </div>
        )}
        <Button onClick={onClose} className="mt-3 w-full" variant="outline" data-testid="video-close">Close</Button>
      </div>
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
          <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search exercises..." className="flex-1 bg-background border border-border rounded-lg px-3 py-2 text-sm font-mono outline-none focus:border-primary" data-testid="exercise-search" />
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

// Fetches 2-3 equivalent exercises for the current slot and lets the athlete
// pick one to swap in. The chosen exercise replaces the current one in place.
function SwapModal({ workoutId, we, onSwap, onClose }: any) {
  const [options, setOptions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api.get(`/workouts/${workoutId}/exercises/${we.id}/swap`)
      .then((r) => { if (alive) setOptions(r.data.options || []); })
      .catch(() => { if (alive) setOptions([]); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [workoutId, we.id]);

  const pick = async (exId: string) => {
    setApplying(exId);
    try {
      await onSwap(exId);
    } catch {
      setApplying(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-background/90 backdrop-blur-sm flex items-end justify-center p-4" onClick={onClose} data-testid="swap-modal">
      <div className="bg-card border border-border rounded-2xl w-full max-w-md p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div>
          <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">Swap exercise</div>
          <h2 className="font-display text-xl font-bold mt-0.5">{we.exercise_name}</h2>
          <p className="text-xs text-muted-foreground mt-1">Pick an equivalent that hits the same muscles.</p>
        </div>

        {loading && (
          <div className="flex items-center gap-2 text-sm font-mono text-muted-foreground py-4"><Loader2 size={14} className="animate-spin" /> finding alternatives…</div>
        )}
        {!loading && options.length === 0 && (
          <div className="text-sm text-muted-foreground font-mono py-4 text-center">No similar exercises found in your library.</div>
        )}

        <div className="space-y-2">
          {options.map((o) => (
            <button
              key={o.id}
              onClick={() => pick(o.id)}
              disabled={!!applying}
              className="w-full text-left p-3 border border-border rounded-xl hover:border-primary/60 hover:bg-primary/5 transition-colors flex items-center justify-between gap-2 disabled:opacity-50"
              data-testid={`swap-option-${o.id}`}
            >
              <div>
                <div className="font-display text-sm font-semibold">{o.name}</div>
                <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mt-0.5">{o.equipment} · {o.movement}</div>
              </div>
              {applying === o.id ? <Loader2 size={16} className="animate-spin text-primary" /> : <Repeat size={16} className="text-muted-foreground" />}
            </button>
          ))}
        </div>

        <Button variant="outline" className="w-full" onClick={onClose} data-testid="swap-cancel">Cancel</Button>
      </div>
    </div>
  );
}

export default function ActiveWorkoutPage() {
  return (
    <ProtectedRoute>
      <ActiveWorkoutInner />
    </ProtectedRoute>
  );
}
