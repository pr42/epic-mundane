import { useEffect, useRef, useState } from "react";
import { COLUMNS, fetchOne, supabase, type Narration } from "./supabase";
import { Stage } from "./stage";
import { useQr } from "./qr";

const RECENT = 20; // rows kept for the sidebar
const CYCLE = 10; // most recent rows (with svg) cycled when idle
const GAP_MS = 2500; // pause between films

const splitSentences = (t: string) =>
  t
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

// Full-screen "/wall" mode for a projector: plays new narrations as they arrive, cycles recent ones when idle.
// All playback logic reads refs so the Realtime callback (bound once) never sees stale state.
export function Projector() {
  const [recent, setRecent] = useState<Narration[]>([]);
  const [current, setCurrent] = useState<Narration | null>(null);
  const [playKey, setPlayKey] = useState(0);
  const [started, setStarted] = useState(false);
  const [queueLen, setQueueLen] = useState(0);
  const [progress, setProgress] = useState<number | null>(null);

  const recentRef = useRef<Narration[]>([]);
  const currentRef = useRef<Narration | null>(null);
  const queue = useRef<string[]>([]);
  const fromQueue = useRef(false);
  const startedRef = useRef(false);
  const cycleIdx = useRef(0);
  const doneSeen = useRef(new Set<string>()); // ids already queued/played with their finished animation
  const timers = useRef<number[]>([]);
  const audio = useRef<HTMLAudioElement>(null);

  const qr = useQr(location.origin, 480);

  function clearTimers() {
    timers.current.forEach((t) => clearTimeout(t));
    timers.current = [];
  }
  function later(fn: () => void, ms: number) {
    timers.current.push(window.setTimeout(fn, ms));
  }

  function setRecentRows(rows: Narration[]) {
    recentRef.current = rows;
    setRecent(rows);
  }

  function start(n: Narration) {
    clearTimers();
    currentRef.current = n;
    setCurrent(n);
    setPlayKey((k) => k + 1);
    setProgress(null);
    if (n.svg) doneSeen.current.add(n.id);
    const a = audio.current;
    if (a && n.audio_url) {
      if (a.src !== n.audio_url) a.src = n.audio_url;
      a.currentTime = 0;
      a.play().catch(() => later(playNext, 8000));
      // Safety net in case "ended" never fires (stalled network, etc.).
      later(playNext, ((n.duration_s || 30) + 15) * 1000);
    } else {
      a?.pause();
      later(playNext, 10000);
    }
  }

  function playNext() {
    clearTimers();
    if (!startedRef.current) return;
    let n: Narration | undefined;
    while (!n && queue.current.length) {
      const id = queue.current.shift()!;
      n = recentRef.current.find((x) => x.id === id);
    }
    setQueueLen(queue.current.length);
    if (n) {
      fromQueue.current = true;
    } else {
      fromQueue.current = false;
      const pool = recentRef.current.filter((x) => x.svg).slice(0, CYCLE);
      if (!pool.length) {
        audio.current?.pause();
        currentRef.current = null;
        setCurrent(null);
        later(playNext, 3000);
        return;
      }
      n = pool[cycleIdx.current++ % pool.length];
    }
    start(n);
  }

  // Initial load.
  useEffect(() => {
    supabase
      .from("narrations")
      .select(COLUMNS)
      .order("created_at", { ascending: false })
      .limit(RECENT)
      .then(({ data }) => {
        const rows = (data as Narration[]) ?? [];
        rows.forEach((r) => r.status === "done" && doneSeen.current.add(r.id));
        // Merge with anything Realtime already delivered.
        const ids = new Set(recentRef.current.map((r) => r.id));
        setRecentRows([...recentRef.current, ...rows.filter((r) => !ids.has(r.id))].slice(0, RECENT));
      });
  }, []);

  // Realtime: keep the list fresh and queue new / newly animated narrations.
  useEffect(() => {
    const ch = supabase
      .channel("projector")
      .on("postgres_changes", { event: "*", schema: "public", table: "narrations" }, async (p) => {
        const id = (p.new as { id?: string })?.id;
        if (!id) return;
        const row = await fetchOne(id);
        if (!row) return;

        const prev = recentRef.current;
        const i = prev.findIndex((x) => x.id === id);
        const next = i === -1 ? [row, ...prev] : prev.map((x) => (x.id === id ? row : x));
        next.sort((a, b) => b.created_at.localeCompare(a.created_at));
        setRecentRows(next.slice(0, RECENT));

        // The animation landed while this one is on screen: restart audio + cartoon together.
        const cur = currentRef.current;
        if (cur?.id === id) {
          if (row.svg && !cur.svg) start(row);
          else {
            currentRef.current = row;
            setCurrent(row);
          }
        }

        let enqueue = p.eventType === "INSERT";
        if (p.eventType === "UPDATE" && row.status === "done" && row.svg && !doneSeen.current.has(id)) enqueue = true;
        if (row.status === "done") doneSeen.current.add(id);
        if (!enqueue || queue.current.includes(id) || currentRef.current?.id === id) return;

        queue.current.push(id);
        setQueueLen(queue.current.length);
        // Interrupt idle cycling so fresh submissions show up right away.
        if (startedRef.current && (!currentRef.current || !fromQueue.current)) playNext();
      })
      .subscribe();
    return () => {
      clearTimers();
      supabase.removeChannel(ch);
    };
  }, []);

  function begin() {
    // Runs inside the click gesture, which unlocks audio for this element.
    startedRef.current = true;
    setStarted(true);
    document.documentElement.requestFullscreen?.().catch(() => {});
    playNext();
  }

  const sentences = current ? splitSentences(current.narration) : [];
  let subtitle = current?.narration ?? "";
  if (progress !== null && sentences.length > 1) {
    // Pick the sentence proportional to character position in the audio.
    const total = sentences.reduce((s, x) => s + x.length, 0);
    let acc = 0;
    const target = progress * total;
    subtitle = sentences[sentences.length - 1];
    for (const s of sentences) {
      acc += s.length;
      if (acc >= target) {
        subtitle = s;
        break;
      }
    }
  }

  return (
    <div className="projector">
      <section className="pj-main">
        {current ? (
          <>
            <h1 className="pj-title">{current.title}</h1>
            <div className="pj-stage">
              <Stage n={current} playKey={playKey} />
            </div>
            <p className="pj-prompt">“{current.prompt}”{current.voice && <span className="voice-tag"> · 🎙️ Narrated by {current.voice}</span>}</p>
            <p className="pj-subtitle" key={subtitle}>
              {subtitle}
            </p>
          </>
        ) : (
          <div className="pj-empty">
            <h1>
              🎬 EPIC <span>NARRATOR</span>
            </h1>
            <p>Waiting for the first boring moment…</p>
          </div>
        )}
      </section>

      <aside className="pj-side">
        <div className="pj-brand">
          🎬 EPIC <span>NARRATOR</span>
        </div>
        {qr && <img className="pj-qr" src={qr} alt="QR code" />}
        <div className="pj-cta">Scan &amp; narrate your most boring moment</div>
        <div className="pj-host">{location.host}</div>
        {queueLen > 0 && <div className="pj-queue">🎟️ {queueLen} up next</div>}
        <ol className="pj-list">
          {recent.slice(0, 7).map((n) => (
            <li key={n.id} className={n.id === current?.id ? "on" : ""}>
              <span className="pj-list-title">{n.title}</span>
              <span className="pj-list-claps">👏 {n.claps}</span>
            </li>
          ))}
        </ol>
      </aside>

      <audio
        ref={audio}
        onEnded={() => {
          clearTimers();
          setProgress(1);
          later(playNext, GAP_MS);
        }}
        onError={() => {
          clearTimers();
          later(playNext, 4000);
        }}
        onTimeUpdate={(e) => {
          const a = e.currentTarget;
          if (a.duration > 0 && isFinite(a.duration)) setProgress(a.currentTime / a.duration);
        }}
      />

      {!started && (
        <button className="pj-start" onClick={begin}>
          <span className="pj-start-icon">▶</span>
          <span>Click to start the show</span>
        </button>
      )}
    </div>
  );
}
