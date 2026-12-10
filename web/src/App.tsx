import { useEffect, useRef, useState } from "react";
import { COLUMNS, fetchOne, supabase, svgDataUrl, type Narration } from "./supabase";
import { useQr } from "./qr";
import { Projector } from "./Projector";
import { Stage } from "./stage";
import { WaitingForVoice } from "./waiting";

const EXAMPLES = [
  "Waiting for npm install to finish",
  "Looking for the TV remote",
  "The last slice of pizza at a hackathon",
  "Trying to exit vim",
  "My phone is at 1% battery",
  "Deploying to production on a Friday",
  "Pressing the elevator button that's already lit",
  "Finding a parking spot",
];

const LOADING_LINES = [
  "The narrator is clearing their throat…",
  "Hiring an orchestra…",
  "Dimming the theater lights…",
  "Adding unnecessary gravitas…",
  "Warming up the dramatic pause…",
];


// Keep one narration fresh until its animation finishes drawing.
function useNarration(initial: Narration | null, id?: string) {
  const [n, setN] = useState<Narration | null>(initial);
  useEffect(() => setN(initial), [initial]);
  useEffect(() => {
    const target = id ?? initial?.id;
    if (!target) return;
    let stop = false;
    let tries = 0;
    const tick = async () => {
      const row = await fetchOne(target);
      if (stop) return;
      if (row) setN(row);
      if ((!row || row.status === "animating") && tries++ < 60) setTimeout(tick, 3000);
    };
    if (!initial || initial.status === "animating") tick();
    return () => {
      stop = true;
    };
  }, [id, initial]);
  return [n, setN] as const;
}

