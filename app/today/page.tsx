"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { readCache, writeCache } from "@/lib/clientCache";
import { useAuth } from "@/lib/auth";
import ProtectedRoute from "@/components/ProtectedRoute";
import AppShell from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { PageSkeleton } from "@/components/Skeleton";
import { Calendar, Flame, TrendingUp, ArrowRight, Sparkles, CalendarRange, ChevronDown, ChevronUp, Plus, Play } from "lucide-react";

function TodayInner() {
  const { user } = useAuth();
  // Seed from cache so returning to this tab renders instantly; revalidate below.
  const [workout, setWorkout] = useState<any>(() => readCache("today:workout") ?? null);
  const [insights, setInsights] = useState<any>(() => readCache("today:insights") ?? null);
  const [loading, setLoading] = useState(() => readCache("today:insights") === undefined);
  const [upcomingWorkouts, setUpcomingWorkouts] = useState<any[]>(() => readCache("today:upcoming") ?? []);
  const [freestyle, setFreestyle] = useState<any[]>(() => readCache("today:freestyle") ?? []);
  const [showPicker, setShowPicker] = useState(false);
  const router = useRouter();

  useEffect(() => {
    Promise.all([
      api.get("/workouts/today"),
      api.get("/insights"),
      api.get("/workouts/upcoming"),
      api.get("/workouts/freestyle").catch(() => ({ data: { workouts: [] } })),
    ])
      .then(([w, i, u, f]) => {
        setWorkout(w.data.workout); writeCache("today:workout", w.data.workout ?? null);
        setInsights(i.data); writeCache("today:insights", i.data);
        setUpcomingWorkouts(u.data.workouts || []); writeCache("today:upcoming", u.data.workouts || []);
        setFreestyle(f.data.workouts || []); writeCache("today:freestyle", f.data.workouts || []);
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <PageSkeleton />;
  const ins = insights || { insights: [], weekly_volume: {}, recovery: {}, digest: null };
  const totalVolumeSets = Object.values(ins.weekly_volume || {}).reduce((a: number, b: any) => a + b, 0);
  const recoveryVals = Object.values(ins.recovery || {}) as number[];
  const recoveryAvg = recoveryVals.length > 0 ? recoveryVals.reduce((a, b) => a + b, 0) / recoveryVals.length : 1;

  const start = async () => {
    if (!workout) return;
    await api.post(`/workouts/${workout.id}/start`);
    router.push(`/workout/${workout.id}`);
  };

  const selectWorkout = (w: any) => {
    setWorkout(w);
    setShowPicker(false);
  };

  const otherWorkouts = upcomingWorkouts.filter((w) => w.id !== workout?.id);

  return (
    <div className="max-w-2xl mx-auto px-5 py-6 space-y-5" data-testid="today-page">
      <header className="fade-up">
        <div className="text-xs font-mono uppercase tracking-[0.4em] text-primary mb-1">/ today</div>
        <h1 className="font-display text-4xl font-bold">Hi, {user?.name?.split(" ")[0] || "Athlete"}.</h1>
        <p className="text-sm text-muted-foreground mt-1">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
      </header>

      {workout ? (
        <div className="fade-up delay-1 space-y-2">
          <div className="bg-card border border-border rounded-xl p-5 relative overflow-hidden" data-testid="today-workout-card">
            <div className="absolute -right-12 -top-12 w-48 h-48 bg-primary/10 rounded-full blur-3xl" />
            <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">today&apos;s session</div>
            <div className="font-display text-3xl font-semibold mt-1">{workout.name}</div>
            <div className="mt-3 flex items-center gap-4 text-xs font-mono text-muted-foreground">
              <span className="flex items-center gap-1"><Calendar size={12} /> {new Date(workout.scheduled_date).toLocaleDateString()}</span>
              <span>{workout.exercises.length} exercises</span>
              <span>{workout.exercises.reduce((a: number, e: any) => a + e.target_sets, 0)} sets</span>
            </div>
            <div className="mt-4 space-y-1.5 text-sm">
              {workout.exercises.slice(0, 5).map((e: any, i: number) => (
                <div key={i} className="flex justify-between text-muted-foreground">
                  <span>{e.exercise_name}</span>
                  <span className="font-mono">{e.target_sets} × {e.rep_range[0]}-{e.rep_range[1]}</span>
                </div>
              ))}
              {workout.exercises.length > 5 && <div className="text-xs text-muted-foreground">+ {workout.exercises.length - 5} more</div>}
            </div>
            <Button onClick={start} className="mt-5 w-full bg-primary text-primary-foreground hover:bg-primary/90 py-6 font-mono uppercase tracking-wider" data-testid="today-start-btn">
              Start Workout <ArrowRight size={16} className="ml-2" />
            </Button>
          </div>

          {otherWorkouts.length > 0 && (
            <div className="bg-card border border-border rounded-xl overflow-hidden">
              <button onClick={() => setShowPicker(!showPicker)} className="w-full flex items-center justify-between px-4 py-3 text-sm font-mono text-muted-foreground hover:text-foreground transition-colors" data-testid="choose-workout-toggle">
                <span>Switch to a different workout</span>
                {showPicker ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {showPicker && (
                <div className="border-t border-border divide-y divide-border" data-testid="workout-picker">
                  {otherWorkouts.map((w) => (
                    <button key={w.id} onClick={() => selectWorkout(w)} className="w-full text-left px-4 py-3 hover:bg-secondary/50 transition-colors" data-testid={`pick-workout-${w.id}`}>
                      <div className="font-display text-sm font-semibold">{w.name}</div>
                      <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mt-0.5">
                        {new Date(w.scheduled_date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                        {" · "}{w.exercises.length} exercises
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl p-6 text-center fade-up delay-1">
          <div className="font-display text-2xl font-semibold mb-2">No workout scheduled</div>
          <p className="text-sm text-muted-foreground mb-4">Generate a program, or build a custom workout to get started.</p>
          <div className="flex gap-2 justify-center">
            <Button onClick={() => router.push("/settings")} variant="outline" data-testid="today-no-program">Set up program</Button>
            <Button onClick={() => router.push("/workout/new")} data-testid="today-custom">Custom workout</Button>
          </div>
        </div>
      )}

      {/* Your workouts — freestyle + custom sessions (NEW) */}
      <div className="fade-up delay-1 space-y-2">
        <div className="flex items-center justify-between">
          <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">Your workouts</div>
          <button onClick={() => router.push("/workout/new")} className="flex items-center gap-1 text-xs font-mono text-primary hover:text-primary/80 transition-colors" data-testid="create-custom-btn">
            <Plus size={13} /> Custom workout
          </button>
        </div>
        {freestyle.length === 0 ? (
          <div className="text-xs text-muted-foreground font-mono p-3 border border-dashed border-border rounded-xl text-center">
            Build a custom workout, or open any exercise in the Library to quick-log it.
          </div>
        ) : (
          <div className="space-y-1.5">
            {freestyle.map((w) => (
              <button key={w.id} onClick={() => router.push(`/workout/${w.id}`)} className="w-full flex items-center justify-between p-3 bg-card border border-border rounded-xl hover:border-primary/40 transition-colors text-left" data-testid={`freestyle-${w.id}`}>
                <div>
                  <div className="font-display text-sm font-semibold">{w.name}</div>
                  <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mt-0.5">
                    {(w.exercises || []).length} exercises
                    {w.status === "in_progress" ? " · in progress" : ""}
                  </div>
                </div>
                <Play size={14} className="text-primary" />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 fade-up delay-2">
        <ScoreCard icon={<Flame size={16} />} label="Recovery" value={`${Math.round(recoveryAvg * 100)}%`} testid="recovery-card" />
        <ScoreCard icon={<TrendingUp size={16} />} label="Volume / week" value={`${Math.round(totalVolumeSets)} sets`} testid="volume-card" />
      </div>

      <button onClick={() => router.push("/mesocycle")} data-testid="mesocycle-link" className="w-full bg-card border border-border rounded-xl p-4 text-left flex items-center justify-between hover:border-primary/40 transition-colors fade-up delay-2">
        <div className="flex items-center gap-3">
          <CalendarRange size={18} className="text-primary" />
          <div>
            <div className="font-display text-sm font-semibold">Mesocycle plan</div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">view weeks · redistribute · start next</div>
          </div>
        </div>
        <ArrowRight size={14} className="text-muted-foreground" />
      </button>

      {ins.digest?.text && (
        <div className="bg-card border border-border rounded-xl p-5 fade-up delay-3" data-testid="weekly-digest">
          <div className="flex items-center gap-2 mb-2">
            <Sparkles size={14} className="text-primary" />
            <div className="text-[10px] font-mono uppercase tracking-widest text-primary">Weekly digest</div>
          </div>
          <p className="text-sm leading-relaxed whitespace-pre-line">{ins.digest.text}</p>
        </div>
      )}

      {ins.insights?.length > 0 && (
        <div className="space-y-2 fade-up delay-3">
          <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">Insights</div>
          {ins.insights.slice(0, 3).map((ix: any) => (
            <div key={ix.id} className={`p-4 rounded-md border ${ix.severity === "success" ? "border-primary/40 bg-primary/5" : ix.severity === "warning" ? "border-destructive/30 bg-destructive/5" : "border-border bg-card"}`} data-testid={`insight-${ix.type}`}>
              <div className="font-display text-base font-semibold">{ix.title}</div>
              <div className="text-xs text-muted-foreground mt-1">{ix.body}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ScoreCard({ icon, label, value, testid }: any) {
  return (
    <div className="bg-card border border-border rounded-xl p-4" data-testid={testid}>
      <div className="flex items-center gap-1.5 text-muted-foreground text-[10px] font-mono uppercase tracking-widest">{icon} {label}</div>
      <div className="font-display text-2xl font-semibold mt-1">{value}</div>
    </div>
  );
}

export default function TodayPage() {
  return (
    <ProtectedRoute>
      <AppShell>
        <TodayInner />
      </AppShell>
    </ProtectedRoute>
  );
}
