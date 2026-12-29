"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Pause, Play, RotateCcw, X } from "lucide-react";
import StrikeAnimationPlayer from "./StrikeAnimationPlayer";
import { strikeAnimations } from "./registry";

function subscribeToStrikeDebug(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

function getStrikeDebugSnapshot() {
  return (
    process.env.NODE_ENV === "development" &&
    new URLSearchParams(window.location.search).get("debug") === "strike"
  );
}

function getServerStrikeDebugSnapshot() {
  return false;
}

export default function StrikeAnimationPreview() {
  const visible = useSyncExternalStore(
    subscribeToStrikeDebug,
    getStrikeDebugSnapshot,
    getServerStrikeDebugSnapshot,
  );
  const animation = strikeAnimations["the-spice-must-bowl"];
  const elapsedRef = useRef(0);
  const clockStartRef = useRef(0);
  const frameRef = useRef(0);
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);

  useEffect(() => {
    if (!playing) return;

    clockStartRef.current = performance.now() - elapsedRef.current * 1000;

    const tick = (now: number) => {
      if (document.hidden) return;

      let nextElapsed = (now - clockStartRef.current) / 1000;
      if (nextElapsed >= animation.duration) {
        if (loop) {
          nextElapsed %= animation.duration;
          clockStartRef.current = now - nextElapsed * 1000;
        } else {
          nextElapsed = animation.duration;
          elapsedRef.current = nextElapsed;
          setElapsed(nextElapsed);
          setPlaying(false);
          return;
        }
      }

      elapsedRef.current = nextElapsed;
      setElapsed(nextElapsed);
      frameRef.current = requestAnimationFrame(tick);
    };

    const handleVisibilityChange = () => {
      cancelAnimationFrame(frameRef.current);
      if (!document.hidden) {
        clockStartRef.current = performance.now() - elapsedRef.current * 1000;
        frameRef.current = requestAnimationFrame(tick);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    if (!document.hidden) frameRef.current = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frameRef.current);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [animation.duration, loop, playing]);

  function replay() {
    elapsedRef.current = 0;
    clockStartRef.current = performance.now();
    setElapsed(0);
    setPlaying(true);
  }

  function seek(value: number) {
    elapsedRef.current = value;
    clockStartRef.current = performance.now() - value * 1000;
    setElapsed(value);
  }

  function closePreview() {
    window.history.replaceState(null, "", window.location.pathname);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }

  if (!visible) return null;

  return (
    <div className="strike-preview">
      <section
        className="strike-preview__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="strike-preview-title"
      >
        <header className="strike-preview__header">
          <div>
            <p>Animation Preview</p>
            <h1 id="strike-preview-title">{animation.name}</h1>
          </div>
          <button
            className="strike-preview__icon-button"
            type="button"
            aria-label="Close animation preview"
            onClick={closePreview}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="strike-preview__canvas">
          <StrikeAnimationPlayer
            animationId={animation.id}
            elapsed={elapsed}
          />
        </div>

        <div className="strike-preview__timeline">
          <input
            type="range"
            min="0"
            max={animation.duration}
            step="0.01"
            value={elapsed}
            aria-label="Animation timeline"
            onChange={(event) => seek(Number(event.currentTarget.value))}
          />
          <output>{elapsed.toFixed(2)}s / {animation.duration.toFixed(1)}s</output>
        </div>

        <footer className="strike-preview__controls">
          <div className="strike-preview__buttons">
            <button
              className="strike-preview__action"
              type="button"
              onClick={() => setPlaying((current) => !current)}
            >
              {playing ? <Pause size={16} /> : <Play size={16} />}
              {playing ? "Pause" : "Play"}
            </button>
            <button
              className="strike-preview__icon-button"
              type="button"
              aria-label="Replay from beginning"
              title="Replay"
              onClick={replay}
            >
              <RotateCcw size={16} aria-hidden="true" />
            </button>
          </div>
          <label className="strike-preview__loop">
            <input
              type="checkbox"
              checked={loop}
              onChange={(event) => setLoop(event.currentTarget.checked)}
            />
            Loop
          </label>
        </footer>
      </section>
    </div>
  );
}