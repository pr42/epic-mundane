import { useEffect, useState } from "react";

const WARMUPS = [
  "Mi mi mi mi…",
  "Ahem. AHEM.",
  "Red leather, yellow leather…",
  "IN A WORLD…",
  "…no wait, too early.",
  "*sips tea dramatically*",
  "Brrrrrrr (lip trill)",
  "Is this mic on?",
];

const STALLS = [
  "Hiring an orchestra…",
  "Adding unnecessary gravitas…",
  "Rehearsing the dramatic pause…",
  "Negotiating with the narrator's agent…",
  "Lowering the voice one more octave…",
];

const ANIMATOR_EXCUSES = [
  "🎨 The animator is sketching furiously…",
  "✏️ Drawing hands (the hard part)…",
  "🧽 Erasing a tiny mistake. And another one…",
  "🖍️ Coloring inside the lines (mostly)…",
  "☕ Animator requested more coffee…",
  "🎞️ Syncing every frame to the narrator's ego…",
];

function useTicker(ms: number) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setT((x) => x + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
  return t;
}

/** Shown in the stage while the script + voice are being made (~10-15s). */
export function WaitingForVoice() {
  const sec = useTicker(1000);
  const count = 5 - (sec % 5); // 5,4,3,2,1,5,4…
  const take = Math.floor(sec / 5) + 1;
  // progress: rushes to ~87%, then crawls and jitters
  const progress = Math.min(87, sec * 14) + (sec > 6 ? Math.min(11, (sec - 6) * 0.7) : 0);

  return (
    <div className="wait">
      <div className="wait-grain" />
      <div className="leader">
        <div className="leader-sweep" key={take} />
        <div className="leader-cross" />
        <div className="leader-ring" />
        <div className="leader-num" key={`${take}-${count}`}>
          {count}
        </div>
      </div>
      {take > 1 && (
        <div className="clapper" key={`clap-${take}`}>
          <div className="clapper-top" />
          <div className="clapper-body">TAKE {take}!</div>
        </div>
      )}
      <div className="narrator-guy">
        <div className="bubble" key={`b-${Math.floor(sec / 2)}`}>
          {WARMUPS[Math.floor(sec / 2) % WARMUPS.length]}
        </div>
        <svg viewBox="0 0 80 110" className="guy">
          <rect x="52" y="40" width="6" height="45" fill="#888" />
          <ellipse cx="55" cy="38" rx="9" ry="12" fill="#333" />
          <g className="guy-head">
            <circle cx="28" cy="30" r="18" fill="#f3c9a0" />
            <circle cx="22" cy="27" r="3" fill="#222" />
            <circle cx="34" cy="27" r="3" fill="#222" />
            <ellipse className="guy-mouth" cx="29" cy="39" rx="5" ry="3" fill="#7a2c2c" />
            <path d="M12 22 Q28 2 44 22" fill="#3b2a1a" />
          </g>
          <rect x="12" y="50" width="32" height="40" rx="8" fill="#e63946" />
          <rect x="18" y="90" width="7" height="18" fill="#222" />
          <rect x="31" y="90" width="7" height="18" fill="#222" />
        </svg>
      </div>
      <div className="wait-bar">
        <div className="wait-bar-fill" style={{ width: `${progress}%` }} />
        <span>{STALLS[Math.floor(sec / 3) % STALLS.length]}</span>
      </div>
    </div>
  );
}

/** Shown over the title card while Claude draws the cartoon. */
export function WaitingForAnimator() {
  const t = useTicker(2200);
  return (
    <div className="sketching">
      <svg viewBox="0 0 300 120" className="scribble">
        <path
          className="scribble-path"
          d="M10 80 C 40 10, 70 110, 100 50 S 150 10, 170 70 S 230 110, 250 40 S 280 60, 290 70"
          fill="none"
          stroke="#f5c542"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <g className="pencil">
          <rect x="-6" y="-50" width="12" height="44" rx="2" fill="#f5c542" />
          <rect x="-6" y="-56" width="12" height="8" rx="2" fill="#e88" />
          <polygon points="-6,-6 6,-6 0,6" fill="#f3d9b1" />
          <circle cx="12" cy="-48" r="3" fill="#7cc6ff" className="sweat" />
        </g>
      </svg>
      <div className="stage-status" key={t}>
        {ANIMATOR_EXCUSES[t % ANIMATOR_EXCUSES.length]}
      </div>
    </div>
  );
}
