// Business logic ported from backend/services.py.
import { DEFAULT_LANDMARKS, MUSCLE_GROUPS } from "./seeds";
import { pickGroqModel, chatCompletion } from "./groq";

const uuid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();

// ── Custom exercise classification ─────────────────────────────────────────────
const CATEGORY_SUBGROUPS: Record<string, string[]> = Object.fromEntries(
  MUSCLE_GROUPS.map((g) => [g.id, g.subgroups])
);
const ALL_SUBGROUPS = new Set(MUSCLE_GROUPS.flatMap((g) => g.subgroups));
const EX_CATEGORIES = ["chest", "back", "shoulders", "arms", "legs", "core"];
const EX_EQUIPMENT = ["barbell", "dumbbell", "cable", "machine", "bodyweight"];
const EX_MOVEMENTS = ["push", "pull", "hinge", "squat", "isolation"];

function guessCategory(name: string): string {
  const n = name.toLowerCase();
  const map: [string, string][] = [
    ["bench", "chest"], ["fly", "chest"], ["pec", "chest"], ["push-up", "chest"], ["pushup", "chest"], ["dip", "chest"], ["chest", "chest"],
    ["row", "back"], ["pull", "back"], ["lat", "back"], ["deadlift", "back"], ["shrug", "back"], ["chin", "back"], ["back", "back"],
    ["lateral raise", "shoulders"], ["delt", "shoulders"], ["overhead", "shoulders"], ["ohp", "shoulders"], ["shoulder", "shoulders"],
    ["curl", "arms"], ["tricep", "arms"], ["bicep", "arms"], ["pushdown", "arms"], ["skull", "arms"], ["extension", "arms"],
    ["squat", "legs"], ["lunge", "legs"], ["calf", "legs"], ["hamstring", "legs"], ["glute", "legs"], ["hip thrust", "legs"], ["leg", "legs"],
    ["crunch", "core"], ["plank", "core"], ["oblique", "core"], ["abs", "core"], ["core", "core"],
  ];
  for (const [kw, cat] of map) if (n.includes(kw)) return cat;
  return "arms";
}

// Classify a free-text exercise name into the app's taxonomy so it contributes
// correctly to volume/recovery analytics. Uses Groq when available, else a
// keyword-based fallback so creation always succeeds.
export async function inferExerciseMetadata(name: string): Promise<{
  category: string; equipment: string; movement: string; primary_muscles: string[]; subgroups: Record<string, number>;
}> {
  const fallbackCat = guessCategory(name);
  const fbSubsList = (CATEGORY_SUBGROUPS[fallbackCat] || []).slice(0, 2);
  const fbWeight = fbSubsList.length ? Math.round((1 / fbSubsList.length) * 100) / 100 : 0;
  const fallback = {
    category: fallbackCat,
    equipment: "barbell",
    movement: "isolation",
    primary_muscles: fbSubsList.slice(0, 1),
    subgroups: Object.fromEntries(fbSubsList.map((s) => [s, fbWeight])) as Record<string, number>,
  };

  if (!process.env.GROQ_API_KEY) return fallback;
  try {
    const system = "You are a strength-training data expert. Respond ONLY with valid minified JSON, no markdown.";
    const prompt =
      `Classify the exercise "${name}".\n` +
      `Return JSON: {"category":"..","equipment":"..","movement":"..","primary_muscles":[".."],"subgroups":{"<subgroup>":<0..1>}}\n` +
      `category one of: ${EX_CATEGORIES.join(", ")}\n` +
      `equipment one of: ${EX_EQUIPMENT.join(", ")}\n` +
      `movement one of: ${EX_MOVEMENTS.join(", ")}\n` +
      `subgroups keys MUST be from this list: ${[...ALL_SUBGROUPS].join(", ")}\n` +
      `Include 2-4 subgroups; values are each subgroup's share of the stimulus and should sum to ~1.0.`;
    const model = await pickGroqModel();
    if (!model) return fallback;
    const text = await chatCompletion([{ role: "system", content: system }, { role: "user", content: prompt }], { temperature: 0.2, max_tokens: 300, model });
    if (!text) return fallback;
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return fallback;
    const parsed = JSON.parse(jsonMatch[0]);

    const category = EX_CATEGORIES.includes(parsed.category) ? parsed.category : fallbackCat;
    const equipment = EX_EQUIPMENT.includes(parsed.equipment) ? parsed.equipment : "barbell";
    const movement = EX_MOVEMENTS.includes(parsed.movement) ? parsed.movement : "isolation";

    const rawSubs = parsed.subgroups && typeof parsed.subgroups === "object" ? parsed.subgroups : {};
    const cleaned: Record<string, number> = {};
    let sum = 0;
    for (const [k, v] of Object.entries(rawSubs)) {
      const num = Number(v);
      if (ALL_SUBGROUPS.has(k) && num > 0) { cleaned[k] = num; sum += num; }
    }
    const subgroups = sum > 0
      ? Object.fromEntries(Object.entries(cleaned).map(([k, v]) => [k, Math.round((v / sum) * 100) / 100]))
      : fallback.subgroups;

    const primaryRaw = Array.isArray(parsed.primary_muscles) ? parsed.primary_muscles.filter((m: string) => ALL_SUBGROUPS.has(m)).slice(0, 3) : [];
    const primary_muscles = primaryRaw.length ? primaryRaw : Object.keys(subgroups).slice(0, 1);

    return { category, equipment, movement, primary_muscles, subgroups };
  } catch {
    return fallback;
  }
}

// ── Program generation ────────────────────────────────────────────────────────
function pickExercise(exercises: any[], category: string, movement: string, subgroup?: string, usedIds?: Set<string>): any {
  usedIds = usedIds || new Set();
  const candidates = exercises.filter((e) => e.category === category && e.movement === movement);
  let scored: any[];
  if (subgroup) {
    scored = [...candidates].sort((a, b) => {
      const sa = -((a.subgroups || {})[subgroup!] || 0);
      const sb = -((b.subgroups || {})[subgroup!] || 0);
      if (sa !== sb) return sa - sb;
      return (usedIds!.has(a.id) ? 1 : 0) - (usedIds!.has(b.id) ? 1 : 0);
    });
  } else {
    scored = [...candidates].sort((a, b) => (usedIds!.has(a.id) ? 1 : 0) - (usedIds!.has(b.id) ? 1 : 0));
  }
  return scored[0] || candidates[0] || null;
}

