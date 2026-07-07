# GymTrack

A fast, mobile-first PWA for serious gym progress tracking — now a **single Next.js app** (frontend + backend) deployed on Vercel.

Previously this was a React (CRA) frontend on Vercel + a FastAPI backend on Render. The Render backend cold-started slowly, so the whole app felt sluggish on open. This migration folds the entire backend into Next.js **Route Handlers** (`app/api/**`) running on Vercel's fast serverless runtime — same origin, no cold external service.

## Stack

- **Next.js 16 (App Router)** — UI + API in one deployment
- **Supabase** — Postgres + Auth (Google OAuth) + Storage (progress photos)
- **Groq** — AI weekly digests, coach chat, and AI split generation
- **Tailwind + shadcn/ui + Recharts** — same design system as before

## Features

Everything from the original app — program generation, mesocycles, adaptive recommendations, plateau detection, recovery scoring, deterministic + AI insights, the AI coach with plan-modification cards, progress photos, body tracking, PWA/offline set queue — **plus two new ones**:

- **Quick-log any exercise** — open any exercise in the Library and tap **“Log this exercise”** to jump straight into a freestyle logging session (no program required).
- **Custom workouts** — build a session from hand-picked exercises with your own sets/rep ranges (`/workout/new`), then start it immediately.
- **Swap an exercise** — in an active workout, tap the swap (↻) icon on any exercise to see 2–3 equivalent alternatives that hit the same muscles; pick one and it replaces the exercise in place, keeping your sets/reps/rest.
- **Full body measurements** — log height (once), weight, body fat, and circumferences (neck, shoulders, chest, waist, belly, hips, bicep, forearm, wrist, thigh, calf) from **Settings**. See `supabase_body_measurements.sql` for the extra columns.

## Environment variables

Variable names are unchanged from the original apps so existing Vercel config keeps working.

**Client (browser)** — exposed to the bundle via `next.config.js` `env`:
- `REACT_APP_SUPABASE_URL`
- `REACT_APP_SUPABASE_ANON_KEY`

**Server (API routes)** — same names the FastAPI backend used:
- `SUPABASE_PROJECT_URL` *(falls back to `REACT_APP_SUPABASE_URL` if unset — same project)*
- `SUPABASE_SERVICE_KEY` *(service-role key — **must be added to Vercel**; it used to live on Render)*
- `GROQ_API_KEY` *(**must be added to Vercel**; used to live on Render)*

## Local development

```bash
cp .env.example .env   # fill in your values
npm install
npm run dev            # http://localhost:3000
```

## Deploying on Vercel

This app lives at the **repo root** (not `frontend/`). If your Vercel project was pointed at `frontend/`, set **Root Directory** back to `.` and it will auto-detect Next.js. Add `SUPABASE_SERVICE_KEY` and `GROQ_API_KEY` to the project's environment variables, then deploy.

## Supabase storage

Progress photos need a public `progress-photos` bucket and the `progress_photos` table — see `supabase_progress_photos.sql`.
