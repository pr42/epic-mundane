import type { Narration } from "./supabase";
import { WaitingForAnimator } from "./waiting";

export function Stage({ n, playKey }: { n: Narration; playKey: number }) {
  if (n.svg) {
    const doc = `<!doctype html><html><head><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}svg{width:100%;height:100%;display:block}</style></head><body>${n.svg}</body></html>`;
    // sandbox="" blocks all scripts; key remount restarts the CSS animation in sync with audio.
    return <iframe key={playKey} className="stage-frame" sandbox="" srcDoc={doc} title={n.title} />;
  }
  return (
    <div className="stage-placeholder">
      <div className="title-card">{n.title}</div>
      {n.status === "animating" ? (
        <WaitingForAnimator />
      ) : (
        <div className="stage-status">🎞️ (the animator walked off set)</div>
      )}
    </div>
  );
}
