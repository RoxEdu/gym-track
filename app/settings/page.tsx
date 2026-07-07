"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import ProtectedRoute from "@/components/ProtectedRoute";
import AppShell from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LogOut, Plus, RefreshCw, Check } from "lucide-react";

// Body measurement fields shown in the log form. Weight/body-fat first, then
// circumferences head-to-toe. All circumferences are centimetres; weight is kg.
const MEASUREMENTS = [
  { key: "weight_kg", label: "Weight", unit: "kg" },
  { key: "body_fat_pct", label: "Body fat", unit: "%" },
  { key: "neck_cm", label: "Neck", unit: "cm" },
  { key: "shoulders_cm", label: "Shoulders", unit: "cm" },
  { key: "chest_cm", label: "Chest", unit: "cm" },
  { key: "waist_cm", label: "Waist", unit: "cm" },
  { key: "belly_cm", label: "Belly", unit: "cm" },
  { key: "hips_cm", label: "Hips", unit: "cm" },
  { key: "bicep_cm", label: "Bicep", unit: "cm" },
  { key: "forearm_cm", label: "Forearm", unit: "cm" },
  { key: "wrist_cm", label: "Wrist", unit: "cm" },
  { key: "thigh_cm", label: "Thigh", unit: "cm" },
  { key: "calf_cm", label: "Calf", unit: "cm" },
];

