import type { Narration } from "./supabase";
import { WaitingForAnimator } from "./waiting";

export function Stage({
  n,
  playKey = 0,
  frameRef,
  onFrameLoad,
}: {
  n: Narration;
  playKey?: number;
  frameRef?: React.Ref<HTMLIFrameElement>;
  onFrameLoad?: () => void;
}) {
  if (n.svg) {
    const doc = `<!doctype html><html><head><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}svg{width:100%;height:100%;display:block}</style></head><body>${n.svg}</body></html>`;
    // No allow-scripts: nothing in the SVG can run. When the player drives the animation
    // (frameRef) we add allow-same-origin so it can reach document.getAnimations() to
    // pause/seek; otherwise a key remount restarts the CSS animation in sync with audio.
    return (
      <iframe
        key={playKey}
        ref={frameRef}
        onLoad={onFrameLoad}
        className="stage-frame"
        sandbox={frameRef ? "allow-same-origin" : ""}
        srcDoc={doc}
        title={n.title}
      />
    );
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