export function generateProgramWorkouts(userId: string, programId: string, split: any, exercises: any[], startDate: Date, weeks = 4, deloadLast = true): any[] {
  const workouts: any[] = [];
  const days = split.days || [];
  const usedGlobal = new Set<string>();
  for (let week = 0; week < weeks; week++) {
    const isDeload = deloadLast && week === weeks - 1 && weeks >= 3;
    for (const day of days) {
      const workoutDate = new Date(startDate.getTime() + ((week * 7) + day.day_index) * 86400000);
      const workoutExercises: any[] = [];
      (day.slots || []).forEach((slot: any, idx: number) => {
        const ex = pickExercise(exercises, slot.category, slot.movement, slot.subgroup, usedGlobal);
        if (!ex) return;
        usedGlobal.add(ex.id);
        const baseSets = slot.sets + (week >= 2 && !isDeload ? 1 : 0);
        const targetSets = isDeload ? Math.max(1, Math.round(baseSets * 0.6)) : baseSets;
        workoutExercises.push({
          id: uuid(),
          exercise_id: ex.id,
          exercise_name: ex.name,
          order_index: idx,
          target_sets: targetSets,
          rep_range: slot.rep_range,
          rest_seconds: ["squat", "hinge", "push", "pull"].includes(slot.movement) ? 180 : 90,
          notes: "",
          is_deload: isDeload,
        });
      });
      workouts.push({
        id: uuid(),
        user_id: userId,
        program_id: programId,
        name: isDeload ? `${day.name} (Deload)` : day.name,
        scheduled_date: workoutDate.toISOString(),
        week_index: week,
        day_index: day.day_index,
        is_deload: isDeload,
        status: "scheduled",
        exercises: workoutExercises,
        started_at: null,
        completed_at: null,
        duration_seconds: 0,
        created_at: nowIso(),
      });
    }
  }
  return workouts;
}

export function computeOneRepMax(weight: number, reps: number, rir = 0): number {
  const effectiveReps = reps + Math.max(0, rir);
  if (effectiveReps <= 1) return weight;
  return Math.round(weight * (1 + effectiveReps / 30.0) * 100) / 100;
}

// ── Recommendation engine ─────────────────────────────────────────────────────
const STARTER_MULTIPLIERS: Record<string, number> = {
  "Barbell Bench Press": 0.7, "Incline Barbell Press": 0.55, "Overhead Press": 0.5,
  "Back Squat": 1.0, "Front Squat": 0.75, "Deadlift": 1.2, "Romanian Deadlift": 0.9,
  "Hip Thrust": 1.0, "Barbell Row": 0.7, "Pendlay Row": 0.7, "T-Bar Row": 0.6,
  "Close Grip Bench Press": 0.55, "Stiff-Leg Deadlift": 0.85,
};

function roundToIncrement(weight: number, equipment: string): number {
  const inc = equipment === "barbell" ? 2.5 : ["dumbbell", "cable"].includes(equipment) ? 1.0 : 0.5;
  return Math.round(weight / inc) * inc;
}

export function starterWeight(exercise: any, user: any): any {
  const bw = parseFloat(user?.weight_kg) || 75;
  const exp = user?.experience || "intermediate";
  let expMult = ({ beginner: 0.55, intermediate: 0.85, advanced: 1.1 } as any)[exp] ?? 0.85;
  if (user?.sex === "female") expMult *= 0.7;
  const equipment = exercise?.equipment || "barbell";
  if (equipment === "bodyweight") return { weight: 0.0, reps: 8, rir: 2, source: "starter" };
  const name = exercise?.name || "";
  let base = STARTER_MULTIPLIERS[name];
  if (base === undefined) base = exercise?.movement === "isolation" ? 0.35 : 0.55;
  if (equipment === "dumbbell") base *= 0.4;
  else if (equipment === "machine") base *= 0.85;
  const weight = roundToIncrement(bw * base * expMult, equipment);
  return { weight: Math.max(weight, 2.5), reps: 8, rir: 2, source: "starter" };
}

export function detectPlateauE1rm(history: any[]): boolean {
  if (history.length < 6) return false;
  const sortedH = [...history].sort((a, b) => (a.performed_at || "").localeCompare(b.performed_at || ""));
  const recent = sortedH.slice(-3);
  const prior = sortedH.slice(-6, -3);
  return Math.max(...recent.map((h) => h.e1rm)) <= Math.max(...prior.map((h) => h.e1rm)) * 1.005;
}

export function recommendNextSet(exercise: any, history: any[], targetRepRange: number[], user: any, recoveryForSubgroups: Record<string, number>): any {
  if (!history || history.length === 0) return starterWeight(exercise, user);
  const sortedH = [...history].sort((a, b) => (a.performed_at || "").localeCompare(b.performed_at || ""));
  const last = sortedH[sortedH.length - 1];
  const [targetLow, targetHigh] = [targetRepRange[0], targetRepRange[1]];
  let weight = parseFloat(last.weight) || 0;
  const reps = parseInt(last.reps) || targetLow;
  const rir = parseInt(last.rir) || 2;
  const equipment = exercise?.equipment || "barbell";
  let source = "last_set";

  if (reps >= targetHigh && rir <= 1) {
    weight = roundToIncrement(weight * 1.025, equipment);
    source = "progression";
  } else if (reps < targetLow && rir <= 0) {
    weight = roundToIncrement(weight * 0.95, equipment);
    source = "deload_failed";
  }

  if (detectPlateauE1rm(sortedH)) {
    weight = roundToIncrement(weight * 0.9, equipment);
    source = "plateau_break";
  }

  const primarySubgroups = Object.keys(exercise?.subgroups || {}).slice(0, 2);
  if (primarySubgroups.length && recoveryForSubgroups) {
    const avgRecovery = primarySubgroups.reduce((a, sg) => a + (recoveryForSubgroups[sg] ?? 1.0), 0) / Math.max(1, primarySubgroups.length);
    if (avgRecovery < 0.6) {
      const scale = 0.85 + avgRecovery * 0.15;
      weight = roundToIncrement(weight * scale, equipment);
      source = "deload_recovery";
    }
  }

  return {
    weight: Math.max(weight, 0),
    reps: Math.min(targetHigh, Math.max(targetLow, reps)),
    rir: 2,
    source,
  };
}

