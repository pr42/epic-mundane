import { useEffect, useMemo, useRef, useState } from "react";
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
  "Choosing what to watch on Netflix for 40 minutes",
  "Replying 'you too' when the waiter says enjoy your meal",
  "Opening a bag of chips quietly at night",
  "Searching for the end of the tape roll",
  "Waiting for the toaster to pop",
  "Trying to fold a fitted sheet",
  "Unmuting myself to say 'sorry, you go'",
  "Walking into a room and forgetting why",
  "Pulling a push door",
  "Peeling the plastic off a new screen",
  "Waiting for the green tick on CI",
  "Finding the one sock that went missing",
  "Typing my password wrong three times",
  "Trying to close all the browser tabs",
  "Answering 'what do you do' at a networking event",
  "Microwaving leftovers that are cold in the middle",
  "Waiting for someone to reply 'typing…'",
  "Getting the last drop of ketchup out of the bottle",
  "Sitting in a meeting that could have been an email",
  "Checking the fridge again hoping for new food",
  "Assembling IKEA furniture with one screw left over",
  "Merging a pull request with 47 conflicts",
  "Waiting for the kettle to boil",
  "Accidentally liking an old photo",
  "Restarting the router",
  "Trying to remember where I parked",
  "Reading the terms and conditions",
  "Holding the door for someone who is too far away",
  "Waiting in line at the coffee shop",
  "Charging my laptop with 2 minutes left before the demo",
  "Trying to find the right USB-C cable",
  "Stepping on a LEGO brick",
  "Losing the TV remote inside the sofa",
  "Picking a username that isn't taken",
  "Running for the bus and missing it by a second",
  "Opening the fridge, staring, closing it",
  "Untangling Christmas lights",
  "Waiting for the pizza delivery",
  "Doing a CAPTCHA with traffic lights",
  "Watering a plant that is definitely already dead",
];

const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Random suggestions, skipping anything someone has already narrated.
function useSuggestions(count = 4) {
  const [used, setUsed] = useState<Set<string>>(new Set());
  const [seed, setSeed] = useState(0);
  const refresh = () =>
    supabase
      .from("narrations")
      .select("prompt")
      .order("created_at", { ascending: false })
      .limit(1000)
      .then(({ data }) => data && setUsed(new Set(data.map((r) => norm(r.prompt)))));
  useEffect(() => {
    refresh();
  }, []);
  const picks = useMemo(() => {
    let pool = EXAMPLES.filter((e) => !used.has(norm(e)));
    if (pool.length < count) pool = EXAMPLES; // everything's been used: recycle
    const a = [...pool];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a.slice(0, count);
  }, [used, seed, count]);
  const markUsed = (t: string) => {
    setUsed((u) => new Set(u).add(norm(t)));
    refresh();
  };
  return { picks, shuffle: () => (refresh(), setSeed((x) => x + 1)), markUsed };
}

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

