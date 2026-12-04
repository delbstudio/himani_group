"use client";

import { useEffect, useRef, useState } from "react";
import landDots from "@/lib/land-dots.json";

export type GlobePlace = { id: string; city: string; country: string; kind: string; lat: number; lng: number; description?: string };

const RAD = Math.PI / 180;
type V3 = [number, number, number];
const toVec = (lat: number, lng: number): V3 => [Math.cos(lat * RAD) * Math.sin(lng * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lng * RAD)];
const wrap = (a: number) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};
function slerp(a: V3, b: V3, t: number): V3 {
  const d = Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const w = Math.acos(d);
  if (w < 1e-6) return a;
  const s = Math.sin(w), k1 = Math.sin((1 - t) * w) / s, k2 = Math.sin(t * w) / s;
  return [a[0] * k1 + b[0] * k2, a[1] * k1 + b[1] * k2, a[2] * k1 + b[2] * k2];
}

// Unit vectors of the land dots, computed once
let DOTS: Float32Array | null = null;
function dots() {
  if (DOTS) return DOTS;
  const src = landDots as number[];
  const out = new Float32Array((src.length / 2) * 3);
  for (let i = 0, j = 0; i < src.length; i += 2, j += 3) {
    const v = toVec(src[i], src[i + 1]);
    out[j] = v[0];
    out[j + 1] = v[1];
    out[j + 2] = v[2];
  }
  return (DOTS = out);
}

function themeRgb(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const m = /^#([0-9a-f]{6})$/i.exec(v);
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}

type Labels = { hq?: string; office?: string; market?: string; hint?: string };

/**
 * Interactive golden globe for "Rooted in Dubai".
 * - Turns slowly by itself; grab it (mouse or finger) to spin it, it keeps spinning a little and then settles.
 * - Shows every published place from Admin → Locations: the head office pulses, golden arcs with a travelling
 *   light link it to the other places, and each place is labelled.
 * - Tap or click a place (or its button below) to turn the globe to it and see its details.
 * - Pauses while off screen; stays still for visitors who prefer reduced motion.
 */
