import { useCallback, useEffect, useRef, useState } from "react";
import type { Track } from "../types";
import { hashString } from "../lib/format";

interface SynthHandle {
  stop: () => void;
}

function playSynth(seed: string): SynthHandle {
  const Context =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!Context) throw new Error("Audio is not available in this browser.");

  const context = new Context();
  void context.resume();
  const master = context.createGain();
  master.gain.value = 0.08;
  master.connect(context.destination);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    void context.close();
  };

  const hash = hashString(seed);
  const root = 174 + (hash % 90);
  const steps = [0, 7, 12, 10, 7, 3, 0, 12];

  steps.forEach((semitones, index) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = index % 2 === 0 ? "sine" : "triangle";
    oscillator.frequency.value = root * 2 ** (semitones / 12);
    const start = context.currentTime + index * 0.28;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.9, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.5);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(start);
    oscillator.stop(start + 0.55);
  });

  const closeTimer = window.setTimeout(close, steps.length * 280 + 400);

  return {
    stop: () => {
      window.clearTimeout(closeTimer);
      close();
    },
  };
}

/**
 * One preview at a time. Live tracks use Spotify's 30s MP3 when it exists;
 * demo tracks fall back to a short generated motif so the interaction is still
 * testable without any audio assets.
 */
export function usePreview() {
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const synthRef = useRef<SynthHandle | null>(null);
  const synthTimer = useRef<number | null>(null);

  const clearSynth = useCallback(() => {
    synthRef.current?.stop();
    synthRef.current = null;
    if (synthTimer.current !== null) {
      window.clearTimeout(synthTimer.current);
      synthTimer.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    clearSynth();
    setPlayingId(null);
  }, [clearSynth]);

  const toggle = useCallback(
    (track: Track) => {
      if (playingId === track.id) {
        stop();
        return;
      }

      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      clearSynth();

      if (track.previewUrl) {
        const audio = new Audio(track.previewUrl);
        audio.preload = "auto";
        audio.volume = 0.7;
        audio.addEventListener("ended", () => {
          if (audioRef.current === audio) {
            audioRef.current = null;
            setPlayingId(null);
          }
        });
        audioRef.current = audio;
        setPlayingId(track.id);
        void audio.play().catch(() => {
          setPlayingId(null);
          audioRef.current = null;
        });
        return;
      }

      try {
        const handle = playSynth(track.id);
        synthRef.current = handle;
        setPlayingId(track.id);
        synthTimer.current = window.setTimeout(() => {
          clearSynth();
          setPlayingId(null);
        }, 2800);
      } catch {
        setPlayingId(null);
      }
    },
    [clearSynth, playingId, stop]
  );

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      synthRef.current?.stop();
      if (synthTimer.current !== null) window.clearTimeout(synthTimer.current);
    };
  }, []);

  return { playingId, toggle, stop };
}
