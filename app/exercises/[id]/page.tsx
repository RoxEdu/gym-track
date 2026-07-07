"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { api } from "@/lib/api";
import ProtectedRoute from "@/components/ProtectedRoute";
import AppShell from "@/components/AppShell";
import NumPad from "@/components/NumPad";
import { Button } from "@/components/ui/button";
import { ChevronLeft, Trophy, Zap, Loader2, Check, X } from "lucide-react";
import { LineChart, Line, ResponsiveContainer, XAxis, YAxis, Tooltip } from "recharts";

const isToday = (d: string) => {
  if (!d) return false;
  return new Date(d).toDateString() === new Date().toDateString();
};

type Entry = { weight: number; reps: number; rir: number; sloppy: number };

function ExerciseDetailInner() {
  const params = useParams();
  const id = params.id as string;
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [openingSession, setOpeningSession] = useState(false);
  const [logging, setLogging] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [entry, setEntry] = useState<Entry>({ weight: 0, reps: 8, rir: 2, sloppy: 0 });
  const [editing, setEditing] = useState<{ field: keyof Entry; label: string; value: string } | null>(null);
  // Cached freestyle session for today so repeated logs reuse the same workout.
  const logCtx = useRef<{ workoutId: string; weId: string; nextIndex: number } | null>(null);

  const load = () => api.get(`/exercises/${id}`).then((r) => setData(r.data));
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [id]);
  if (!data) return <div className="p-6 font-mono">loading...</div>;
  const { exercise, history, pr } = data;
  const chartData = [...history].reverse().map((h: any) => ({ date: new Date(h.performed_at).toLocaleDateString(), e1rm: h.e1rm, weight: h.weight, reps: h.reps }));
  const loggedToday = history.filter((h: any) => isToday(h.performed_at)).length;

  // Open the logger, seeding the fields from the PR / most-recent set so you can
  // usually just hit "Log set".
  const openLogger = () => {
    const last = history[0];
    setEntry({
      weight: Number(pr?.weight ?? last?.weight ?? 0),
      reps: Number(last?.reps ?? 8),
      rir: Number(last?.rir ?? 2),
      sloppy: 0,
    });
    setShowLog(true);
  };

  const editField = (field: keyof Entry, label: string) =>
    setEditing({ field, label, value: String(entry[field] ?? 0) });

  // Log the current entry as a set. It lands in today's freestyle "Quick Log"
  // session (created on demand) so it flows straight into today's workout and
  // analytics — weekly volume, PRs, and (on completion) recovery.
  const logCurrentSet = async () => {
    if (!entry.reps || entry.reps <= 0) { toast.error("Set your reps first"); return; }
    setLogging(true);
    try {
      if (!logCtx.current) {
        const r = await api.post("/workouts/quick-log", { exercise_id: id });
        const w = r.data.workout;
        const we = (w.exercises || []).find((e: any) => e.exercise_id === id);
        logCtx.current = { workoutId: w.id, weId: we?.id, nextIndex: loggedToday };
      }
      await api.post("/sets", {
        workout_id: logCtx.current.workoutId,
        workout_exercise_id: logCtx.current.weId,
        exercise_id: id,
        set_index: logCtx.current.nextIndex,
        weight: entry.weight, reps: entry.reps, rir: entry.rir, sloppy_reps: entry.sloppy,
        set_type: "normal", completed: true,
      });
      logCtx.current.nextIndex += 1;
      toast.success(`Logged ${entry.weight}kg × ${entry.reps}${entry.sloppy ? ` · ${entry.sloppy} sloppy` : ""}`);
      setEntry((e) => ({ ...e, sloppy: 0 }));
      await load();
    } catch {
      toast.error("Couldn't log that set");
    } finally {
      setLogging(false);
    }
  };

  // Secondary path: jump into the full session UI for this exercise.
  const openSession = async () => {
    setOpeningSession(true);
    try {
      const r = await api.post("/workouts/quick-log", { exercise_id: id });
      router.push(`/workout/${r.data.workout.id}`);
    } catch {
      setOpeningSession(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-5 py-6" data-testid="exercise-detail">
      <Button variant="ghost" size="sm" onClick={() => router.back()} className="mb-3"><ChevronLeft size={16} /> Back</Button>
      <h1 className="font-display text-3xl font-bold">{exercise.name}</h1>
      <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mt-1">{exercise.category} • {exercise.equipment} • {exercise.movement}</div>

      {exercise.youtube_id && (
        <div className="aspect-video rounded-xl overflow-hidden mt-4 bg-card border border-border">
          <iframe className="w-full h-full" src={`https://www.youtube.com/embed/${exercise.youtube_id}`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" />
        </div>
      )}

      {pr && (
        <div className="mt-4 bg-card border border-primary/40 rounded-xl p-4 flex items-center gap-3" data-testid="pr-card">
          <Trophy size={20} className="text-primary" />
          <div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">personal record</div>
            <div className="font-display text-2xl font-semibold">{pr.weight} kg × {pr.reps} <span className="text-sm text-muted-foreground font-mono">→ e1RM {pr.e1rm}kg</span></div>
          </div>
        </div>
      )}

      <h2 className="font-display text-xl font-semibold mt-6 mb-2">Subgroup contributions</h2>
      <div className="space-y-1.5">
        {Object.entries(exercise.subgroups || {}).map(([k, v]: any) => (
          <div key={k} className="flex items-center gap-3">
            <div className="text-xs font-mono w-32 text-muted-foreground">{k.replace(/_/g, " ")}</div>
            <div className="flex-1 h-2 bg-secondary rounded-full overflow-hidden">
              <div className="h-full bg-primary" style={{ width: `${v * 100}%` }} />
            </div>
            <div className="text-xs font-mono w-10 text-right">{Math.round(v * 100)}%</div>
          </div>
        ))}
      </div>

      {/* Log it — opens the full workout session (multiple sets, add exercises, rest timer). */}
      <Button onClick={openSession} disabled={openingSession} className="mt-4 w-full bg-primary text-primary-foreground hover:bg-primary/90 py-6 font-mono uppercase tracking-wider" data-testid="log-it-btn">
        {openingSession ? <Loader2 size={18} className="animate-spin mr-2" /> : <Check size={18} className="mr-2" />} Log it
      </Button>
      {!showLog ? (
        <button onClick={openLogger} className="mt-2 w-full text-[11px] font-mono text-muted-foreground hover:text-primary transition-colors flex items-center justify-center gap-1" data-testid="quick-single-log">
          <Zap size={12} /> or quick-log a single set
        </button>
      ) : (
        <div className="mt-3 bg-card border border-border rounded-xl p-4" data-testid="log-it-panel">
          <div className="flex items-center justify-between mb-3">
            <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">Quick-log one set · adds to today</div>
            <div className="flex items-center gap-2">
              {loggedToday > 0 && <span className="text-[10px] font-mono text-primary" data-testid="logged-today-count">{loggedToday} today</span>}
              <button onClick={() => setShowLog(false)} className="text-muted-foreground hover:text-foreground" data-testid="log-it-close"><X size={16} /></button>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            <LogField label="kg" value={entry.weight} onClick={() => editField("weight", "weight")} testid="log-weight" />
            <LogField label="reps" value={entry.reps} onClick={() => editField("reps", "reps")} testid="log-reps" />
            <LogField label="rir" value={entry.rir} onClick={() => editField("rir", "rir")} testid="log-rir" />
            <LogField label="sloppy" value={entry.sloppy} accent onClick={() => editField("sloppy", "sloppy reps")} testid="log-sloppy" />
          </div>

          <Button onClick={logCurrentSet} disabled={logging} className="mt-3 w-full bg-primary text-primary-foreground hover:bg-primary/90 py-5 font-mono uppercase tracking-wider" data-testid="log-set-btn">
            {logging ? <Loader2 size={16} className="animate-spin mr-2" /> : <Check size={16} className="mr-2" />}
            Log set
          </Button>
        </div>
      )}

      {chartData.length > 1 && (
        <div className="mt-6">
          <h2 className="font-display text-xl font-semibold mb-2">Estimated 1RM trend</h2>
          <div className="bg-card border border-border rounded-xl p-3">
            <ResponsiveContainer width="100%" height={160}>
              <LineChart data={chartData}>
                <XAxis dataKey="date" tick={{ fontSize: 10, fontFamily: "JetBrains Mono" }} stroke="hsl(var(--muted-foreground))" />
                <YAxis tick={{ fontSize: 10, fontFamily: "JetBrains Mono" }} stroke="hsl(var(--muted-foreground))" />
                <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", fontFamily: "JetBrains Mono", fontSize: 11 }} />
                <Line type="monotone" dataKey="e1rm" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="mt-6">
          <h2 className="font-display text-xl font-semibold mb-2">Recent sets</h2>
          <div className="space-y-1">
            {history.slice(0, 20).map((h: any) => (
              <div key={h.id} className="flex justify-between p-2 bg-card border border-border rounded text-xs font-mono">
                <span>{new Date(h.performed_at).toLocaleDateString()}</span>
                <span>{h.weight}kg × {h.reps}{h.sloppy_reps > 0 ? <span className="text-orange-400"> ({h.sloppy_reps} sloppy)</span> : null} @ RIR {h.rir} → e1RM {h.e1rm}kg</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {editing && (
        <NumPad
          label={editing.label}
          value={editing.value}
          onChange={(v: string) => setEditing({ ...editing, value: v })}
          onClose={() => setEditing(null)}
          onConfirm={(val: number) => {
            setEntry((e) => ({ ...e, [editing.field]: val }));
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function LogField({ label, value, accent, onClick, testid }: any) {
  return (
    <button onClick={onClick} className="text-left py-2 px-2 rounded bg-background border border-border" data-testid={testid}>
      <div className={`text-[9px] font-mono uppercase truncate ${accent ? "text-orange-400" : "text-muted-foreground"}`}>{label}</div>
      <div className={`font-mono text-lg ${accent && value > 0 ? "text-orange-400" : ""}`}>{value}</div>
    </button>
  );
}

export default function ExerciseDetailPage() {
  return (
    <ProtectedRoute>
      <AppShell>
        <ExerciseDetailInner />
      </AppShell>
    </ProtectedRoute>
  );
}