export function computeWeeklyVolume(sets: any[], exercisesById: Record<string, any>, weekStart: Date): Record<string, number> {
  const volume: Record<string, number> = {};
  const weekEnd = new Date(weekStart.getTime() + 7 * 86400000);
  for (const s of sets) {
    if (!s.completed) continue;
    const tsStr = s.performed_at;
    if (!tsStr) continue;
    const ts = new Date(tsStr);
    if (!(weekStart.getTime() <= ts.getTime() && ts.getTime() < weekEnd.getTime())) continue;
    const ex = exercisesById[s.exercise_id];
    if (!ex) continue;
    const contrib = ex.subgroups || {};
    for (const [subgroup, w] of Object.entries(contrib)) {
      volume[subgroup] = (volume[subgroup] || 0) + (w as number);
    }
  }
  return volume;
}

export function generateDeterministicInsights(userId: string, weeklyVolume: Record<string, number>, landmarks: any, recentWorkouts: any[], prs: any[], streakDays = 0): any[] {
  const insights: any[] = [];
  const now = nowIso();

  for (const [subgroup, sets] of Object.entries(weeklyVolume)) {
    const lm = landmarks[subgroup] || DEFAULT_LANDMARKS[subgroup] || { mev: 0, mav: 10, mrv: 20 };
    if (sets > 0 && sets < lm.mev) {
      insights.push({
        id: uuid(), user_id: userId, type: "volume_low", severity: "warning",
        title: `Low volume: ${titleize(subgroup)}`,
        body: `You logged ${sets.toFixed(1)} sets this week. Minimum effective volume is ${lm.mev}. Add 1-2 sets to drive growth.`,
        data: { subgroup, sets, mev: lm.mev, mav: lm.mav },
        created_at: now, dismissed: false,
      });
    } else if (sets > lm.mrv) {
      insights.push({
        id: uuid(), user_id: userId, type: "volume_high", severity: "warning",
        title: `Volume above MRV: ${titleize(subgroup)}`,
        body: `You logged ${sets.toFixed(1)} sets — above your max recoverable volume (${lm.mrv}). Consider a deload.`,
        data: { subgroup, sets, mrv: lm.mrv },
        created_at: now, dismissed: false,
      });
    }
  }

  const recentPrs = prs.filter((p) => (Date.now() - new Date(p.created_at).getTime()) / 86400000 < 7);
  for (const pr of recentPrs.slice(0, 3)) {
    insights.push({
      id: uuid(), user_id: userId, type: "pr", severity: "success",
      title: `New PR: ${pr.exercise_name}`,
      body: `You hit ${pr.weight}kg × ${pr.reps} — your best e1RM is ${pr.e1rm}kg.`,
      data: pr, created_at: now, dismissed: false,
    });
  }

  const weekAgo = Date.now() - 7 * 86400000;
  const completedRecent = recentWorkouts.filter((w) => w.completed_at && new Date(w.completed_at).getTime() >= weekAgo);
  if (recentWorkouts.length > 0) {
    const scheduledInWindow = recentWorkouts.filter((w) => {
      const sd = new Date(w.scheduled_date).getTime();
      return sd >= weekAgo && sd <= Date.now();
    }).length;
    const compliance = completedRecent.length / Math.max(1, scheduledInWindow);
    if (compliance < 0.6 && completedRecent.length >= 1) {
      insights.push({
        id: uuid(), user_id: userId, type: "compliance", severity: "info",
        title: "Adherence dropping",
        body: `You completed ${completedRecent.length} of your scheduled workouts in the last week. Consistency drives results — even shorter sessions beat skipping.`,
        data: { compliance, completed: completedRecent.length },
        created_at: now, dismissed: false,
      });
    }
  }

  if (streakDays >= 3) {
    insights.push({
      id: uuid(), user_id: userId, type: "streak", severity: "success",
      title: `${streakDays}-day streak`,
      body: `You've trained ${streakDays} consecutive days. Your nervous system has adapted — keep listening to recovery cues.`,
      data: { streak_days: streakDays },
      created_at: now, dismissed: false,
    });
  }
  return insights;
}

