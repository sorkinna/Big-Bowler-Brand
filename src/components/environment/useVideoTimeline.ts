import { useEffect, useEffectEvent, useRef, useState } from "react";

// Only the optional final-frame hold needs a clock beyond video.currentTime.
export function useVideoTimeline(holdUntil: number) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hold = useRef<{ elapsed: number; since: number } | null>(null);
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [visible, setVisible] = useState(!document.hidden);
  const [message, setMessage] = useState("");
  const end = duration ? Math.max(duration, holdUntil) : 0;

  // Adjusting the impact cue must not pause and replay the media element.
  const cycleEnd = useEffectEvent(() => end);

  function play(video: HTMLVideoElement) {
    video.muted = true;
    video.play().catch((error) => {
      if (error.name === "AbortError") return;
      setPlaying(false);
      setMessage(video.error ? "Video unavailable" : "Playback blocked. Try Play.");
    });
  }

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const visibilityChanged = () => setVisible(!document.hidden);
    const motionChanged = () => {
      if (motion.matches) setPlaying(false);
    };
    const video = videoRef.current!;
    const loaded = () => {
      setDuration(video.duration);
      setPlaying(!motion.matches);
    };
    const capturePosition = () => {
      if (!hold.current && !video.ended) setTime(video.currentTime);
    };
    if (video.readyState >= 1) loaded();
    video.addEventListener("pause", capturePosition);
    video.addEventListener("seeked", capturePosition);
    video.addEventListener("loadedmetadata", loaded);
    document.addEventListener("visibilitychange", visibilityChanged);
    motion.addEventListener("change", motionChanged);
    return () => {
      video.removeEventListener("loadedmetadata", loaded);
      video.removeEventListener("pause", capturePosition);
      video.removeEventListener("seeked", capturePosition);
      document.removeEventListener("visibilitychange", visibilityChanged);
      motion.removeEventListener("change", motionChanged);
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current!;
    if (!playing || !visible || !duration) return;

    let frame: number;
    if (hold.current) hold.current.since = performance.now();
    else play(video);

    const tick = (now: number) => {
      if (video.ended && !hold.current) {
        hold.current = { elapsed: 0, since: now };
      }
      const tail = hold.current;
      const position = tail
        ? video.duration + tail.elapsed + Math.max(0, now - tail.since) / 1000
        : video.currentTime;
      if (position >= cycleEnd()) {
        hold.current = null;
        video.currentTime = 0;
        setTime(0);
        play(video);
      } else {
        setTime(position);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      video.pause();
      if (hold.current) {
        hold.current.elapsed += (performance.now() - hold.current.since) / 1000;
        setTime(duration + hold.current.elapsed);
      }
    };
  }, [playing, visible, duration]);

  function seek(seconds: number) {
    const video = videoRef.current;
    if (!video || !duration) return;
    if (seconds >= duration) {
      video.pause();
      hold.current = { elapsed: seconds - duration, since: performance.now() };
      video.currentTime = duration;
    } else {
      hold.current = null;
      video.currentTime = seconds;
      if (playing && visible && video.paused) play(video);
    }
    setTime(seconds);
  }

  return {
    videoRef, duration, end, time: Math.min(time, end), seek,
    playing, setPlaying, message, setMessage,
  };
}
