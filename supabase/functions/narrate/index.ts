// Epic Narrator: boring moment -> epic script (Claude) -> voice (ElevenLabs) -> animated SVG (Claude)
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const MODEL = Deno.env.get("CLAUDE_MODEL") ?? "claude-sonnet-5-5";
// The cast: ElevenLabs premade voices, each with a narrator persona Claude writes for.
type Voice = { id: string; name: string; persona: string };
const DEFAULT_VOICE: Voice = { id: "JBFqnCBsd6RMkjVDRZzb", name: "George", persona: "a warm British nature-documentary narrator" };
const VOICES: Voice[] = [
  DEFAULT_VOICE,
  { id: "nPczCjzI2devNBz1zQrb", name: "Brian", persona: "a deep American movie-trailer announcer" },
  { id: "onwK4e9ZLuTAKqWW03F9", name: "Daniel", persona: "a deadly serious British breaking-news anchor" },
  { id: "pNInz6obpgDQGcFmaJgB", name: "Adam", persona: "a booming sports commentator calling the play of the century" },
  { id: "XB0fDUnXU5powFXDhCwa", name: "Charlotte", persona: "a sultry 1940s film-noir detective" },
];
const pickVoice = () => VOICES[Math.floor(Math.random() * VOICES.length)];
const TTS_MODEL = Deno.env.get("ELEVENLABS_MODEL") ?? "eleven_v4"; // supports [audio tags]
const TTS_FALLBACK = "eleven_multilingual_v2";
const RATE_LIMIT = Number(Deno.env.get("RATE_LIMIT_PER_10MIN") ?? "8");

const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY
const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

class RefusalError extends Error {}

// One Claude call. Server-side fallback re-runs a declined request on another model.
async function claude(params: Record<string, unknown>): Promise<string> {
  // deno-lint-ignore no-explicit-any
  const res: any = await anthropic.beta.messages.create({
    model: MODEL,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    ...params,
  // deno-lint-ignore no-explicit-any
  } as any);
  if (res.stop_reason === "refusal") throw new RefusalError("refused");
  // deno-lint-ignore no-explicit-any
  return res.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
}

// ---------- Step 1: the script ----------
const SCRIPT_SYSTEM = `You are the world's most overdramatic narrator: half nature-documentary, half movie-trailer voice.
The user gives you a mundane, everyday moment. Turn it into an absurdly epic narration.

Rules:
- narration: 35-50 spoken words, written to be read aloud. Short punchy sentences. Use pauses ("..."), one dramatic reveal, and a funny anticlimactic final line.
- The narration is performed by an expressive voice model that understands audio tags in square brackets. Direct the performance with 4-7 tags, each placed right before the words it affects. Make the emotional arc swing wildly for comedy: e.g. open with [Deep, gravelly movie-trailer voice], build with [whispers] or [Building intensity], peak with [shouting] or [gasps], then deflate with [sighs], [deadpan] or [laughs]. Other good tags: [excited], [nervously], [Brief pause], [sarcastic], [crying], [mischievously].
- Use CAPS on one or two words for emphasis. Never describe emotions outside of brackets (anything outside brackets is spoken aloud).
- Also add 1-2 sound-effect tags at the biggest dramatic beats, on their own between sentences, e.g. [explosion], [thunder rumbling], [crowd applause], [Gong sounds], [door slams], [dramatic orchestral hit]. Great comic move: a huge sound effect right before the anticlimax, or a lone [clapping] at the very end.
- Keep voice tags and sound tags clearly different: voice tags describe HOW the narrator speaks; sound tags name a noise in the world. Never put a sound-effect word inside a voice tag.
- title: a movie-poster title, 2-5 words.
- visual_plan: 3-4 scenes for a simple cartoon animator, one line each, describing what is on screen in order. Concrete objects and simple characters only.
- Keep it PG-13 and good-natured. Never name or mock real private individuals.
- If the moment is hateful, sexual, or cruel, narrate instead the narrator's dignified refusal to narrate such a thing.`;

type Script = { title: string; narration: string; visual_plan: string };

async function writeScript(prompt: string, voice: Voice): Promise<Script> {
  const text = await claude({
    max_tokens: 4000,
    system: SCRIPT_SYSTEM,
    output_config: {
      effort: "low",
      format: {
        type: "json_schema",
        schema: {
          type: "object",
          properties: {
            title: { type: "string" },
            narration: { type: "string" },
            visual_plan: { type: "string" },
          },
          required: ["title", "narration", "visual_plan"],
          additionalProperties: false,
        },
      },
    },
    messages: [{
      role: "user",
      content: `Today's narrator is ${voice.persona}. Write the narration in that persona's style and pick audio tags that fit it.\nThe moment: ${prompt}`,
    }],
  });
  return JSON.parse(text);
}