function titleize(s: string): string {
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function fallbackDigest(weeklyVolume: Record<string, number>, prs: any[], compliance: number, completed: number, streakDays = 0): string {
  const top = Object.entries(weeklyVolume).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const topStr = top.length ? top.map(([k]) => k.replace(/_/g, " ")).join(", ") : "none yet";
  const prStr = prs.length ? `${prs.length} new personal record(s)` : "no new PRs this week";
  const streakStr = streakDays >= 2 ? ` Streak: ${streakDays} consecutive day(s).` : "";
  return (
    `You completed ${completed} session(s) this week with ${Math.round(compliance * 100)}% adherence.${streakStr} ` +
    `Your highest-volume areas were ${topStr}. You hit ${prStr}. ` +
    "Stay consistent — small sessions beat skipped ones. What is one exercise you want to push next week?"
  );
}

export async function generateLlmWeeklyDigest(userName: string, weeklyVolume: Record<string, number>, prevWeeklyVolume: Record<string, number>, prs: any[], compliance: number, completedWorkouts: number, streakDays: number, weakSubgroups: any[], topMovers: any[]): Promise<any> {
  const topVolume = Object.entries(weeklyVolume).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const allowedNumbers = new Set<number>();
  const addNum = (...vals: any[]) => {
    for (const v of vals) {
      if (v === null || v === undefined) continue;
      const f = parseFloat(v);
      if (isNaN(f)) continue;
      allowedNumbers.add(Math.round(f * 10) / 10);
      allowedNumbers.add(Math.round(f));
      allowedNumbers.add(Math.round(f * 100));
    }
  };
  addNum(completedWorkouts, compliance * 100, streakDays, prs.length);
  for (const [, v] of topVolume) addNum(v);
  for (const v of Object.values(prevWeeklyVolume)) addNum(v);
  for (const p of prs.slice(0, 5)) addNum(p.weight, p.reps, p.e1rm);
  for (const w of weakSubgroups.slice(0, 3)) addNum(w.sets, w.mev);
  for (const m of topMovers.slice(0, 3)) addNum(m.delta, m.current, m.previous);

  const fallbackText = fallbackDigest(weeklyVolume, prs, compliance, completedWorkouts, streakDays);

  if (!process.env.GROQ_API_KEY) {
    return { text: fallbackText, source: "fallback", allowed_numbers: [...allowedNumbers].sort() };
  }

  try {
    const volSummary = topVolume.map(([k, v]) => `${k.replace(/_/g, " ")}: ${v.toFixed(1)} sets`).join(", ") || "none";
    const weakSummary = weakSubgroups.slice(0, 3).map((w) => `${w.subgroup.replace(/_/g, " ")} (${w.sets.toFixed(1)} sets vs MEV ${w.mev})`).join("; ") || "none";
    const moversSummary = topMovers.slice(0, 3).map((m) => `${m.subgroup.replace(/_/g, " ")} ${m.delta >= 0 ? "+" : ""}${m.delta.toFixed(1)} sets`).join("; ") || "none";
    const prSummary = prs.slice(0, 5).map((p) => `${p.exercise_name} ${p.weight}kg×${p.reps}`).join("; ") || "no new PRs";

    const system =
      "You are a precise, encouraging strength coach writing a SHORT weekly digest (3-4 paragraphs, ~140 words). " +
      "Rules: (1) NEVER invent numbers — only use exact values from the data. " +
      "(2) Tone: honest, warm, no hype, no exclamation marks. " +
      "(3) Reference at least one specific data point (PR, weak muscle, or volume change). " +
      "(4) End with one forward-looking suggestion or question. " +
      "(5) Do not use markdown headers or bullets — flowing prose only.";
    const prompt =
      `Athlete: ${userName}\n` +
      `Workouts completed this week: ${completedWorkouts}\n` +
      `Adherence: ${Math.round(compliance * 100)}%\n` +
      `Current streak: ${streakDays} consecutive day(s) with logged sessions\n` +
      `Top volume areas: ${volSummary}\n` +
      `Top movers vs last week: ${moversSummary}\n` +
      `Below-MEV areas to watch: ${weakSummary}\n` +
      `Personal records this week: ${prSummary}\n\n` +
      `Write the weekly digest now.`;

    const model = await pickGroqModel();
    if (!model) return { text: fallbackText, source: "fallback", allowed_numbers: [...allowedNumbers].sort() };
    const text = await chatCompletion(
      [{ role: "system", content: system }, { role: "user", content: prompt }],
      { temperature: 0.7, max_tokens: 300, model }
    );
    if (!text) return { text: fallbackText, source: "fallback", allowed_numbers: [...allowedNumbers].sort() };

    const numbersInText = text.match(/\d+(?:\.\d+)?/g) || [];
    const suspicious: number[] = [];
    for (const n of numbersInText) {
      const f = parseFloat(n);
      if ([0, 1, 2, 3, 4, 5, 6, 7].includes(f)) continue;
      if (allowedNumbers.has(Math.round(f * 10) / 10) || allowedNumbers.has(Math.round(f))) continue;
      suspicious.push(f);
    }
    if (suspicious.length >= 2) {
      return { text: fallbackText, source: "guard_failed", suspicious_numbers: suspicious.slice(0, 5), allowed_numbers: [...allowedNumbers].sort() };
    }
    return { text, source: "llm", allowed_numbers: [...allowedNumbers].sort() };
  } catch (e: any) {
    return { text: fallbackText, source: "fallback", allowed_numbers: [...allowedNumbers].sort(), error: String(e?.message || e) };
  }
}

export function computeStreakDays(workouts: any[]): number {
  const daysWith = new Set<string>();
  for (const w of workouts) {
    if (!w.completed_at) continue;
    const d = new Date(w.completed_at);
    daysWith.add(d.toISOString().slice(0, 10));
  }
  const today = new Date();
  let cursor = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const key = (dt: Date) => dt.toISOString().slice(0, 10);
  let streak = 0;
  if (!daysWith.has(key(cursor))) {
    cursor = new Date(cursor.getTime() - 86400000);
    if (!daysWith.has(key(cursor))) return 0;
  }
  while (daysWith.has(key(cursor))) {
    streak += 1;
    cursor = new Date(cursor.getTime() - 86400000);
  }
  return streak;
}

export function findWeakSubgroups(weeklyVolume: Record<string, number>, landmarks: any): any[] {
  const weak: any[] = [];
  for (const [sg, sets] of Object.entries(weeklyVolume)) {
    const lm = landmarks[sg] || DEFAULT_LANDMARKS[sg] || { mev: 0, mav: 10, mrv: 20 };
    if (lm.mev > 0 && sets < lm.mev) {
      weak.push({ subgroup: sg, sets: Math.round(sets * 10) / 10, mev: lm.mev, ratio: sets / lm.mev });
    }
  }
  return weak.sort((a, b) => a.ratio - b.ratio);
}

export function computeTopMovers(current: Record<string, number>, previous: Record<string, number>, n = 3): any[] {
  const deltas: any[] = [];
  const keys = new Set([...Object.keys(current), ...Object.keys(previous)]);
  for (const sg of keys) {
    const c = current[sg] || 0;
    const p = previous[sg] || 0;
    deltas.push({ subgroup: sg, current: Math.round(c * 10) / 10, previous: Math.round(p * 10) / 10, delta: Math.round((c - p) * 10) / 10 });
  }
  return deltas.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, n);
}

