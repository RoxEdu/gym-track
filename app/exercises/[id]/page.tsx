"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { api } from "@/lib/api";
import ProtectedRoute from "@/components/ProtectedRoute";
import AppShell from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { ChevronLeft, Trophy, Zap, Loader2, Check } from "lucide-react";
import { LineChart, Line, ResponsiveContainer, XAxis, YAxis, Tooltip } from "recharts";

const isToday = (d: string) => {
  if (!d) return false;
  return new Date(d).toDateString() === new Date().toDateString();
};

function ExerciseDetailInner() {
  const params = useParams();
  const id = params.id as string;
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [logging, setLogging] = useState(false);
  const [recording, setRecording] = useState(false);
  const [form, setForm] = useState({ weight: "", reps: "", rir: "2", sloppy: "0" });
  // Cached freestyle session for today so repeated records reuse the same workout.
  const logCtx = useRef<{ workoutId: string; weId: string; nextIndex: number } | null>(null);

  const load = () => api.get(`/exercises/${id}`).then((r) => setData(r.data));
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [id]);
  if (!data) return <div className="p-6 font-mono">loading...</div>;
  const { exercise, history, pr } = data;
  const chartData = [...history].reverse().map((h: any) => ({ date: new Date(h.performed_at).toLocaleDateString(), e1rm: h.e1rm, weight: h.weight, reps: h.reps }));
  const loggedToday = history.filter((h: any) => isToday(h.performed_at)).length;

  // NEW FEATURE: open any exercise and directly record a set — it lands in a
  // freestyle "Quick Log" session for today, so it flows straight into analytics
  // (weekly volume, PRs, recovery) without leaving the Library.
  const recordSet = async () => {
    const weight = parseFloat(form.weight) || 0;
    const reps = parseInt(form.reps) || 0;
    if (reps <= 0) { toast.error("Enter your reps first"); return; }
    const rir = parseInt(form.rir) || 0;
    const sloppy = Math.max(0, parseInt(form.sloppy) || 0);
    setRecording(true);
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
        weight, reps, rir, sloppy_reps: sloppy,
        set_type: "normal", completed: true,
      });
      logCtx.current.nextIndex += 1;
      toast.success(`Logged ${weight}kg × ${reps}${sloppy ? ` · ${sloppy} sloppy` : ""}`);
      setForm((f) => ({ ...f, sloppy: "0" }));
      await load();
    } catch {
      toast.error("Couldn't record that set");
    } finally {
      setRecording(false);
    }
  };

  // Secondary path: jump into the full session UI for this exercise.
  const openSession = async () => {
    setLogging(true);
    try {
      const r = await api.post("/workouts/quick-log", { exercise_id: id });
      router.push(`/workout/${r.data.workout.id}`);
    } catch {
      setLogging(false);
    }
  };

  const setField = (k: string) => (e: any) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="max-w-2xl mx-auto px-5 py-6" data-testid="exercise-detail">
      <Button variant="ghost" size="sm" onClick={() => router.back()} className="mb-3"><ChevronLeft size={16} /> Back</Button>
      <h1 className="font-display text-3xl font-bold">{exercise.name}</h1>
      <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mt-1">{exercise.category} • {exercise.equipment} • {exercise.movement}</div>

      <div className="mt-4 bg-card border border-border rounded-xl p-4" data-testid="record-set-panel">
        <div className="flex items-center justify-between mb-3">
          <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">Record a set · logs to today</div>
          {loggedToday > 0 && <div className="text-[10px] font-mono text-primary" data-testid="logged-today-count">{loggedToday} today</div>}
        </div>
        <div className="grid grid-cols-4 gap-2">
          <RecordField label="kg" value={form.weight} onChange={setField("weight")} placeholder={pr ? String(pr.weight) : "0"} testid="record-weight" />
          <RecordField label="reps" value={form.reps} onChange={setField("reps")} placeholder="8" testid="record-reps" />
          <RecordField label="rir" value={form.rir} onChange={setField("rir")} testid="record-rir" />
          <RecordField label="sloppy" value={form.sloppy} onChange={setField("sloppy")} title="Reps completed but not in perfect form" accent testid="record-sloppy" />
        </div>
        <Button onClick={recordSet} disabled={recording} className="mt-3 w-full bg-primary text-primary-foreground hover:bg-primary/90 py-5 font-mono uppercase tracking-wider" data-testid="record-set-btn">
          {recording ? <Loader2 size={16} className="animate-spin mr-2" /> : <Check size={16} className="mr-2" />}
          Record set
        </Button>
        <button onClick={openSession} disabled={logging} className="mt-2 w-full text-[11px] font-mono text-muted-foreground hover:text-primary transition-colors flex items-center justify-center gap-1" data-testid="quick-log-btn">
          {logging ? <Loader2 size={12} className="animate-spin" /> : <Zap size={12} />} open full session
        </button>
      </div>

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
    </div>
  );
}

function RecordField({ label, value, onChange, placeholder, title, accent, testid }: any) {
  return (
    <div className="rounded bg-background border border-border px-2 py-1.5" title={title}>
      <div className={`text-[9px] font-mono uppercase truncate ${accent ? "text-orange-400" : "text-muted-foreground"}`}>{label}</div>
      <input
        type="number"
        inputMode="decimal"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className="w-full bg-transparent font-mono text-sm outline-none"
        data-testid={testid}
      />
    </div>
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