// ---------- Step 2: the voice ----------
// "[whispers] It was... [shouting] DARK" -> "It was... DARK" (for display, animator and fallback TTS)
const stripTags = (s: string) => s.replace(/\[[^\]]*\]/g, " ").replace(/\s{2,}/g, " ").trim();

async function tts(voiceId: string, body: Record<string, unknown>): Promise<Uint8Array> {
  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: {
        "xi-api-key": Deno.env.get("ELEVENLABS_API_KEY")!,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify(body),
    },
  );
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return new Uint8Array(await res.arrayBuffer());
}

// Expressive model with audio tags first; if it fails, the proven model with clean text.
// Fallback also switches to the default voice, which is known to work.
async function speak(tagged: string, voice: Voice = DEFAULT_VOICE): Promise<{ audio: Uint8Array; model: string; voice: Voice }> {
  try {
    return { audio: await tts(voice.id, { text: tagged, model_id: TTS_MODEL }), model: TTS_MODEL, voice };
  } catch (e) {
    console.error(`expressive TTS failed (${voice.name}), falling back`, e);
    const audio = await tts(DEFAULT_VOICE.id, {
      text: stripTags(tagged),
      model_id: TTS_FALLBACK,
      voice_settings: { stability: 0.35, similarity_boost: 0.8, style: 0.6 },
    });
    return { audio, model: TTS_FALLBACK, voice: DEFAULT_VOICE };
  }
}

// ---------- Step 3: the animation ----------
const SVG_SYSTEM = `You are a cartoon animator who works only in hand-written SVG + CSS.
You will be given a narration, a scene plan and a duration. Output ONE self-contained animated SVG and nothing else: no prose, no markdown fences.

Hard requirements:
- Root: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">.
- Cinematic look: black letterbox bars top and bottom (about 70px each), a colorful flat-cartoon scene between them.
- Animate ONLY with CSS @keyframes inside a <style> element. Every animation uses the same total duration D (given) with "infinite", and staggers scenes using keyframe percentages, so the whole film loops in sync with the audio. Scene changes = opacity fades between groups.
- Characters and props from simple shapes (circles, rects, paths); expressive eyes and exaggerated motion (bounce, shake, zoom, dramatic spotlight) make it funny.
- In the first ~10% show the title as a big bold title card, then the scenes in order.
- Use transform-box: fill-box; transform-origin: center; on animated groups.
- No <script>, no event handlers, no external images, links or fonts (use font-family: Impact, Arial Black, sans-serif). No <foreignObject>.
- Keep it under 12,000 characters.`;

