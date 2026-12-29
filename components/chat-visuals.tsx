"use client";

import { useEffect, useRef, useState } from "react";

type Phase = "idle" | "user-sent" | "agent-thinking" | "agent-responding" | "agent-speaking" | "agent-finished" | "agent-error";
type State = {
  phase: Phase;
  start: number;
  origin?: { x: number; y: number };
  pulses?: number;
};
const idle: State = { phase: "idle", start: 0 };
export type VisualState = State & {
  typing: boolean;
  amplitude: { current: number };
};

// Keep the two channels independent so drafting the next question doesn't stop a reply.
export function useChatVisuals(id: string | null, visible: boolean) {
  const [sessions, setSessions] = useState<Record<string, State>>({});
  const [typing, setTyping] = useState(false);
  const pause = useRef<number | undefined>(undefined);
  const timers = useRef(new Map<string, number>());
  const amplitude = useRef(0);
  const state = visible && id ? sessions[id] ?? idle : idle;
  const visual: VisualState = { ...state, typing: visible && typing, amplitude };

  useEffect(() => {
    const scheduled = timers.current;
    return () => {
      clearTimeout(pause.current);
      scheduled.forEach(timer => clearTimeout(timer));
    };
  }, []);

  function input(active: boolean) {
    clearTimeout(pause.current);
    setTyping(active);
    if (active) pause.current = window.setTimeout(() => setTyping(false), 650);
  }

  function enter(key: string, phase: Phase, details: Partial<Omit<State, "phase" | "start">> = {}) {
    clearTimeout(timers.current.get(key));
    timers.current.delete(key);
    const next = { phase, start: performance.now(), ...details };
    setSessions(prev => {
      const result = { ...prev };
      if (phase === "idle") delete result[key];
      else result[key] = next;
      return result;
    });
  }
  function after(key: string, ms: number, action: () => void) {
    timers.current.set(key, window.setTimeout(action, ms));
  }
  function finish(key: string) {
    enter(key, "agent-finished");
    after(key, 850, () => enter(key, "idle"));
  }
  function respond(key: string) {
    enter(key, "agent-responding", { pulses: 1 });
  }
  function sent(key: string, rect: DOMRect) {
    input(false);
    enter(key, "user-sent", { origin: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } });
    after(key, 180, () => enter(key, "agent-thinking"));
  }
  return {
    fail(key: string) {
      enter(key, "agent-error");
      after(key, 1800, () => enter(key, "idle"));
    },
    cancel: (key: string) => enter(key, "idle"),
    visual, input, sent, respond, finish,
    phase: visual.typing ? "user-typing" : visual.phase,
    busy: state.phase !== "idle" && state.phase !== "agent-finished" && state.phase !== "agent-error",
    think: (key: string) => enter(key, "agent-thinking"),
    speak: (key: string) => { amplitude.current = 0; enter(key, "agent-speaking"); },
    setAmplitude: (value: number) => { amplitude.current = Math.min(1, Math.max(0, value)); },
  };
}

