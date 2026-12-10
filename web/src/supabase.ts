import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
);

export type Narration = {
  id: string;
  created_at: string;
  prompt: string;
  title: string;
  narration: string;
  voice: string | null;
  audio_url: string | null;
  duration_s: number;
  svg: string | null;
  status: "animating" | "done" | "failed";
  claps: number;
};

export const COLUMNS =
  "id, created_at, prompt, title, narration, voice, audio_url, duration_s, svg, status, claps";

export const fetchOne = async (id: string) =>
  (await supabase.from("narrations").select(COLUMNS).eq("id", id).single()).data as Narration | null;

export const svgDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
