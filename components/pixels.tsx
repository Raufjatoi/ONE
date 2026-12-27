"use client";

import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (n: number) => Math.max(0, Math.min(1, n));

// Cache small repeating masks. Each cell has the same threshold in both directions.
const masks: string[] = [];
function dissolve(element: HTMLElement, progress: number) {
  const level = Math.round(clamp(progress) * 16);
  if (!level) { element.style.maskImage = ""; return; }
  if (!masks[level]) {
    const tile = document.createElement("canvas");
    tile.width = tile.height = 256;
    const ctx = tile.getContext("2d")!;
    let seed = 37;
    for (let y = 0; y < 256; y += 8) {
      for (let x = 0; x < 256; x += 8) {
        seed = (seed * 16807) % 2147483647;
        if (seed / 2147483647 >= level / 16) ctx.fillRect(x, y, 8, 8);
      }
    }
    masks[level] = "url(" + tile.toDataURL() + ")";
  }
  element.style.maskImage = masks[level];
}

export function usePageDissolve() {
  const main = useRef<HTMLElement>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  function transition(change: () => void, animate: boolean) {
    cancelAnimationFrame(frame.current);
    const el = main.current;
    if (!el) return change();
    dissolve(el, 0);
    el.style.opacity = "";
    if (!animate || reduced() || !CSS.supports("mask-image", "linear-gradient(black,black)")) return change();
    const start = performance.now();
    let swapped = false;
    const tick = (now: number) => {
      const progress = reduced() ? 1 : clamp((now - start) / 400);
      const amount = 1 - Math.abs(2 * progress - 1);
      dissolve(el, amount);
      el.style.opacity = progress === 1 ? "" : String(1 - amount * .65);
      if (!swapped && progress >= .5) {
        swapped = true;
        flushSync(change);
      }
      if (progress < 1) frame.current = requestAnimationFrame(tick);
    }
    frame.current = requestAnimationFrame(tick);
  }
  return { main, transition };
}

export function Startup() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    document.documentElement.removeAttribute("data-boot");
    if (!canvas || !ctx || reduced()) return;
    try { if (sessionStorage.getItem("one.intro")) return; } catch {}
    const stencil = document.createElement("canvas");
    stencil.width = 320;
    stencil.height = 120;
    const brush = stencil.getContext("2d")!;
    brush.font = "bold 112px Arial";
    brush.textAlign = "center";
    brush.letterSpacing = "-8px";
    brush.fillText("ONE.", 160, 99);
    const data = brush.getImageData(0, 0, 320, 120).data;
    const dots: { x: number; y: number; u: number; v: number; delay: number }[] = [];
    for (let y = 0; y < 120; y += 3) {
      for (let x = 0; x < 320; x += 3) {
        if (data[(y * 320 + x) * 4 + 3] > 128)
          dots.push({ x, y, u: Math.random(), v: Math.random(), delay: Math.random() });
      }
    }
    canvas.hidden = false;
    let frame = 0;
    let started = false;
    const start = performance.now();
    const finish = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", finish);
      window.removeEventListener("pointerdown", finish);
      canvas.hidden = true;
      dissolve(canvas, 0);
      canvas.width = canvas.height = 1;
    };
    const draw = (now: number) => {
      const ms = now - start;
      if (ms >= 1850 || reduced()) return finish();
      if (!started) {
        started = true;
        try { sessionStorage.setItem("one.intro", "1"); } catch {}
      }
      const w = innerWidth, h = innerHeight;
      const scale = Math.min(1, w / 420);
      const ratio = Math.min(2, devicePixelRatio);
      if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fff";
      for (const p of dots) {
        const time = ms - p.delay * 320;
        const spread = (1 - clamp((time - 110) / 650)) ** 3;
        ctx.globalAlpha = clamp(time / 240);
        const x = (p.x - 160) * scale;
        const y = (p.y - 76) * scale;
        ctx.fillRect(w / 2 + x + spread * ((p.u - .5) * w - x),
          h / 2 + y + spread * ((p.v - .5) * h - y), 2.65 * scale, 2.65 * scale);
      }
      ctx.globalAlpha = clamp((ms - 930) / 250);
      ctx.font = "11px monospace";
      ctx.textAlign = "center";
      ctx.letterSpacing = "3px";
      ctx.fillText("BUSINESS WORKSPACE", w / 2, h / 2 + 62 * scale);
      dissolve(canvas, (ms - 1370) / 480);
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    window.addEventListener("keydown", finish);
    window.addEventListener("pointerdown", finish);
    return finish;
  }, []);
  return <canvas ref={ref} hidden className="startup" aria-hidden="true" />;
}