export default function GoldenGlobe({ places, labels = {} }: { places: GlobePlace[]; labels?: Labels }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hq = places.find((p) => p.kind === "hq") || places[0] || null;
  const [selected, setSelected] = useState<string | null>(hq?.id ?? null);
  const state = useRef({
    selected: (hq?.id ?? null) as string | null,
    focus: null as null | { yaw: number; pitch: number },
    places,
    onPick: (_id: string) => {},
  });
  state.current.places = places;

  const pick = (id: string) => {
    setSelected(id);
    const p = places.find((x) => x.id === id);
    state.current.selected = id;
    if (p) state.current.focus = { yaw: -p.lng * RAD, pitch: Math.max(-0.9, Math.min(0.9, p.lat * RAD * 0.8)) };
  };
  state.current.onPick = pick;

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const D = dots();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const GOLD = themeRgb("--accent", "198,162,104");
    const CHAMP = themeRgb("--accent-on-dark", "233,214,177");
    const DEEP = themeRgb("--deep", "11,38,27");
    const DARK = themeRgb("--dark", "7,27,20");
    const S = state.current;
    const start = hq ? hq : { lat: 22, lng: 55 };
    let yaw = -start.lng * RAD + 0.55;
    let pitch = Math.max(-0.6, Math.min(0.6, start.lat * RAD * 0.8));
    let vy = 0, vp = 0, dragging = false, lastTouch = 0;
    let W = 0, H = 0, R = 0, cx = 0, cy = 0, dpr = 1, raf = 0, last = performance.now(), visible = true;
    let markers: { id: string; x: number; y: number }[] = [];

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = canvas.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width * dpr));
      H = Math.max(1, Math.round(r.height * dpr));
      canvas.width = W;
      canvas.height = H;
      R = Math.min(W, H) * 0.4;
      cx = W / 2;
      cy = H / 2;
    };

    const rot = (v: V3, cY: number, sY: number, cP: number, sP: number): V3 => {
      const x1 = v[0] * cY + v[2] * sY;
      const z1 = -v[0] * sY + v[2] * cY;
      return [x1, v[1] * cP - z1 * sP, v[1] * sP + z1 * cP];
    };

    const draw = (t: number) => {
      const cY = Math.cos(yaw), sY = Math.sin(yaw), cP = Math.cos(pitch), sP = Math.sin(pitch);
      const P = (v: V3, r = 1) => {
        const p = rot(v, cY, sY, cP, sP);
        return { x: cx + p[0] * R * r, y: cy - p[1] * R * r, z: p[2], vis: p[2] > 0 || Math.hypot(p[0], p[1]) * r > 1 };
      };
      ctx.clearRect(0, 0, W, H);

      // atmosphere glow
      const halo = ctx.createRadialGradient(cx, cy, R * 0.92, cx, cy, R * 1.35);
      halo.addColorStop(0, `rgba(${GOLD},0.28)`);
      halo.addColorStop(0.5, `rgba(${GOLD},0.08)`);
      halo.addColorStop(1, `rgba(${GOLD},0)`);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.35, 0, Math.PI * 2);
      ctx.fill();

      // sphere body: deep green with a warm light from the upper left
      const body = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.45, R * 0.05, cx, cy, R * 1.02);
      body.addColorStop(0, `rgba(${GOLD},0.22)`);
      body.addColorStop(0.35, `rgba(${DEEP},0.95)`);
      body.addColorStop(1, `rgba(${DARK},1)`);
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();

      // gold grid (front side only)
      ctx.lineWidth = 0.8 * dpr;
      ctx.strokeStyle = `rgba(${GOLD},0.14)`;
      const line = (pts: V3[]) => {
        ctx.beginPath();
        let pen = false;
        for (const v of pts) {
          const p = P(v);
          if (p.z > 0) {
            pen ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
            pen = true;
          } else pen = false;
        }
        ctx.stroke();
      };
      for (let m = 0; m < 12; m++) line(Array.from({ length: 46 }, (_, k) => toVec(-90 + k * 4, m * 30)));
      for (let la = -60; la <= 60; la += 30) line(Array.from({ length: 91 }, (_, k) => toVec(la, k * 4)));

      // land dots, gold, brighter towards the front
      const buckets = 6;
      const paths = Array.from({ length: buckets }, () => new Path2D());
      const ds = 1.7 * dpr;
      for (let j = 0; j < D.length; j += 3) {
        const x = D[j], y = D[j + 1], z = D[j + 2];
        const x1 = x * cY + z * sY;
        const z1 = -x * sY + z * cY;
        const z2 = y * sP + z1 * cP;
        if (z2 <= 0.03) continue;
        const y2 = y * cP - z1 * sP;
        const b = Math.min(buckets - 1, Math.floor(z2 * buckets));
        paths[b].rect(cx + x1 * R - ds / 2, cy - y2 * R - ds / 2, ds, ds);
      }
      for (let b = 0; b < buckets; b++) {
        ctx.fillStyle = `rgba(${b > 4 ? CHAMP : GOLD},${0.42 + (b / (buckets - 1)) * 0.58})`;
        ctx.fill(paths[b]);
      }

      // rim light
      const rim = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      rim.addColorStop(0, `rgba(${CHAMP},0.95)`);
      rim.addColorStop(0.5, `rgba(${GOLD},0.6)`);
      rim.addColorStop(1, `rgba(${GOLD},0.22)`);
      ctx.strokeStyle = rim;
      ctx.lineWidth = 1.6 * dpr;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();

      // arcs from the head office, with a travelling light
      const list = S.places;
      if (hq) {
        const a = toVec(hq.lat, hq.lng);
        list.forEach((pl, i) => {
          if (pl.id === hq.id) return;
          const b = toVec(pl.lat, pl.lng);
          const ang = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
          const lift = 0.05 + ang * 0.18;
          const N = 60;
          const pts = Array.from({ length: N + 1 }, (_, k) => P(slerp(a, b, k / N), 1 + lift * Math.sin((Math.PI * k) / N)));
          const on = S.selected === pl.id;
          ctx.lineWidth = (on ? 1.8 : 1.1) * dpr;
          ctx.strokeStyle = on ? `rgba(${CHAMP},0.95)` : `rgba(${GOLD},0.6)`;
          ctx.beginPath();
          let pen = false;
          for (const p of pts) {
            if (p.vis) {
              pen ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
              pen = true;
            } else pen = false;
          }
          ctx.stroke();
          const head = Math.floor((reduce ? 0.6 : ((t / 1000) * 0.25 + i * 0.19) % 1) * N);
          ctx.lineWidth = 2.2 * dpr;
          for (let k = Math.max(1, head - 9); k <= head; k++) {
            const p0 = pts[k - 1], p1 = pts[k];
            if (!p0.vis || !p1.vis) continue;
            ctx.strokeStyle = `rgba(${CHAMP},${((k - head + 9) / 9) * 0.95})`;
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
        });
      }

      // markers and labels
      markers = [];
      const placed: { x: number; y: number; w: number; h: number }[] = [];
      ctx.font = `600 ${11 * dpr}px Arial, sans-serif`;
      ctx.textBaseline = "middle";
      const ordered = [...list].sort((p, q) => (p.id === S.selected ? -1 : q.id === S.selected ? 1 : p.kind === "hq" ? -1 : 1));
      for (const pl of ordered) {
        const p = P(toVec(pl.lat, pl.lng));
        if (p.z <= 0.04) continue;
        const fade = Math.min(1, (p.z - 0.04) * 4);
        const isHq = pl.kind === "hq";
        const on = S.selected === pl.id;
        markers.push({ id: pl.id, x: p.x / dpr, y: p.y / dpr });
        if (isHq || on) {
          const k = reduce ? 0.5 : ((t / 1000) * 0.65) % 1;
          ctx.beginPath();
          ctx.arc(p.x, p.y, (6 + k * 20) * dpr, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${CHAMP},${(1 - k) * 0.8 * fade})`;
          ctx.lineWidth = 1.2 * dpr;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, (isHq ? 5 : on ? 4.5 : 3.6) * dpr, 0, Math.PI * 2);
        if (pl.kind === "market" && !on) {
          ctx.fillStyle = `rgba(${DARK},${fade})`;
          ctx.fill();
          ctx.strokeStyle = `rgba(${CHAMP},${fade})`;
          ctx.lineWidth = 1.4 * dpr;
          ctx.stroke();
        } else {
          ctx.fillStyle = `rgba(${CHAMP},${fade})`;
          ctx.fill();
        }
        if (fade > 0.35) {
          const text = pl.city.toUpperCase();
          const w = ctx.measureText(text).width + 16 * dpr, h = 22 * dpr, g = 10 * dpr;
          const cands = [
            { x: p.x + g, y: p.y - g - h },
            { x: p.x + g, y: p.y + g },
            { x: p.x - g - w, y: p.y - g - h },
            { x: p.x - g - w, y: p.y + g },
          ].map((c) => ({ ...c, w, h }));
          const inside = (c: { x: number; y: number; w: number; h: number }) => c.x >= 2 && c.y >= 2 && c.x + c.w <= W - 2 && c.y + c.h <= H - 2;
          const box = cands.find((c) => inside(c) && !placed.some((b) => c.x < b.x + b.w && c.x + c.w > b.x && c.y < b.y + b.h && c.y + c.h > b.y));
          if (!box) continue;
          placed.push(box);
          const strong = isHq || on;
          ctx.fillStyle = strong ? `rgba(${GOLD},${0.95 * fade})` : `rgba(${DARK},${0.85 * fade})`;
          ctx.fillRect(box.x, box.y, box.w, box.h);
          ctx.strokeStyle = `rgba(${GOLD},${0.5 * fade})`;
          ctx.lineWidth = 1 * dpr;
          ctx.strokeRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1);
          ctx.fillStyle = strong ? `rgba(${DARK},${fade})` : `rgba(${CHAMP},${fade})`;
          ctx.fillText(text, box.x + 8 * dpr, box.y + h / 2 + 0.5 * dpr);
        }
      }
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (S.focus) {
        const dy = wrap(S.focus.yaw - yaw), dp = S.focus.pitch - pitch;
        yaw += dy * Math.min(1, dt * 3.2);
        pitch += dp * Math.min(1, dt * 3.2);
        if (Math.abs(dy) < 0.002 && Math.abs(dp) < 0.002) S.focus = null;
        lastTouch = now;
      } else if (!dragging) {
        yaw += vy;
        pitch += vp;
        vy *= 0.94;
        vp *= 0.94;
        if (!reduce && now - lastTouch > 2500) yaw -= dt * ((Math.PI * 2) / 50); // one turn about every 50 s
      }
      pitch = Math.max(-1.1, Math.min(1.1, pitch));
      draw(now);
    };

    // grab and spin (mouse, pen or finger); a tap on a place selects it
    let px = 0, py = 0, moved = 0;
    const down = (e: PointerEvent) => {
      dragging = true;
      S.focus = null;
      px = e.clientX;
      py = e.clientY;
      moved = 0;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* capture is optional */
      }
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const k = 1 / (R / dpr || 200);
      const dx = (e.clientX - px) * k, dy = (e.clientY - py) * k;
      moved += Math.abs(e.clientX - px) + Math.abs(e.clientY - py);
      yaw += dx;
      pitch += dy;
      vy = dx;
      vp = dy;
      px = e.clientX;
      py = e.clientY;
      lastTouch = performance.now();
    };
    const up = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      lastTouch = performance.now();
      if (moved < 6) {
        const r = canvas.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top;
        const hit = markers.find((m) => Math.hypot(m.x - x, m.y - y) < 18);
        if (hit) S.onPick(hit.id);
      }
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);

    const ro = new ResizeObserver(() => {
      resize();
      draw(performance.now());
    });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
    });
    io.observe(canvas);
    resize();
    draw(performance.now());
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const current = places.find((p) => p.id === selected) || hq;
  const kind = (k: string) => (k === "hq" ? labels.hq || "Head office" : k === "market" ? labels.market || "Market" : labels.office || "Office");

  return (
    <div className="gglobe-box">
      <div className="gglobe">
        <canvas ref={canvasRef} role="img" aria-label={`Interactive globe showing ${places.map((p) => p.city).join(", ") || "our locations"}`} />
      </div>
      {current ? (
        <div className="gglobe-card" aria-live="polite">
          <small>{kind(current.kind)}</small>
          <strong>{current.city}</strong>
          <span>{[current.country, current.description && current.description.toLowerCase() !== kind(current.kind).toLowerCase() ? current.description : ""].filter(Boolean).join(" · ")}</span>
        </div>
      ) : null}
      {places.length > 1 ? (
        <div className="chips gglobe-chips">
          {places.map((p) => (
            <button key={p.id} type="button" className={`chip ${p.kind} ${selected === p.id ? "on" : ""}`} onClick={() => pick(p.id)} aria-pressed={selected === p.id} suppressHydrationWarning>
              <i />
              {p.city}
            </button>
          ))}
        </div>
      ) : null}
      <p className="gglobe-hint">{labels.hint || "Drag to turn the globe"}</p>
    </div>
  );
}