function sanitizeSvg(raw: string): string | null {
  const m = raw.match(/<svg[\s\S]*<\/svg>/i);
  if (!m) return null;
  return m[0]
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href\s*=\s*["'])\s*(javascript|https?):[^"']*/gi, "$1#");
}

async function animate(id: string, s: Script, durationS: number) {
  try {
    const raw = await claude({
      max_tokens: 16000,
      system: SVG_SYSTEM,
      output_config: { effort: "medium" },
      messages: [{
        role: "user",
        content: `Title: ${s.title}\nNarration: ${s.narration}\nScene plan:\n${s.visual_plan}\nDuration D: ${durationS.toFixed(1)}s`,
      }],
    });
    const svg = sanitizeSvg(raw);
    await supabase.from("narrations")
      .update(svg ? { svg, status: "done" } : { status: "failed" })
      .eq("id", id);
  } catch (e) {
    console.error("animate failed", e);
    await supabase.from("narrations").update({ status: "failed" }).eq("id", id);
  }
}

// ---------- helpers ----------
async function hashIp(req: Request): Promise<string> {
  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("epic-narrator:" + ip));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- admin: re-voice an existing narration with the expressive model ----------
async function addTags(narration: string): Promise<string> {
  const text = await claude({
    max_tokens: 2000,
    system: SCRIPT_SYSTEM,
    output_config: { effort: "low" },
    messages: [{
      role: "user",
      content:
        `Here is an existing narration. Return it with audio tags inserted following your rules (voice tags plus 1-2 sound-effect tags). ` +
        `Do not change, add or remove any spoken words; CAPS for emphasis is allowed. Output only the tagged narration.\n\n${narration}`,
    }],
  });
  return text.trim();
}

async function revoice(id: string) {
  const { data: row, error } = await supabase.from("narrations")
    .select("id, title, narration, visual_plan").eq("id", id).single();
  if (error || !row) throw new Error(`not found: ${id}`);
  const tagged = await addTags(row.narration);
  const { audio, model } = await speak(tagged);
  const durationS = Math.max(6, Math.min(40, audio.byteLength / 16000));
  const path = `${id}-v4-${Date.now()}.mp3`; // new path, so no stale CDN cache
  const { error: upErr } = await supabase.storage.from("audio")
    .upload(path, audio, { contentType: "audio/mpeg" });
  if (upErr) throw upErr;
  const audio_url = supabase.storage.from("audio").getPublicUrl(path).data.publicUrl;
  // Keep the old SVG on screen until the re-timed one is drawn.
  await supabase.from("narrations").update({ audio_url, duration_s: durationS, status: "animating" }).eq("id", id);
  EdgeRuntime.waitUntil(animate(id, { title: row.title, narration: row.narration, visual_plan: row.visual_plan ?? "" }, durationS));
  return { id, model, spoken: tagged, duration_s: durationS };
}

// ---------- handler ----------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const adminToken = Deno.env.get("ADMIN_TOKEN");
    if (body.revoice) {
      if (!adminToken || req.headers.get("x-admin-token") !== adminToken) return json({ error: "forbidden" }, 403);
      return json(await revoice(String(body.revoice)));
    }
    if (body.voicetest) {
      if (!adminToken || req.headers.get("x-admin-token") !== adminToken) return json({ error: "forbidden" }, 403);
      const results = [];
      for (const v of VOICES) {
        try {
          const a = await tts(v.id, { text: "[excited] Testing!", model_id: TTS_MODEL });
          results.push({ name: v.name, ok: true, bytes: a.byteLength });
        } catch (e) {
          results.push({ name: v.name, ok: false, error: String((e as Error).message).slice(0, 120) });
        }
      }
      return json(results);
    }
    const { prompt } = body;
    const moment = typeof prompt === "string" ? prompt.trim() : "";
    if (moment.length < 3 || moment.length > 200) {
      return json({ error: "Describe your moment in 3-200 characters." }, 400);
    }

    // Rate limit per IP
    const ipHash = await hashIp(req);
    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { count } = await supabase.from("request_log")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash).gte("created_at", since);
    if ((count ?? 0) >= RATE_LIMIT) {
      return json({ error: "The narrator needs a moment to recover. Try again in a few minutes." }, 429);
    }
    await supabase.from("request_log").insert({ ip_hash: ipHash });

    const cast = pickVoice();
    const tagged = await writeScript(moment, cast);
    const { audio, model: ttsModel, voice } = await speak(tagged.narration, cast);
    // Viewers and the animator see the clean text; only the voice gets the tags.
    const script = { ...tagged, narration: stripTags(tagged.narration) };
    // mp3 at 128 kbps -> 16,000 bytes per second
    const durationS = Math.max(6, Math.min(40, audio.byteLength / 16000));

    const id = crypto.randomUUID();
    const path = `${id}.mp3`;
    const { error: upErr } = await supabase.storage.from("audio")
      .upload(path, audio, { contentType: "audio/mpeg" });
    if (upErr) throw upErr;
    const audio_url = supabase.storage.from("audio").getPublicUrl(path).data.publicUrl;

    const { data: row, error } = await supabase.from("narrations").insert({
      id,
      prompt: moment,
      title: script.title,
      narration: script.narration,
      voice: voice.name,
      visual_plan: script.visual_plan,
      audio_url,
      duration_s: durationS,
      status: "animating",
    }).select("id, created_at, prompt, title, narration, voice, audio_url, duration_s, svg, status, claps").single();
    if (error) throw error;

    // Draw the animation after responding, so the voice plays right away.
    EdgeRuntime.waitUntil(animate(id, script, durationS));

    return json({ ...row, tts_model: ttsModel, spoken: tagged.narration });
  } catch (e) {
    console.error(e);
    if (e instanceof RefusalError) {
      return json({ error: "Even the narrator has limits. Try a different moment." }, 422);
    }
    return json({ error: "The narrator choked on their lines. Try again." }, 500);
  }
});
