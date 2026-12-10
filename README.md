# 🎬 Epic Narrator

Type the most boring moment of your day. An overdramatic narrator turns it into a blockbuster: an epic script by **Claude**, a voiceover by **ElevenLabs**, and a hand-drawn cartoon animation (animated SVG, also by Claude), shown on a live wall with applause.

Built for Supabase Builder Day.

## How it works

```
prompt ──► Edge Function `narrate`
            1. Claude (claude-sonnet-5-5) → title + 40-word script + scene plan
            2. ElevenLabs TTS → mp3 → Supabase Storage (`audio` bucket)
            3. insert row (status=animating) → respond immediately
            4. background: Claude → animated SVG synced to the audio length → update row
Frontend (Vite + React)
            - Realtime subscription on `narrations` → live "Now showing" wall
            - `clap()` RPC for applause, /n/:id share pages
```

Supabase features used: Postgres + RLS, Edge Functions (with `EdgeRuntime.waitUntil`), Storage, Realtime, RPC.

## Setup

```bash
# 1. Database (or paste the SQL file into the Supabase SQL editor)
npx supabase link --project-ref <ref>
npx supabase db push

# 2. Secrets + function
npx supabase secrets set ANTHROPIC_API_KEY=... ELEVENLABS_API_KEY=...
#    optional: ELEVENLABS_VOICE_ID=... CLAUDE_MODEL=... RATE_LIMIT_PER_10MIN=8
npx supabase functions deploy narrate --no-verify-jwt

# 3. Frontend
cd web
cp .env.example .env.local   # fill in project URL + anon/publishable key
npm install && npm run dev
```

Deploy `web/` to Vercel (root directory `web`, set the two `VITE_` env vars).
