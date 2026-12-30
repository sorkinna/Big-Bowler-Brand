"use client";

import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { bowlers, type Bowler } from "@/config/bowlers";
import { videoScoreboardSettings } from "@/config/environment";
import { strikeAnimations } from "../strike-animations/registry";
import CRTScoreboards from "./CRTScoreboards";
import { useVideoTimeline } from "./useVideoTimeline";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

function videoRequested() {
  return new URLSearchParams(window.location.search).get("debug") === "video";
}

export default function PrototypeVideo({ cameraActive }: { cameraActive: boolean }) {
  const enabled = useSyncExternalStore(subscribe, videoRequested, () => false);
  return enabled ? (
    <VideoPreview bowler={bowlers.prototype} hideControls={cameraActive} />
  ) : (
    <CRTScoreboards />
  );
}

type PreviewProps = { bowler: Bowler; hideControls: boolean };

function VideoPreview({ bowler, hideControls }: PreviewProps) {
  const [showVideo, setShowVideo] = useState(true);
  const [ready, setReady] = useState(false);
  const [impact, setImpact] = useState(bowler.events.pinImpact);
  const [reactionDelay, setReactionDelay] = useState(videoScoreboardSettings.reactionDelay);
  const celebrationStart = impact + reactionDelay;
  const strikeEnd = celebrationStart + strikeAnimations["the-spice-must-bowl"].duration;
  const {
    videoRef, duration, end, time, seek, playing, setPlaying, message, setMessage,
  } = useVideoTimeline(bowler.holdForStrike ? strikeEnd : 0);
  const strikeElapsed =
    time >= celebrationStart && time < strikeEnd ? time - celebrationStart : null;

  return (
    <>
      <video
        ref={videoRef}
        className="environment-scene__artwork pointer-events-none"
        style={{ opacity: ready && !message && showVideo ? 1 : 0 }}
        aria-hidden="true"
        src={bowler.videoSrc}
        muted
        playsInline
        preload="auto"
        disablePictureInPicture
        onCanPlay={() => {
          if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            setReady(true);
          }
        }}
        onPlaying={() => {
          setMessage("");
          setReady(true);
        }}
        onSeeked={({ currentTarget }) => {
          if (!currentTarget.error && currentTarget.readyState >= 2) setReady(true);
        }}
        onError={() => {
          setReady(false);
          setPlaying(false);
          setMessage("Video unavailable");
        }}
      />
      <CRTScoreboards strikeElapsed={strikeElapsed} updated={time >= strikeEnd} />
      {!hideControls && createPortal(
        <aside className="video-preview" aria-label="Prototype video">
          <button disabled={!duration} onClick={() => setPlaying(!playing)}>
            {playing ? "Pause" : "Play"}
          </button>
          <button disabled={!duration} onClick={() => seek(0)}>Restart</button>
          <button onClick={() => setShowVideo(!showVideo)}>
            {showVideo ? "Show still" : "Show video"}
          </button>
          <span>Video {Math.min(time, duration).toFixed(2)} s</span>
          <span>{bowler.id} · {time.toFixed(2)} / {end.toFixed(2)} s</span>
          <span>{strikeElapsed === null ? "Scoreboard" : "Strike " + strikeElapsed.toFixed(2) + " s"}</span>
          <span>Celebration starts {celebrationStart.toFixed(2)} s</span>
          <TimingField label="Impact" seconds={impact} max={duration} onChange={setImpact} />
          <TimingField label="Reaction delay" seconds={reactionDelay} onChange={setReactionDelay} />
          <input
            aria-label="Environment time in seconds"
            type="range"
            min={0}
            max={end}
            step="any"
            disabled={!duration}
            value={time}
            onChange={(event) => seek(event.target.valueAsNumber)}
          />
          {message && <span role="status">{message}</span>}
        </aside>,
        document.body,
      )}
    </>
  );
}

type TimingFieldProps = {
  label: string;
  seconds: number;
  max?: number;
  onChange: (seconds: number) => void;
};

function TimingField({ label, seconds, max, onChange }: TimingFieldProps) {
  return (
    <label>
      {label} (s)
      <input
        type="number"
        min={0}
        max={max}
        step={0.01}
        disabled={max === 0}
        defaultValue={seconds.toFixed(2)}
        onChange={({ currentTarget }) => {
          if (currentTarget.value && currentTarget.validity.valid) {
            onChange(currentTarget.valueAsNumber);
          }
        }}
        onBlur={({ currentTarget }) => {
          currentTarget.value = seconds.toFixed(2);
        }}
      />
    </label>
  );
}
