"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowDown, ArrowRight, Cpu } from "lucide-react";

interface BurstParticle {
  angle: number;
  elevation: number;
  speed: number;
  size: number;
  color: string;
  orbitRing: number;
  orbitPhase: number;
  isStreak: boolean;
}

const ORBIT_TILTS = [-0.52, 0.52, 1.57];
const PARTICLE_COLORS = ["#2EE59D", "#22D3EE", "#34D399", "#60A5FA", "#A7F3D0"];

interface ScrollAtomExplosionProps {
  activeSmiles: string;
}

export default function ScrollAtomExplosion({ activeSmiles }: ScrollAtomExplosionProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const hintRef = useRef<HTMLDivElement | null>(null);
  const phaseLabelRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const track = trackRef.current;
    const canvas = canvasRef.current;
    if (!track || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    gsap.registerPlugin(ScrollTrigger);

    // Precompute deterministic particles once (zero allocations per frame)
    const count = 240;
    const particles: BurstParticle[] = [];
    for (let i = 0; i < count; i++) {
      const seed = (i * 9301 + 49297) % 233280;
      const rnd = seed / 233280;
      const seed2 = ((i + 71) * 9301 + 49297) % 233280;
      const rnd2 = seed2 / 233280;
      particles.push({
        angle: rnd * Math.PI * 2,
        elevation: (rnd2 - 0.5) * 2.0,
        speed: 0.45 + ((i * 37) % 100) / 70,
        size: 1.4 + ((i * 19) % 10) * 0.28,
        color: PARTICLE_COLORS[i % PARTICLE_COLORS.length],
        orbitRing: i % 3,
        orbitPhase: (i / count) * Math.PI * 2 * 3,
        isStreak: i % 3 === 0,
      });
    }

    const nucleons = [
      { dx: -16, dy: -12, r: 14, c: "#2EE59D" },
      { dx: 17, dy: -11, r: 13, c: "#22D3EE" },
      { dx: -11, dy: 16, r: 13.5, c: "#34D399" },
      { dx: 14, dy: 14, r: 14, c: "#60A5FA" },
      { dx: 0, dy: -19, r: 12.5, c: "#2EE59D" },
      { dx: -21, dy: 3, r: 11.5, c: "#22D3EE" },
      { dx: 21, dy: 3, r: 11.5, c: "#34D399" },
      { dx: 0, dy: 0, r: 16, c: "#A7F3D0" },
    ];

    // Subtle ambient field dots filling the widescreen canvas
    const bgDots: { nx: number; ny: number; r: number; a: number; c: string }[] = [];
    for (let i = 0; i < 90; i++) {
      const rx = ((i * 7331 + 1291) % 1000) / 1000;
      const ry = ((i * 4219 + 3313) % 1000) / 1000;
      bgDots.push({
        nx: rx,
        ny: ry,
        r: 1.0 + (i % 3) * 0.7,
        a: 0.14 + (i % 5) * 0.05,
        c: PARTICLE_COLORS[i % PARTICLE_COLORS.length],
      });
    }

    let width = 1280;
    let height = 720;
    let dpr = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(320, rect.width || window.innerWidth);
      height = Math.max(320, rect.height || window.innerHeight * 0.85);
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    let progress = 0;
    let inView = true;
    let spinAngle = 0;
    let lastTime = performance.now();
    let animId = 0;

    const drawFrame = (now: number) => {
      animId = requestAnimationFrame(drawFrame);
      if (!inView) return;

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const p = reducedMotion ? 0 : progress;

      // Speed accelerates smoothly before the explosion
      const accel = 1 + Math.min(1, p / 0.5) * 4.5;
      if (!reducedMotion) {
        spinAngle += dt * 0.55 * accel;
      }

      // 0.0 -> 0.55 zoom in toward core
      const zoomT = Math.min(1, p / 0.55);
      const zoomScale = 1 + zoomT * zoomT * 1.45;

      // 0.50 -> 0.82 explosion burst
      const burstT = Math.max(0, Math.min(1, (p - 0.45) / 0.37));
      const burstEase = 1 - Math.pow(1 - burstT, 3);

      // 0.78 -> 1.0 gentle fade into particle field
      const fieldFade = p > 0.78 ? 1 - (p - 0.78) / 0.35 : 1;

      const cx = width * 0.5;
      const cy = height * (0.40 + zoomT * 0.08);
      const baseRx = Math.min(width * 0.42, height * 0.62) * zoomScale;
      const baseRy = baseRx * 0.34;

      ctx.clearRect(0, 0, width, height);

      // Ambient widescreen quantum dust
      for (let i = 0; i < bgDots.length; i++) {
        const d = bgDots[i];
        ctx.globalAlpha = d.a * fieldFade;
        ctx.fillStyle = d.c;
        ctx.beginPath();
        ctx.arc(d.nx * width, d.ny * height, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Background ambient radial glow
      const flashAlpha = 0.16 + Math.sin(burstT * Math.PI) * 0.42;
      const bgGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(220, baseRx * 1.4));
      bgGrad.addColorStop(0, `rgba(46, 229, 157, ${Math.min(0.75, flashAlpha)})`);
      bgGrad.addColorStop(0.35, `rgba(34, 211, 238, ${0.1 * fieldFade})`);
      bgGrad.addColorStop(1, "rgba(10, 15, 20, 0)");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      // Draw tilted elliptical orbital rings (fade out during burst)
      const ringAlpha = Math.max(0, 1 - burstT * 1.7) * 0.42;
      if (ringAlpha > 0.01) {
        ORBIT_TILTS.forEach((tilt, idx) => {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(tilt + spinAngle * (idx === 1 ? -0.15 : 0.15));
          ctx.beginPath();
          ctx.ellipse(0, 0, baseRx, baseRy, 0, 0, Math.PI * 2);
          ctx.strokeStyle =
            idx === 0
              ? `rgba(46, 229, 157, ${ringAlpha})`
              : idx === 1
                ? `rgba(34, 211, 238, ${ringAlpha})`
                : `rgba(96, 165, 250, ${ringAlpha})`;
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Orbiting bright electron dots on each ring
          const dotAngle = spinAngle * (idx === 1 ? -1.4 : 1.15) + idx * 2.1;
          const ex = Math.cos(dotAngle) * baseRx;
          const ey = Math.sin(dotAngle) * baseRy;
          ctx.beginPath();
          ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(167, 243, 208, ${Math.min(1, ringAlpha * 2.4)})`;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(ex, ey, 11, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(46, 229, 157, ${ringAlpha * 0.7})`;
          ctx.fill();
          ctx.restore();
        });
      }

      // Draw nucleus core (expands & flashes during burst, then dissolves)
      const coreAlpha = Math.max(0, 1 - Math.max(0, burstT - 0.35) * 1.6);
      if (coreAlpha > 0.01) {
        const coreScale = zoomScale * (1 + burstEase * 0.7);
        nucleons.forEach((n) => {
          const nx = cx + n.dx * coreScale;
          const ny = cy + n.dy * coreScale;
          const nr = n.r * Math.min(2.1, coreScale * 0.85);
          ctx.beginPath();
          ctx.arc(nx, ny, nr, 0, Math.PI * 2);
          ctx.fillStyle = n.c;
          ctx.globalAlpha = coreAlpha * 0.65;
          ctx.fill();
        });
        // Bright center flash at peak explosion
        const coreFlash = Math.sin(burstT * Math.PI);
        if (coreFlash > 0.02) {
          ctx.globalAlpha = coreFlash * 0.9;
          ctx.beginPath();
          ctx.arc(cx, cy, 24 + coreFlash * 60, 0, Math.PI * 2);
          ctx.fillStyle = "#A7F3D0";
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // Draw 240 orbital + burst particles
      const maxSpread = Math.hypot(width, height) * 0.58;
      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        const tilt = ORBIT_TILTS[pt.orbitRing];
        const theta = pt.orbitPhase + spinAngle * (pt.orbitRing === 1 ? -0.9 : 0.75);

        // Position on tilted orbit
        const ox = Math.cos(theta) * baseRx * (0.9 + (i % 5) * 0.05);
        const oy = Math.sin(theta) * baseRy * (0.9 + (i % 5) * 0.05);
        const cosT = Math.cos(tilt);
        const sinT = Math.sin(tilt);
        const ringX = cx + ox * cosT - oy * sinT;
        const ringY = cy + ox * sinT + oy * cosT;

        // Explosion target position
        const dist = maxSpread * pt.speed * burstEase;
        const bx = cx + Math.cos(pt.angle) * dist;
        const by = cy + Math.sin(pt.angle) * dist + pt.elevation * burstEase * 90;

        // Blend from orbital ring to explosion field
        const x = ringX + (bx - ringX) * burstEase;
        const y = ringY + (by - ringY) * burstEase;
        const alpha = Math.max(0.05, (0.35 + 0.55 * burstEase) * fieldFade);
        const r = pt.size * (1 + burstEase * 0.9);

        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;

        if (pt.isStreak && burstT > 0.06 && burstT < 0.85) {
          const tail = 14 + burstT * 42 * pt.speed;
          const dirX = Math.cos(pt.angle);
          const dirY = Math.sin(pt.angle);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - dirX * tail, y - dirY * tail);
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = r * 0.85;
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();

      // Update overlay & phase indicator directly via refs (zero React re-renders)
      if (overlayRef.current) {
        const textFade = Math.max(0, 1 - p / 0.38);
        overlayRef.current.style.opacity = String(textFade);
        overlayRef.current.style.transform = `translateY(${-p * 60}px)`;
      }
      if (hintRef.current) {
        hintRef.current.style.opacity = String(Math.max(0, 1 - p / 0.18));
      }
      if (phaseLabelRef.current) {
        phaseLabelRef.current.textContent =
          p < 0.22
            ? "01 · Rotating Atom"
            : p < 0.45
              ? "02 · Zooming In"
              : p < 0.72
                ? "03 · Energy Burst"
                : "04 · Particle Field";
      }
    };

    const st = ScrollTrigger.create({
      trigger: track,
      start: "top top",
      end: "bottom bottom",
      scrub: true,
      onUpdate: (self) => {
        progress = self.progress;
      },
      onToggle: (self) => {
        inView = self.isActive || self.progress < 0.99;
      },
    });

    animId = requestAnimationFrame(drawFrame);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
      st.kill();
    };
  }, []);

  return (
    <section
      ref={trackRef}
      className="relative -mx-5 -mt-6 h-[200vh] w-[calc(100%+2.5rem)] lg:-mx-10 lg:w-[calc(100%+5rem)]"
      aria-label="MoleculePilot interactive atom hero"
    >
      <div className="sticky top-[76px] flex h-[calc(100vh-76px)] w-full flex-col items-center justify-end overflow-hidden border-b border-slate-400/15 bg-[#060B10] pb-16">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full"
          aria-hidden="true"
        />

        {/* Subtle bottom scrim so typography below atom stays crisp */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-[#060B10] via-[#060B10]/70 to-transparent"
        />

        {/* Phase readout pill */}
        <span
          ref={phaseLabelRef}
          className="absolute right-5 top-5 z-20 rounded-full border border-slate-400/20 bg-[#0A0F14]/80 px-3.5 py-1 font-mono text-[12px] text-[#22D3EE]"
        >
          01 · Rotating Atom
        </span>

        {/* Hero Typography cleanly positioned below the atom core (no overlap) */}
        <div
          ref={overlayRef}
          className="relative z-10 mx-auto max-w-3xl px-6 text-center"
        >
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-slate-400/20 bg-[#0A0F14]/80 px-4 py-1 font-mono text-[12px] uppercase tracking-widest text-[#22D3EE]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            MOSES 100k · REINFORCE Diversity RL · RDKit
          </div>

          <h1 className="font-display text-4xl font-bold leading-[1.06] tracking-tight text-[#F1F5F9] sm:text-5xl xl:text-[58px]">
            Molecule<span className="text-[#10B981]">Pilot</span>
          </h1>

          <p className="mt-2 font-mono text-[13px] uppercase tracking-[0.24em] text-[#94A3B8]">
            Explore · Generate · Discover
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3.5">
            <a
              href="#prompt-designer"
              className="lab-btn-primary inline-flex items-center gap-2 px-7 py-3 text-[15px]"
            >
              Start Designing
              <ArrowRight className="h-5 w-5" />
            </a>
            <Link
              href={`/inspector?smiles=${encodeURIComponent(activeSmiles)}`}
              className="lab-btn-secondary inline-flex items-center gap-2 px-6 py-3 text-[15px]"
            >
              <Cpu className="h-5 w-5 text-[#22D3EE]" />
              Inspect in 3D
            </Link>
          </div>
        </div>

        {/* Scroll hint */}
        <div
          ref={hintRef}
          className="absolute bottom-5 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1 font-mono text-[11px] uppercase tracking-widest text-[#94A3B8]"
        >
          <span>Scroll to zoom in</span>
          <ArrowDown className="h-4 w-4 text-[#10B981]" />
        </div>
      </div>
    </section>
  );
}