function OptionRow({ label, value, options, onChange }: any) {
  return (
    <div>
      <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-1.5">{label}</div>
      <div className="flex gap-2 flex-wrap">
        {options.map((o: any) => (
          <button key={o.value} onClick={() => onChange(o.value)} className={`px-3 py-2 rounded-xl border-2 text-xs font-mono transition-all ${value === o.value ? "border-primary bg-primary/5 text-primary" : "border-border text-muted-foreground hover:border-primary/40"}`}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}

function SettingsInner() {
  const { user, logout, refresh } = useAuth();
  const [splits, setSplits] = useState<any[]>([]);
  const [body, setBody] = useState<any[]>([]);
  const [measure, setMeasure] = useState<any>({});
  const [savingBody, setSavingBody] = useState(false);
  const [height, setHeight] = useState("");
  const [savingHeight, setSavingHeight] = useState(false);
  const [heightSaved, setHeightSaved] = useState(false);
  const [redistributing, setRedistributing] = useState(false);
  const [redistributeMsg, setRedistributeMsg] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const [profile, setProfile] = useState<any>({
    goal: user?.goal || "hypertrophy",
    experience: user?.experience || "intermediate",
    units: user?.units || "kg",
    days_per_week: user?.days_per_week || 4,
  });

  const p = (update: any) => setProfile((prev: any) => ({ ...prev, ...update }));

  const profileChanged =
    profile.goal !== user?.goal ||
    profile.experience !== user?.experience ||
    profile.units !== user?.units ||
    profile.days_per_week !== user?.days_per_week;

  const load = async () => {
    const [s, b] = await Promise.all([api.get("/splits"), api.get("/body")]);
    setSplits(s.data);
    setBody(b.data);
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (user?.height_cm != null) setHeight(String(user.height_cm));
  }, [user?.height_cm]);

  useEffect(() => {
    setProfile({
      goal: user?.goal || "hypertrophy",
      experience: user?.experience || "intermediate",
      units: user?.units || "kg",
      days_per_week: user?.days_per_week || 4,
    });
  }, [user?.goal, user?.experience, user?.units, user?.days_per_week]);

  const saveProfile = async () => {
    setSaving(true);
    try {
      await api.put("/profile", profile);
      await refresh();
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally { setSaving(false); }
  };

  const switchSplit = async (split_id: string) => {
    await api.post("/programs", { split_id, weeks: 4 });
    await refresh();
  };

  const saveBody = async () => {
    const payload: any = {};
    for (const m of MEASUREMENTS) {
      const raw = measure[m.key];
      if (raw !== undefined && raw !== "" && !isNaN(parseFloat(raw))) payload[m.key] = parseFloat(raw);
    }
    if (Object.keys(payload).length === 0) return;
    setSavingBody(true);
    try {
      await api.post("/body", payload);
      setMeasure({});
      await load();
      refresh();
    } finally { setSavingBody(false); }
  };

  const saveHeight = async () => {
    const h = parseFloat(height);
    if (isNaN(h)) return;
    setSavingHeight(true);
    try {
      await api.put("/profile", { height_cm: h });
      await refresh();
      setHeightSaved(true);
      setTimeout(() => setHeightSaved(false), 2000);
    } finally { setSavingHeight(false); }
  };

  const redistribute = async () => {
    setRedistributing(true);
    setRedistributeMsg(null);
    try {
      const r = await api.post("/programs/redistribute");
      const n = r.data?.redistributed || 0;
      setRedistributeMsg(n > 0 ? `Rescheduled ${n} missed workout${n > 1 ? "s" : ""}` : "No missed workouts found");
    } catch {
      setRedistributeMsg("Failed — try again");
    } finally { setRedistributing(false); }
  };

  return (
    <div className="max-w-2xl mx-auto px-5 py-6 space-y-5" data-testid="settings-page">
      <div>
        <div className="text-xs font-mono uppercase tracking-[0.4em] text-primary mb-1">/ profile</div>
        <h1 className="font-display text-3xl font-bold">{user?.name}</h1>
        <div className="text-xs font-mono text-muted-foreground">{user?.email}</div>
      </div>

      <div className="bg-card border border-border rounded-xl p-4 space-y-4">
        <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">Edit profile</div>
        <OptionRow label="Goal" value={profile.goal} onChange={(v: string) => p({ goal: v })} options={[{ value: "hypertrophy", label: "Hypertrophy" }, { value: "strength", label: "Strength" }, { value: "recomp", label: "Recomp" }, { value: "cut", label: "Fat Loss" }]} />
        <OptionRow label="Experience" value={profile.experience} onChange={(v: string) => p({ experience: v })} options={[{ value: "beginner", label: "Beginner" }, { value: "intermediate", label: "Intermediate" }, { value: "advanced", label: "Advanced" }]} />
        <OptionRow label="Units" value={profile.units} onChange={(v: string) => p({ units: v })} options={[{ value: "kg", label: "Metric (kg)" }, { value: "lbs", label: "Imperial (lbs)" }]} />
        <div>
          <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-1.5">Days per week</div>
          <div className="flex gap-2">
            {[3, 4, 5, 6].map((d) => (
              <button key={d} onClick={() => p({ days_per_week: d })} className={`flex-1 py-3 rounded-xl border-2 font-mono text-lg font-bold transition-all ${profile.days_per_week === d ? "border-primary bg-primary/5 text-primary" : "border-border hover:border-primary/40"}`}>{d}</button>
            ))}
          </div>
        </div>
        <Button onClick={saveProfile} disabled={saving || !profileChanged} className="w-full font-mono uppercase tracking-wider">
          {saved ? <><Check size={14} className="mr-1.5" />Saved</> : saving ? "Saving…" : "Save changes"}
        </Button>
      </div>

      <div className="bg-card border border-border rounded-xl p-4">
        <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-1">Missed workouts</div>
        <p className="text-xs text-muted-foreground font-mono mb-3">Pushes any overdue sessions to the next available days.</p>
        <Button onClick={redistribute} disabled={redistributing} variant="outline" className="w-full font-mono uppercase tracking-wider">
          <RefreshCw size={14} className={`mr-2 ${redistributing ? "animate-spin" : ""}`} />
          {redistributing ? "Rescheduling…" : "Redistribute missed"}
        </Button>
        {redistributeMsg && <p className="text-xs font-mono text-muted-foreground mt-2 text-center">{redistributeMsg}</p>}
      </div>

      <div className="bg-card border border-border rounded-xl p-4">
        <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-1">Height (set once)</div>
        <div className="flex gap-2 items-center">
          <Input placeholder="Height (cm)" type="number" inputMode="decimal" value={height} onChange={(e: any) => setHeight(e.target.value)} className="bg-secondary border-border" data-testid="body-height-input" />
          <Button onClick={saveHeight} disabled={savingHeight} variant="outline" className="font-mono whitespace-nowrap px-4" data-testid="body-height-save-btn">
            {heightSaved ? <Check size={16} /> : savingHeight ? "…" : "Save"}
          </Button>
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl p-4">
        <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-3">Log body measurements</div>
        <div className="grid grid-cols-2 gap-2">
          {MEASUREMENTS.map((m) => (
            <div key={m.key}>
              <label className="text-[9px] font-mono uppercase tracking-widest text-muted-foreground">{m.label} ({m.unit})</label>
              <Input
                placeholder={m.unit}
                type="number"
                inputMode="decimal"
                value={measure[m.key] ?? ""}
                onChange={(e: any) => setMeasure((prev: any) => ({ ...prev, [m.key]: e.target.value }))}
                className="bg-secondary border-border mt-0.5"
                data-testid={`body-input-${m.key}`}
              />
            </div>
          ))}
        </div>
        <Button onClick={saveBody} disabled={savingBody} className="w-full mt-3 bg-primary text-primary-foreground font-mono uppercase tracking-wider" data-testid="body-save-btn">
          <Plus size={16} className="mr-1.5" />{savingBody ? "Saving…" : "Log measurements"}
        </Button>
        {body.length > 0 && (
          <div className="mt-4 space-y-1.5 max-h-52 overflow-y-auto">
            {body.slice(0, 10).map((b) => (
              <div key={b.id} className="text-[11px] font-mono text-muted-foreground border-t border-border/60 pt-1.5">
                <div className="text-foreground/70">{new Date(b.recorded_at).toLocaleDateString()}</div>
                <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                  {MEASUREMENTS.filter((m) => b[m.key] != null).map((m) => (
                    <span key={m.key}>{m.label} {b[m.key]}{m.unit === "%" ? "%" : m.unit}</span>
                  ))}
                  {b.arm_cm != null && <span>Arm {b.arm_cm}cm</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-card border border-border rounded-xl p-4">
        <div className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground mb-2">Switch split / regenerate program</div>
        <div className="space-y-2">
          {splits.map((s) => (
            <button key={s.id} onClick={() => switchSplit(s.id)} data-testid={`switch-split-${s.id}`} className="w-full text-left p-3 border border-border rounded-xl hover:border-primary/50 transition-colors">
              <div className="flex justify-between items-center">
                <div className="font-display text-sm font-semibold">{s.name}</div>
                <div className="text-[10px] font-mono text-muted-foreground">{s.days_per_week}d/wk</div>
              </div>
              {s.description && <div className="text-xs text-muted-foreground mt-0.5">{s.description}</div>}
            </button>
          ))}
        </div>
      </div>

      <Button onClick={logout} variant="outline" className="w-full font-mono uppercase tracking-wider" data-testid="logout-btn">
        <LogOut size={14} className="mr-2" />Sign out
      </Button>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <ProtectedRoute>
      <AppShell>
        <SettingsInner />
      </AppShell>
    </ProtectedRoute>
  );
}
