"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { VisualState } from "./chat-visuals";

type Pulse = { x: number; y: number; start: number; kind: "click" | "agent" | "user" };
const clamp = (x: number) => Math.max(0, Math.min(1, x));

type SignalProps = {
  light: boolean;
  visual: VisualState;
  composer: RefObject<HTMLFormElement | null>;
  avatar: RefObject<HTMLDivElement | null>;
};

export function Signal({ light, visual, composer, avatar }: SignalProps) {
  const current = useRef(visual);
  useLayoutEffect(() => { current.current = visual; }, [visual]);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0, last = 0, width = 0, height = 0;
    let points: { x: number; y: number; seed: number; size: number }[] = [];
    let pulses: Pulse[] = [];
    let emitted = 0, eventStart = -1, green = 0, blue = 0, measured = -Infinity;
    let field: DOMRect | undefined, mark: DOMRect | undefined;
    let x = -500, y = -500, targetX = x, targetY = y, strength = 0, inside = false;
    const ink = light ? "#181818" : "#ffffff";

    function move(event: PointerEvent) {
      if (event.pointerType === "touch") return;
      targetX = event.clientX;
      targetY = event.clientY;
      if (!inside) { x = targetX; y = targetY; }
      inside = true;
    }
    function leave() { inside = false; }
    function pulse(event: MouseEvent) {
      if (motion.matches || !event.detail || window.getSelection()?.toString()) return;
      if ((event.target as Element).closest("button,form,a,input,.drawer,.account-popover")) return;
      const clicks = pulses.filter(p => p.kind === "click").slice(-2);
      pulses = pulses.filter(p => p.kind !== "click");
      pulses.push(...clicks, { x: event.clientX, y: event.clientY, start: performance.now(), kind: "click" });
    }

    const draw = (now: number) => {
      if (document.hidden) return;
      const still = motion.matches;
      if (!still) frame = requestAnimationFrame(draw);
      const active = pulses.some(p => p.start <= now) || Math.abs(strength - Number(inside)) > .01 ||
        Math.abs(targetX - x) + Math.abs(targetY - y) > .5;
      if (last && now - last < (active ? 16 : 40)) return;
      const dt = last ? Math.min(100, now - last) : 16;
      last = now;
      const state = current.current;
      const { phase, typing, start, origin } = state;
      const failed = phase === "agent-error";
      const progress = clamp((now - start) / 1800);
      const red = failed && !still ? 1.4 * Math.sin(Math.PI * progress) * (1 - progress) : 0;
      if (start !== eventStart) {
        eventStart = start;
        measured = -Infinity;
        if (phase === "idle" || failed) pulses = pulses.filter(p => p.kind === "click");
        if (failed) blue = green = 0;
        if (!still && phase === "user-sent" && origin) {
          pulses.push({ ...origin, start, kind: "user" });
        }
        emitted = 0;
      }
      if (!still && phase === "agent-responding" && emitted < (state.pulses ?? 1) && now - start >= emitted * 650) {
        const side = .05 + Math.random() * .2;
        pulses.push({
          x: width * (emitted % 2 ? 1 - side : side), y: height * (.2 + Math.random() * .43),
          start: now, kind: "agent",
        });
        emitted++;
      }
      const breathing = .5 - .5 * Math.cos((now - start) * .0038);
      const intensity = phase === "agent-thinking" ? .25 + breathing * .48
        : phase === "agent-responding" ? .62 + breathing * .14
        : phase === "agent-speaking" ? .26 + .74 * state.amplitude.current : 0;
      green += (Number(typing) - green) * (1 - Math.exp(-dt / (typing ? 165 : 300)));
      blue += (intensity - blue) * (1 - Math.exp(-dt / (intensity ? 145 : 280)));
      if (still) green = blue = 0;
      // Sample layout only during activity, independent of the rate of key events.
      if ((typing || intensity) && now - measured > 100) {
        measured = now;
        if (typing) field = composer.current?.getBoundingClientRect();
        if (intensity) mark = avatar.current?.getBoundingClientRect();
      }
      const agentX = mark?.left ?? width * .25;
      const agentY = mark?.top ?? height * .4;
      const fieldY = field ? field.top + field.height / 2 : height;
      const reach = Math.min(260, width * .42);
      const typingReach = Math.min(200, reach);
      const t = still ? 0 : now / 1000;
      x += (targetX - x) * .24;
      y += (targetY - y) * .24;
      strength = still ? 0 : strength + (Number(inside) - strength) * .14;
      pulses = pulses.filter(p => !still && now - p.start < 1250);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = ink;
      let paint = ink;
      const radius = Math.min(width * .32, 175);
      const amplitude = Math.min(height * .2, width * .19);
      const mobile = width < 700;
      // A folded sheet of dots, fading toward the reading column.
      const columns = Math.min(360, Math.ceil(width / (mobile ? 5 : 4)));
      const rows = mobile ? 31 : 53;
      const pixel = (px: number, py: number, size: number, opacity: number, seed: number) => {
        const dx = px - x, dy = py - y;
        const hover = strength * Math.max(0, 1 - (dx * dx + dy * dy) / (radius * radius)) ** 3;
        let wave = 0, human = 0, agent = 0;
        if (field && green > .01) {
          const gap = Math.max(field.left - px, px - field.right, 0);
          const dist = (gap * gap + (py - fieldY) ** 2) / (typingReach * typingReach);
          human = green * clamp(1 - dist) * (.27 + seed * .33);
          py += human * Math.sin(t * 3 + seed * 30) * 5;
          px += human * Math.cos(t * 2 + seed * 50) * 5;
        }
        if (blue + red > .01) {
          const dist = ((px - agentX) ** 2 + (py - agentY) ** 2) / (reach * reach * 2);
          agent = (blue + red) * (.095 + .5 * clamp(1 - dist)) * (.4 + seed);
        }
        for (const p of pulses) {
          const age = (now - p.start) / 1250;
          if (age < 0) continue;
          const distance = Math.sqrt((px - p.x) ** 2 + (py - p.y) ** 2);
          const ring = Math.max(0, 1 - Math.abs(distance - age * 490) / 42) * (1 - age);
          if (p.kind === "user") human += ring * .95;
          else if (p.kind === "agent") agent += ring * .55;
          else wave += ring;
        }
        const tint = Math.max(human, agent);
        const colored = tint > .018 + (1 - seed) * .13;
        let color = ink;
        if (colored) color = human > agent
          ? (seed > .65 ? "#34D399" : "#10B981")
          : failed ? (seed > .65 ? "#FF8080" : "#EF4444")
          : (seed > .65 ? "#60A5FA" : "#246BFF");
        else if (wave > .05 && seed > .38) color = "#246BFF";
        if (color !== paint) ctx.fillStyle = paint = color;
        const side = size + hover * 1.8 + wave * 3 + tint * .95;
        ctx.globalAlpha = clamp(opacity + hover * .44 + wave * 1.25 + tint * .42);
        ctx.fillRect(px + dx * hover * .42, py + dy * hover * .42, side, side);
      }
      for (const p of points) {
        const phase = p.seed * 60;
        pixel(p.x + 5 * Math.sin(t * .29 + phase), p.y + 7 * Math.cos(t * .23 + phase),
          p.size, (.18 + .09 * Math.sin(phase + t)) * p.seed, p.seed);
      }
      for (let i = 0; i <= columns; i++) {
        const u = i / columns;
        const edge = Math.abs(u - .5) * 2;
        if (edge < .27) continue;
        const fade = clamp((edge - .27) * 1.75) ** 2 * (mobile ? .52 : 1);
        const phase = u * 11 + t * .24;
        const base = height * .47 + amplitude * .42 * Math.sin(phase);
        for (let j = 0; j < rows; j++) {
          const v = j / rows - .5;
          const py = base + amplitude * (v * 1.7 + .61 * Math.sin(phase + v * 4 + .45 * Math.sin(t * .32)) + .24 * Math.cos(u * 21 - t * .18 + v * 3));
          const seed = ((i * 137 + j * 73 + i * j * 17) % 101) / 101;
          pixel(u * width, py, .85 + seed * .9, fade * (.14 + seed * .46) * (1 - 4 * v * v), seed);
        }
      }
    };
    const restart = () => {
      cancelAnimationFrame(frame);
      last = 0;
      draw(performance.now());
    };
    const resize = () => {
      width = element.clientWidth;
      height = element.clientHeight;
      const ratio = Math.min(devicePixelRatio, 1.5);
      element.width = Math.round(width * ratio);
      element.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = Math.min(5200, width * height / (width < 700 ? 550 : 340));
      points = Array.from({ length: count }, () => ({
        x: Math.random() * width, y: Math.random() * height,
        seed: Math.random(), size: .85 + Math.random() ** 4 * 2.3,
      }));
      restart();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", leave);
    window.addEventListener("click", pulse);
    document.addEventListener("visibilitychange", restart);
    motion.addEventListener("change", restart);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", leave);
      window.removeEventListener("click", pulse);
      document.removeEventListener("visibilitychange", restart);
      motion.removeEventListener("change", restart);
    };
  }, [light, avatar, composer]);
  return <canvas className="signal" ref={canvas} aria-hidden="true" />;
}