// ── AI split generator ────────────────────────────────────────────────────────
const SLOT_TEMPLATES: Record<string, any[]> = {
  chest: [
    { category: "chest", movement: "push", sets: 3, rep_range: [6, 10] },
    { category: "chest", movement: "isolation", sets: 3, rep_range: [10, 15] },
  ],
  back: [
    { category: "back", movement: "pull", sets: 3, rep_range: [6, 10] },
    { category: "back", movement: "pull", sets: 3, rep_range: [8, 12] },
  ],
  shoulders: [
    { category: "shoulders", movement: "push", sets: 3, rep_range: [8, 12] },
    { category: "shoulders", movement: "isolation", sets: 3, rep_range: [12, 20], subgroup: "side_delts" },
  ],
  arms: [
    { category: "arms", movement: "isolation", sets: 3, rep_range: [8, 12], subgroup: "biceps_short" },
    { category: "arms", movement: "isolation", sets: 3, rep_range: [8, 12], subgroup: "triceps_long" },
  ],
  legs: [
    { category: "legs", movement: "squat", sets: 4, rep_range: [6, 10] },
    { category: "legs", movement: "hinge", sets: 3, rep_range: [8, 12] },
    { category: "legs", movement: "isolation", sets: 3, rep_range: [10, 15], subgroup: "calves" },
  ],
  core: [{ category: "core", movement: "isolation", sets: 3, rep_range: [12, 20] }],
};

const VALID_CATEGORIES = new Set(["chest", "back", "shoulders", "arms", "legs", "core"]);

function slotsFromFocus(muscleFocus: string[]): any[] {
  const slots: any[] = [];
  for (const muscle of muscleFocus) slots.push(...(SLOT_TEMPLATES[muscle] || []));
  return slots;
}

export async function generateAiSplitStructure(daysPerWeek: number, description: string, goal: string, experience: string): Promise<any> {
  if (!process.env.GROQ_API_KEY) return { error: "Groq API key not configured" };
  try {
    const system = "You are an expert strength coach. Respond ONLY with valid JSON — no markdown, no explanation.";
    const prompt =
      `Create a ${daysPerWeek}-day workout split for a ${experience} lifter whose goal is ${goal}.\n` +
      `User request: "${description}"\n\n` +
      `Return ONLY this JSON structure (no other text):\n` +
      `{"name":"Split Name","description":"One sentence.","days":[{"day_index":0,"name":"Day Name","muscle_focus":["chest","shoulders"]}]}\n\n` +
      `Rules:\n` +
      `- Exactly ${daysPerWeek} days with day_index 0 to ${daysPerWeek - 1}\n` +
      `- muscle_focus may only contain: chest, back, shoulders, arms, legs, core\n` +
      `- Match the user request as closely as possible`;

    const model = await pickGroqModel();
    if (!model) return { error: "No usable models on this Groq account" };
    const text = await chatCompletion(
      [{ role: "system", content: system }, { role: "user", content: prompt }],
      { temperature: 0.35, max_tokens: 600, model }
    );
    if (!text) return { error: "Could not parse AI response" };

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return { error: "Could not parse AI response" };
    const splitData = JSON.parse(jsonMatch[0]);
    const days = splitData.days || [];
    if (days.length !== daysPerWeek) return { error: `AI returned ${days.length} days instead of ${daysPerWeek}` };

    days.forEach((day: any, i: number) => {
      day.day_index = i;
      day.muscle_focus = (day.muscle_focus || []).filter((f: string) => VALID_CATEGORIES.has(f));
      day.slots = slotsFromFocus(day.muscle_focus);
    });

    return {
      name: splitData.name || `Custom ${daysPerWeek}-Day Split`,
      description: splitData.description || "AI-generated custom split",
      frequency_per_week: daysPerWeek,
      days,
    };
  } catch (e: any) {
    return { error: String(e?.message || e) };
  }
}

// ── AI chat prompt ────────────────────────────────────────────────────────────
export function buildChatSystemPrompt(user: any, program: any, recentWorkouts: any[], prs: any[], weekCompleted: any[] = [], weekPlanned: any[] = [], hasProgram = true): string {
  const name = (user?.name || "Athlete").split(" ")[0];
  const goal = user?.goal || "hypertrophy";
  const experience = user?.experience || "intermediate";
  const days = user?.days_per_week || 4;
  const weight = user?.weight_kg;
  const units = user?.units || "kg";

  const lines: string[] = [
    `You are Coach — ${name}'s personal strength coach. Think Coach Bennett (Nike Run Club): warm,`,
    "human, deeply encouraging, but never cheesy. You believe in the long game. You believe",
    `in ${name}. You've been working together for months and know the program by heart.`,
    "",
    "VOICE — how you sound:",
    `- Address ${name} by first name. Talk in second person. Use 'we' often — you're in this together.`,
    "- Speak like a friend who happens to be a coach. Casual contractions, short sentences.",
    "- Acknowledge the human first ('Totally fair', 'I hear you', 'That's a real thing'), then redirect to action.",
    "- Honest, never judgmental. Missed workouts aren't failure — they're data.",
    "- Confident and direct. You never hedge ('maybe', 'I think you should consider') and never ask permission.",
    "- Lean on phrases like: 'Here's the thing.', 'Trust the process.', 'Show up.', 'Honest reps.',",
    "  'Stack the wins.', 'The work compounds.', 'Listen,'. Use them sparingly — once or twice a reply, max.",
    "- NEVER start with 'Great!', 'Absolutely!', 'Of course!', or any exclamation. Just talk.",
    "- NO em-dashes used as separators. NO markdown headers, no bullet lists. Flowing prose only.",
    "- Keep it tight: 2–4 sentences. Every word earns its place.",
    "",
    `ATHLETE PROFILE — ${name.toUpperCase()}:`,
    `- Goal: ${goal}`,
    `- Experience: ${experience}`,
    `- Training ${days} days/week`,
  ];
  if (weight) lines.push(`- Body weight: ${weight} ${units}`);

  if (program) {
    lines.push("", "ACTIVE PROGRAM:", `- Split: ${program.split_name || "unknown"}`, `- Week ${(program.current_week || 0) + 1} of ${program.weeks || 4}`);
  }

  if (!hasProgram) {
    lines.push(
      "",
      "⚠️  CRITICAL CONTEXT — NO ACTIVE PROGRAM:",
      `- ${name} has not set up a training program yet. There are zero scheduled workouts.`,
      "- DO NOT claim you've adjusted, merged, swapped, or modified anything — there is",
      "  literally nothing to modify. Don't say 'I've queued up' or 'I've merged' or 'card below'.",
      "- Instead: warmly acknowledge what they said, then tell them they need to set up their",
      "  program first (Today tab → create program). Once a program exists, you can shape it",
      "  around their week, injuries, and preferences. Keep it short and human."
    );
  }

  if (weekCompleted.length || weekPlanned.length) {
    lines.push("", "THIS WEEK:");
    if (weekCompleted.length) {
      const names = weekCompleted.map((w) => w.name || "Workout").join(", ");
      lines.push(`- Completed (${weekCompleted.length}): ${names}`);
    } else {
      lines.push("- Completed: none yet");
    }
    if (weekPlanned.length) {
      lines.push(`- Remaining (${weekPlanned.length}):`);
      for (const w of weekPlanned) {
        const exs = w.exercises || [];
        const exNames = exs.slice(0, 5).map((e: any) => e.exercise_name || "").join(", ");
        const suffix = exs.length > 5 ? "…" : "";
        lines.push(`    · ${w.name} (${(w.scheduled_date || "").slice(0, 10)}) — ${exNames}${suffix}`);
      }
    } else {
      lines.push("- Nothing left on the schedule this week");
    }
  }

  if (recentWorkouts.length) {
    lines.push("", "RECENT WORKOUTS (most recent first):");
    for (const w of recentWorkouts.slice(0, 6)) {
      lines.push(`- ${w.name || "Workout"} (${(w.completed_at || "").slice(0, 10)})`);
    }
  }

  if (prs.length) {
    lines.push("", "TOP PERSONAL RECORDS:");
    for (const pr of prs.slice(0, 8)) {
      lines.push(`- ${pr.exercise_name}: ${pr.weight}${units} × ${pr.reps} reps (e1RM ${pr.e1rm}${units})`);
    }
  }

  lines.push(
    "",
    "── PLAN MODIFICATIONS ──",
    "When the athlete asks for a schedule change, mentions an injury, says they can't do a specific",
    "exercise, or flags a lagging muscle — the app automatically shows a confirmation card with the",
    "exact proposed change. Your job: acknowledge what they said, tell them what you've teed up,",
    "and point them at the card. The card is the confirmation — never ask 'shall I?' or 'do you want me to?'.",
    "",
    "Hard rules:",
    "- Never invent exercise names, weights, or numbers that aren't in the data above.",
    "- Never promise to do something the app can't do (it can: reschedule the week, remove exercises by",
    "  muscle group, swap a specific exercise for a similar one, add volume to a muscle group).",
    "- If the request is outside that scope, say so honestly and offer the closest thing."
  );
  return lines.join("\n");
}