const fmt = (t: number) => {
  const s = Math.max(0, Math.floor(t || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function Player({ initial, id, autoFocus }: { initial: Narration | null; id?: string; autoFocus?: boolean }) {
  const [n, setN] = useNarration(initial, id);
  const audio = useRef<HTMLAudioElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [showUi, setShowUi] = useState(true);
  const hideTimer = useRef<number | undefined>(undefined);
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

  useEffect(() => {
    if (autoFocus && n) ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [autoFocus, n?.id]);

  useEffect(() => () => clearTimeout(hideTimer.current), []);

  if (!n) return <div className="player loading">Loading the premiere…</div>;

  // The cartoon's CSS animations live in a script-less same-origin iframe, so we can drive
  // them with the Web Animations API and keep them locked to the audio clock.
  function anims(): Animation[] {
    try {
      return frame.current?.contentDocument?.getAnimations() ?? [];
    } catch {
      return [];
    }
  }
  function sync() {
    const a = audio.current;
    if (!a) return;
    const t = a.currentTime * 1000;
    for (const x of anims()) {
      x.currentTime = t;
      a.paused ? x.pause() : x.play();
    }
  }
  function onFrameLoad() {
    if (started) sync();
  }

  function poke() {
    setShowUi(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setShowUi(false), 2500);
  }

  function toggle() {
    const a = audio.current;
    if (!a) return;
    poke();
    if (a.paused) {
      if (a.ended || (dur && a.currentTime >= dur - 0.05)) a.currentTime = 0;
      setStarted(true);
      a.play().catch(() => {});
    } else a.pause();
  }

  function seek(v: number) {
    const a = audio.current;
    if (!a) return;
    setStarted(true);
    a.currentTime = v;
    setTime(v);
    sync();
    poke();
  }

  async function enterFull() {
    setFull(true);
    if (audio.current?.paused) toggle();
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

  const total = dur || n.duration_s || 0;
  const uiVisible = showUi || !playing;

  return (
    <div className="player" ref={ref}>
      <div
        className={`stage${full ? " full" : ""}${uiVisible ? "" : " ui-hidden"}`}
        ref={stageRef}
        onClick={toggle}
        onMouseMove={poke}
      >
        <Stage n={n} frameRef={frame} onFrameLoad={onFrameLoad} />
        {!playing && (
          <button className="play-overlay" aria-label={started ? "Resume" : "Play"}>
            {started && time >= total - 0.1 ? "↻" : "▶"}
          </button>
        )}
        <div className="controls" onClick={(e) => e.stopPropagation()}>
          <button className="ctl" aria-label={playing ? "Pause" : "Play"} onClick={toggle}>
            {playing ? "❚❚" : "▶"}
          </button>
          <span className="ctl-time">
            {fmt(time)} / {fmt(total)}
          </span>
          <input
            className="seek"
            type="range"
            min={0}
            max={total || 1}
            step={0.05}
            value={Math.min(time, total || 1)}
            onChange={(e) => seek(Number(e.target.value))}
            aria-label="Seek"
            style={{ ["--p" as any]: `${total ? (Math.min(time, total) / total) * 100 : 0}%` }}
          />
          <button
            className="ctl"
            aria-label={full ? "Exit full screen" : "Full screen"}
            onClick={() => (full ? exitFull() : enterFull())}
          >
            {full ? "✕" : "⛶"}
          </button>
        </div>
      </div>
      {n.audio_url && (
        <audio
          ref={audio}
          src={n.audio_url}
          preload="metadata"
          onLoadedMetadata={(e) => isFinite(e.currentTarget.duration) && setDur(e.currentTarget.duration)}
          onPlay={() => {
            setPlaying(true);
            sync();
          }}
          onPause={() => {
            setPlaying(false);
            sync();
          }}
          onSeeked={sync}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            setTime(t);
            const x = anims()[0];
            if (x && typeof x.currentTime === "number" && Math.abs(x.currentTime - t * 1000) > 250) sync();
          }}
          onEnded={() => {
            setPlaying(false);
            setShowUi(true);
          }}
        />
      )}
      <h2 className="film-title">{n.title}</h2>
      <p className="prompt">“{n.prompt}”{n.voice && <span className="voice-tag"> · 🎙️ Narrated by {n.voice}</span>}</p>
      <p className="narration">{n.narration}</p>
      <div className="actions">
        <button onClick={clap} className={clapped ? "pop" : ""}>
          👏 {n.claps}
        </button>
        <button onClick={share}>{copied ? "Link copied!" : "🔗 Share"}</button>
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

// Pinned headline example ("The Escape Sequence"); falls back to the crowd favourite.
const FEATURED_ID = "93a633dc-64fb-4c71-932e-37bcfb6311be";

function Featured() {
  const [n, setN] = useState<Narration | null>(null);
  useEffect(() => {
    fetchOne(FEATURED_ID).then((pinned) => {
      if (pinned?.status === "done") return setN(pinned);
      supabase
      .from("narrations")
      .select(COLUMNS)
      .eq("status", "done")
      .order("claps", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1)
        .maybeSingle()
        .then(({ data }) => data && setN(data as Narration));
    });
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
  const { picks, shuffle, markUsed } = useSuggestions(4);
  const placeholder = picks[0] ?? "Waiting for the kettle to boil";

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
    markUsed(text);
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
      <p className="instruction">✍️ Type the most boring thing you did today. We’ll make it sound like the fate of humanity depends on it.</p>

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
        {picks.slice(1).concat(picks[0] ?? []).map((e) => (
          <button key={e} disabled={busy} onClick={() => submit(e)}>
            {e}
          </button>
        ))}
        <button className="shuffle" disabled={busy} onClick={shuffle} aria-label="More ideas">
          🎲 More ideas
        </button>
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