function Player({ initial, id, autoFocus }: { initial: Narration | null; id?: string; autoFocus?: boolean }) {
  const [n, setN] = useNarration(initial, id);
  const audio = useRef<HTMLAudioElement>(null);
  const [playKey, setPlayKey] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [clapped, setClapped] = useState(false);
  const [full, setFull] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  // Full screen: native Fullscreen API where available (Android/desktop), plus a CSS
  // fallback (iPhone Safari can't fullscreen a div). Portrait phones get the stage rotated.
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && exitFull();
    const onChange = () => !document.fullscreenElement && setFull(false);
    addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onChange);
    document.body.style.overflow = "hidden";
    return () => {
      removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onChange);
      document.body.style.overflow = "";
    };
  }, [full]);

  async function enterFull() {
    setFull(true);
    play();
    try {
      await stageRef.current?.requestFullscreen?.();
      await (screen.orientation as any)?.lock?.("landscape");
    } catch {
      /* CSS fallback stays on */
    }
  }

  function exitFull() {
    setFull(false);
    try {
      (screen.orientation as any)?.unlock?.();
    } catch {}
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  useEffect(() => {
    if (autoFocus && n) ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [autoFocus, n?.id]);

  // When the animation arrives mid-playback, restart both in sync.
  const hadSvg = useRef(!!n?.svg);
  useEffect(() => {
    if (n?.svg && !hadSvg.current && playing) play();
    hadSvg.current = !!n?.svg;
  }, [n?.svg]);

  if (!n) return <div className="player loading">Loading the premiere…</div>;

  function play() {
    const a = audio.current;
    if (!a) return;
    a.currentTime = 0;
    a.play();
    setPlayKey((k) => k + 1);
  }

  async function share() {
    const url = `${location.origin}/n/${n!.id}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: n!.title, text: `"${n!.prompt}" — narrated like an epic`, url });
        return;
      } catch {
        /* fall through to copy */
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function clap() {
    setN({ ...n!, claps: n!.claps + 1 });
    setClapped(true);
    setTimeout(() => setClapped(false), 400);
    await supabase.rpc("clap", { narration_id: n!.id });
  }

  return (
    <div className="player" ref={ref}>
      <div className={`stage${full ? " full" : ""}`} ref={stageRef} onClick={play}>
        <Stage n={n} playKey={playKey} />
        {!playing && (
          <button className="play-overlay" aria-label="Play">
            ▶
          </button>
        )}
        <button
          className="fs-btn"
          aria-label={full ? "Exit full screen" : "Full screen"}
          onClick={(e) => {
            e.stopPropagation();
            full ? exitFull() : enterFull();
          }}
        >
          {full ? "✕" : "⛶"}
        </button>
      </div>
      {n.audio_url && (
        <audio
          ref={audio}
          src={n.audio_url}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
        />
      )}
      <h2 className="film-title">{n.title}</h2>
      <p className="prompt">“{n.prompt}”{n.voice && <span className="voice-tag"> · 🎙️ Narrated by {n.voice}</span>}</p>
      <p className="narration">{n.narration}</p>
      <div className="actions">
        <button onClick={play}>{playing ? "↻ Replay" : "▶ Play"}</button>
        <button onClick={clap} className={clapped ? "pop" : ""}>
          👏 {n.claps}
        </button>
        <button onClick={share}>{copied ? "Link copied!" : "🔗 Share"}</button>
        <button onClick={enterFull}>⛶ Full screen</button>
      </div>
    </div>
  );
}

function Wall({ onPick }: { onPick: (n: Narration) => void }) {
  const [items, setItems] = useState<Narration[]>([]);
  const [sort, setSort] = useState<"new" | "top">("new");

  useEffect(() => {
    supabase
      .from("narrations")
      .select(COLUMNS)
      .order(sort === "new" ? "created_at" : "claps", { ascending: false })
      .limit(30)
      .then(({ data }) => setItems((data as Narration[]) ?? []));
  }, [sort]);

  useEffect(() => {
    const ch = supabase
      .channel("wall")
      .on("postgres_changes", { event: "*", schema: "public", table: "narrations" }, async (p) => {
        const id = (p.new as { id?: string })?.id;
        if (!id) return;
        const row = await fetchOne(id);
        if (!row) return;
        setItems((prev) => {
          const i = prev.findIndex((x) => x.id === id);
          if (i === -1) return [row, ...prev].slice(0, 30);
          const next = [...prev];
          next[i] = row;
          return next;
        });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, []);

  return (
    <section className="wall">
      <div className="wall-head">
        <h3>🍿 Now showing</h3>
        <div className="tabs">
          <button className={sort === "new" ? "on" : ""} onClick={() => setSort("new")}>
            New
          </button>
          <button className={sort === "top" ? "on" : ""} onClick={() => setSort("top")}>
            Top
          </button>
        </div>
      </div>
      <div className="grid">
        {items.map((n) => (
          <button key={n.id} className="card" onClick={() => onPick(n)}>
            <div className="thumb">
              {n.svg ? <img src={svgDataUrl(n.svg)} alt="" /> : <div className="thumb-title">{n.title}</div>}
            </div>
            <div className="card-title">{n.title}</div>
            <div className="card-prompt">“{n.prompt}”</div>
            <div className="card-claps">👏 {n.claps}</div>
          </button>
        ))}
      </div>
    </section>
  );
}

// The crowd favourite (most claps, newest on ties) as a ready-to-play example.
function Featured() {
  const [n, setN] = useState<Narration | null>(null);
  useEffect(() => {
    supabase
      .from("narrations")
      .select(COLUMNS)
      .eq("status", "done")
      .order("claps", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => data && setN(data as Narration));
  }, []);
  if (!n) return null;
  return (
    <section className="featured">
      <div className="featured-label">🍿 Tonight's feature · tap to play</div>
      <Player key={n.id} initial={n} />
    </section>
  );
}

function Home() {
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState<Narration | null>(null);
  const [placeholder] = useState(() => EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)]);

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setLine((l) => (l + 1) % LOADING_LINES.length), 1800);
    return () => clearInterval(t);
  }, [busy]);

  async function submit(text: string) {
    if (busy || text.trim().length < 3) return;
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.functions.invoke("narrate", { body: { prompt: text.trim() } });
    setBusy(false);
    if (error) {
      let msg = "The narrator choked on their lines. Try again.";
      try {
        msg = (await error.context.json()).error ?? msg;
      } catch {
        /* keep default */
      }
      setError(msg);
      return;
    }
    setCurrent(data as Narration);
    setPrompt("");
  }

  return (
    <>
      <header className="hero">
        <h1>
          🎬 EPIC <span>NARRATOR</span>
        </h1>
        <p>Your most boring moment, narrated like a blockbuster.</p>
      </header>
      <Featured />
      <header className="hero hero-how">
        <ol className="how">
          <li>✍️ Type something mundane</li>
          <li>🧠 Claude writes an overdramatic script</li>
          <li>🎙️ ElevenLabs gives it a trailer voice</li>
          <li>🎨 Claude hand-draws a cartoon to match</li>
          <li>⚡ Supabase stores it and puts it on the live wall</li>
        </ol>
      </header>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          submit(prompt);
        }}
      >
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={placeholder}
          maxLength={200}
          disabled={busy}
        />
        <button disabled={busy || prompt.trim().length < 3}>{busy ? "Rolling…" : "Narrate it"}</button>
      </form>
      <div className="chips">
        {EXAMPLES.slice(0, 4).map((e) => (
          <button key={e} disabled={busy} onClick={() => submit(e)}>
            {e}
          </button>
        ))}
      </div>

      {busy && (
        <div className="player">
          <div className="stage">
            <WaitingForVoice />
          </div>
          <div className="loading-line">{LOADING_LINES[line]}</div>
        </div>
      )}
      {error && <div className="error">{error}</div>}
      {current && !busy && <Player key={current.id} initial={current} autoFocus />}

      <Wall onPick={(n) => setCurrent(n)} />
      <Footer />
    </>
  );
}

function SharePage({ id }: { id: string }) {
  return (
    <>
      <header className="hero small">
        <a href="/">
          <h1>
            🎬 EPIC <span>NARRATOR</span>
          </h1>
        </a>
      </header>
      <Player initial={null} id={id} />
      <div className="cta">
        <a href="/">🎤 Narrate your own boring moment →</a>
      </div>
    </>
  );
}

function Footer() {
  const qr = useQr(location.origin, 160);
  return (
    <footer className="footer">
      {qr && <img className="footer-qr" src={qr} alt="QR code to open Epic Narrator" />}
      <div>
        <div className="footer-title">📱 Open on your phone</div>
        <div className="footer-url">{location.host}</div>
        <a className="footer-link" href="/wall">
          📽️ Projector mode
        </a>
      </div>
    </footer>
  );
}

function QrShare({ narration }: { narration: boolean }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = narration ? location.href : location.origin;
  const qr = useQr(url, 640);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };
  return (
    <>
      <button className="qr-fab" onClick={() => setOpen(true)} aria-label="Show QR code">
        <span>▦</span> QR
      </button>
      {open && (
        <div className="qr-modal" onClick={() => setOpen(false)} role="dialog" aria-modal="true">
          <div className="qr-card" onClick={(e) => e.stopPropagation()}>
            <div className="qr-title">{narration ? "🎬 Scan to watch this one" : "🎤 Scan to narrate your boring moment"}</div>
            {qr && <img className="qr-big" src={qr} alt={`QR code for ${url}`} />}
            <div className="qr-url">{url.replace(/^https?:\/\//, "")}</div>
            <div className="qr-actions">
              <button onClick={copy}>{copied ? "✅ Copied" : "🔗 Copy link"}</button>
              {"share" in navigator && (
                <button onClick={() => navigator.share({ title: "Epic Narrator", url }).catch(() => {})}>📤 Share</button>
              )}
              <button onClick={() => setOpen(false)}>✕ Close</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function App() {
  if (/^\/wall\/?$/.test(location.pathname)) return <Projector />;
  const m = location.pathname.match(/^\/n\/([0-9a-f-]{36})/i);
  return (
    <main>
      <QrShare narration={!!m} />
      {m ? <SharePage id={m[1]} /> : <Home />}
    </main>
  );
}