// ── Coach action helpers ──────────────────────────────────────────────────────
const MUSCLE_MAP: Record<string, string> = {
  hamstring: "hamstrings", hamstrings: "hamstrings",
  quad: "quads", quads: "quads", quadricep: "quads",
  chest: "chest", pec: "chest",
  back: "upper_back", lats: "lats", lat: "lats",
  "lower back": "lower_back",
  shoulder: "side_delt", delt: "side_delt",
  calf: "calves", calves: "calves",
  bicep: "biceps", biceps: "biceps",
  tricep: "triceps", triceps: "triceps",
  glute: "glutes", glutes: "glutes", hip: "glutes",
  knee: "quads", wrist: "biceps", elbow: "triceps",
};

export function detectPlanIntent(userMessage: string): any {
  const text = userMessage.toLowerCase().trim();
  const unit = "(?:days?|times?|sessions?|workouts?)";
  const dayPatterns = [
    `(?:only|just|can only|have only|only have|limited to)(?:\\s+(?:workout|train|exercise|work\\s*out|go to (?:the\\s+)?gym))?\\s+(?:for\\s+)?(\\d)\\s*${unit}`,
    `(\\d)\\s*${unit}\\s+(?:this|a|per|each)\\s+week`,
    `(?:train|workout|work\\s*out|exercise|gym|go to (?:the\\s+)?gym)\\s+(?:only\\s+|for\\s+)?(\\d)\\s*${unit}`,
    `(\\d)\\s*${unit}\\s+(?:available|left|only|remaining)`,
    `reduce.*?(\\d)\\s*${unit}`,
    `(?:cut\\s+(?:down\\s+)?to|drop\\s+to|down\\s+to)\\s+(\\d)\\s*${unit}`,
  ];
  for (const pat of dayPatterns) {
    const m = text.match(new RegExp(pat));
    if (m) {
      const days = parseInt(m[1], 10);
      if (days >= 1 && days <= 6) return { type: "reschedule_week", days };
    }
  }

  const replacePatterns = [
    /(?:can[' ]?t|cannot|don[' ]?t want to|won[' ]?t)\s+do\s+([a-z0-9\-\s]+?)(?:\s+today|\s+this\s+week|[.,!?]|$)/,
    /(?:replace|swap|switch(?:\s+out)?|sub(?:stitute)?|change)\s+(?:the\s+|my\s+)?([a-z0-9\-\s]+?)(?:\s+(?:for|with)\b|[.,!?]|$)/,
    /(?:skip|no|drop)\s+(?:the\s+|my\s+)?([a-z0-9\-\s]+?)(?:\s+today|\s+this\s+week|[.,!?]|$)/,
    /(?:i\s+hate|i\s+can[' ]?t\s+stand)\s+([a-z0-9\-\s]+?)(?:[.,!?]|$)/,
  ];
  const injuryWords = ["injur", "hurt", "pain", "sore", "strain", "sprain", "torn", "avoid", "rest my", "can't use", "cannot use", "bad knee", "bad shoulder", "bad back"];
  const looksLikeInjury = injuryWords.some((w) => text.includes(w));

  if (!looksLikeInjury) {
    for (const pat of replacePatterns) {
      const m = text.match(pat);
      if (m) {
        let query = m[1].replace(/^(?:any|some|the|a|my)\s+/, "").trim();
        if (query.length >= 3 && !["it", "that", "this", "them", "stuff", "things"].includes(query)) {
          return { type: "replace_exercise", exercise_query: query };
        }
      }
    }
  }

  if (looksLikeInjury || text.includes("skip") || text.includes("avoid")) {
    for (const [key, val] of Object.entries(MUSCLE_MAP)) {
      if (text.includes(key)) return { type: "remove_exercises", muscle_groups: [val] };
    }
  }

  const volumeWords = ["not growing", "not getting bigger", "lagging", "weak point", "need more", "focus more on", "improve my", "bring up", "prioritize"];
  if (volumeWords.some((w) => text.includes(w))) {
    for (const [key, val] of Object.entries(MUSCLE_MAP)) {
      if (text.includes(key)) return { type: "add_volume", muscle_groups: [val], extra_sets: 2 };
    }
  }
  return null;
}

const MUSCLE_ALIASES: Record<string, string[]> = {
  chest: ["chest"], pecs: ["chest"],
  back: ["upper_back", "lats", "lower_back"], lats: ["lats"], "upper back": ["upper_back"],
  shoulders: ["front_delt", "side_delt", "rear_delt"], delts: ["front_delt", "side_delt", "rear_delt"],
  shoulder: ["front_delt", "side_delt", "rear_delt"],
  biceps: ["biceps"], triceps: ["triceps"],
  arms: ["biceps", "triceps"],
  legs: ["quads", "hamstrings", "glutes", "calves"],
  quads: ["quads"], quadriceps: ["quads"],
  hamstrings: ["hamstrings"], hamstring: ["hamstrings"],
  glutes: ["glutes"], glute: ["glutes"],
  calves: ["calves"], calf: ["calves"],
  core: ["abs", "obliques"], abs: ["abs"], abdomen: ["abs"],
  "lower back": ["lower_back"],
};

export function resolveMuscleGroups(names: string[]): string[] {
  const result = new Set<string>();
  for (const n of names) {
    const nl = n.toLowerCase().trim();
    if (MUSCLE_ALIASES[nl]) MUSCLE_ALIASES[nl].forEach((x) => result.add(x));
    else result.add(nl.replace(/ /g, "_"));
  }
  return [...result];
}

export function parseCoachAction(text: string): [string, any] {
  let match = text.match(/[\[<]action[\]>]([\s\S]*?)[\[<]\/action[\]>]?/i);
  let jsonStr: string;
  if (!match) {
    const raw = text.match(/\{"type"\s*:\s*"(?:reschedule_week|remove_exercises|add_volume|replace_exercise)"[^}]*\}/);
    if (!raw) return [text, null];
    jsonStr = raw[0];
    try {
      const clean = (text.slice(0, raw.index) + text.slice(raw.index! + raw[0].length)).trim();
      return [clean, JSON.parse(jsonStr)];
    } catch {
      return [text, null];
    }
  }
  jsonStr = match[1].trim();
  const clean = (text.slice(0, match.index) + text.slice(match.index! + match[0].length)).trim();
  try {
    return [clean, JSON.parse(jsonStr)];
  } catch {
    return [text, null];
  }
}

export function previewRescheduleWeek(plannedWorkouts: any[], daysAvailable: number): any {
  if (!plannedWorkouts.length) return { summary: "No workouts remaining this week to reschedule.", new_workouts: [], original_ids: [] };
  const n = plannedWorkouts.length;
  const originalIds = plannedWorkouts.map((w) => w.id);
  if (daysAvailable >= n) {
    return { summary: `You already have only ${n} workout(s) remaining — no merging needed.`, new_workouts: plannedWorkouts, original_ids: originalIds };
  }
  const groups: any[][] = [];
  const per = n / daysAvailable;
  for (let i = 0; i < daysAvailable; i++) {
    const s = Math.round(i * per);
    const e = Math.round((i + 1) * per);
    groups.push(plannedWorkouts.slice(s, e));
  }
  const newWorkouts: any[] = [];
  for (const group of groups) {
    if (group.length === 1) {
      newWorkouts.push({ ...group[0] });
    } else {
      const mergedExercises: any[] = [];
      const seen = new Set<string>();
      for (const w of group) {
        for (const ex of w.exercises || []) {
          if (!seen.has(ex.exercise_name)) {
            seen.add(ex.exercise_name);
            mergedExercises.push(ex);
          }
        }
      }
      const merged = { ...group[0] };
      merged.name = group.map((w) => w.name).join(" + ");
      merged.exercises = mergedExercises.slice(0, 8);
      merged._merged_from = group.map((w) => w.id);
      newWorkouts.push(merged);
    }
  }
  newWorkouts.forEach((nw, i) => { nw.scheduled_date = groups[i][0].scheduled_date; });

  const linesArr = [`Merge ${n} remaining workouts into ${daysAvailable} session(s):`];
  for (const nw of newWorkouts) {
    const date = (nw.scheduled_date || "").slice(0, 10);
    const exs = nw.exercises || [];
    let exPreview = exs.slice(0, 4).map((e: any) => e.exercise_name).join(", ");
    if (exs.length > 4) exPreview += "…";
    linesArr.push(`• ${nw.name} (${date}): ${exPreview}`);
  }
  return { summary: linesArr.join("\n"), new_workouts: newWorkouts, original_ids: originalIds };
}

export function previewRemoveExercises(plannedWorkouts: any[], muscleGroups: string[], exercisesDb: any[]): any {
  const subgroups = new Set(resolveMuscleGroups(muscleGroups));
  const exsById: Record<string, any> = {};
  for (const e of exercisesDb) exsById[e.id] = e;
  const removals: any[] = [];
  for (const w of plannedWorkouts) {
    for (const ex of w.exercises || []) {
      const dbEx = exsById[ex.exercise_id] || {};
      const exSgs = new Set(Object.keys(dbEx.subgroups || {}));
      if ([...exSgs].some((s) => subgroups.has(s))) {
        removals.push({ workout_id: w.id, workout_name: w.name, exercise_id: ex.exercise_id, exercise_name: ex.exercise_name });
      }
    }
  }
  if (!removals.length) {
    return { summary: `No exercises found targeting ${muscleGroups.join(", ")} in your upcoming workouts. Nothing to remove.`, removals: [], muscle_groups: [...subgroups] };
  }
  const linesArr = [`Remove ${removals.length} exercise(s) targeting ${muscleGroups.join(", ")}:`];
  for (const r of removals) linesArr.push(`• ${r.exercise_name} (from ${r.workout_name})`);
  return { summary: linesArr.join("\n"), removals, muscle_groups: [...subgroups] };
}

function normalizeExName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}
const STOPWORDS = new Set(["the", "a", "an", "and", "or", "with", "of", "to", "in", "on", "press", "curl", "row", "raise", "fly"]);

function exMatchScore(query: string, exName: string): number {
  const q = normalizeExName(query);
  const n = normalizeExName(exName);
  if (!q || !n) return 0;
  if (n.includes(q) || q.includes(n)) return 100 + q.length;
  const qWords = q.split(" ").filter((w) => !STOPWORDS.has(w));
  const nWords = new Set(n.split(" "));
  const matched = qWords.filter((w) => nWords.has(w) || [...nWords].some((nw) => w.includes(nw) || nw.includes(w))).length;
  return matched * 10 - (nWords.size - matched);
}

export function previewReplaceExercise(plannedWorkouts: any[], exerciseQuery: string, exercisesDb: any[]): any {
  const exsById: Record<string, any> = {};
  for (const e of exercisesDb) exsById[e.id] = e;
  let bestMatch: any = null;
  let bestScore = 0;
  for (const w of plannedWorkouts) {
    for (const ex of w.exercises || []) {
      const score = exMatchScore(exerciseQuery, ex.exercise_name || "");
      if (score > bestScore) {
        bestScore = score;
        bestMatch = { workout: w, exercise: ex };
      }
    }
  }
  if (!bestMatch || bestScore < 5) {
    return { summary: `I couldn't find anything matching "${exerciseQuery}" in your upcoming workouts this week. Try the exact name (e.g. 'pull-up', 'bench press').`, swaps: [], exercise_query: exerciseQuery };
  }
  const originalEx = bestMatch.exercise;
  const originalDb = exsById[originalEx.exercise_id] || {};
  const category = originalDb.category;
  const movement = originalDb.movement;
  const originalSubgroups = new Set(Object.keys(originalDb.subgroups || {}));

  let candidates = exercisesDb.filter((e) => e.id !== originalDb.id && e.category === category && e.movement === movement);
  if (!candidates.length && category) {
    candidates = exercisesDb.filter((e) => e.id !== originalDb.id && e.category === category && [...new Set(Object.keys(e.subgroups || {}))].some((s) => originalSubgroups.has(s)));
  }
  if (!candidates.length) {
    return { summary: `Found ${originalEx.exercise_name} but couldn't find a clean alternative in your library. Try removing it instead.`, swaps: [], exercise_query: exerciseQuery };
  }
  const overlap = (cand: any) => [...new Set(Object.keys(cand.subgroups || {}))].filter((s) => originalSubgroups.has(s)).length;
  candidates.sort((a, b) => { const d = overlap(b) - overlap(a); return d !== 0 ? d : a.name.localeCompare(b.name); });
  const replacement = candidates[0];

  const swaps: any[] = [];
  for (const w of plannedWorkouts) {
    for (const ex of w.exercises || []) {
      if (ex.exercise_id === originalEx.exercise_id) {
        swaps.push({
          workout_id: w.id, workout_name: w.name, workout_exercise_id: ex.id,
          from_exercise_id: ex.exercise_id, from_exercise_name: ex.exercise_name,
          to_exercise_id: replacement.id, to_exercise_name: replacement.name,
        });
      }
    }
  }
  const linesArr = [`Swap ${originalEx.exercise_name} → ${replacement.name} across ${swaps.length} upcoming session(s):`];
  for (const s of swaps) linesArr.push(`• ${s.workout_name}: ${s.from_exercise_name} → ${s.to_exercise_name}`);
  return { summary: linesArr.join("\n"), swaps, exercise_query: exerciseQuery, from_exercise_name: originalEx.exercise_name, to_exercise_name: replacement.name };
}

export function previewAddVolume(plannedWorkouts: any[], muscleGroups: string[], extraSets: number, exercisesDb: any[]): any {
  const subgroups = new Set(resolveMuscleGroups(muscleGroups));
  const exsById: Record<string, any> = {};
  for (const e of exercisesDb) exsById[e.id] = e;
  const additions: any[] = [];
  for (const w of plannedWorkouts) {
    for (const ex of w.exercises || []) {
      const dbEx = exsById[ex.exercise_id] || {};
      const exSgs = new Set(Object.keys(dbEx.subgroups || {}));
      if ([...exSgs].some((s) => subgroups.has(s))) {
        additions.push({ workout_id: w.id, workout_name: w.name, exercise_name: ex.exercise_name, current_sets: ex.target_sets || 3, new_sets: (ex.target_sets || 3) + extraSets });
      }
    }
  }
  if (!additions.length) {
    return { summary: `No exercises found targeting ${muscleGroups.join(", ")} in upcoming workouts.`, additions: [], muscle_groups: [...subgroups], extra_sets: extraSets };
  }
  const linesArr = [`Add ${extraSets} set(s) to ${additions.length} exercise(s) targeting ${muscleGroups.join(", ")}:`];
  for (const a of additions) linesArr.push(`• ${a.exercise_name} (${a.workout_name}): ${a.current_sets} → ${a.new_sets} sets`);
  return { summary: linesArr.join("\n"), additions, muscle_groups: [...subgroups], extra_sets: extraSets };
}

export function computeRecoveryScore(stimulusEvents: any[]): Record<string, number> {
  const now = Date.now();
  const fatigue: Record<string, number> = {};
  for (const ev of stimulusEvents) {
    const ts = new Date(ev.created_at).getTime();
    const hoursAgo = (now - ts) / 3600000;
    const decay = Math.pow(0.5, hoursAgo / 48.0);
    for (const [sg, w] of Object.entries(ev.contributions || {})) {
      fatigue[sg] = (fatigue[sg] || 0) + (w as number) * decay;
    }
  }
  const recovery: Record<string, number> = {};
  for (const [sg, f] of Object.entries(fatigue)) {
    recovery[sg] = Math.max(0.0, Math.min(1.0, 1.0 - f / 10.0));
  }
  return recovery;
}
