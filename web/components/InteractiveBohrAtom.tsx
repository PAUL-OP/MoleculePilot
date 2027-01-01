"use client";

import { useEffect, useRef } from "react";

interface ElectronState {
  shellRadius: number;
  angle: number;
  speed: number;
  offsetX: number;
  offsetY: number;
  vx: number;
  vy: number;
  color: string;
}

const SHELLS = [
  { radius: 62, count: 2, speed: 0.018, color: "#2EE59D" },
  { radius: 108, count: 6, speed: -0.012, color: "#43C6D9" },
  { radius: 154, count: 8, speed: 0.0085, color: "#4C9BE8" },
];

export default function InteractiveBohrAtom() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const size = 400;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const cx = size / 2;
    const cy = size / 2;

    const electrons: ElectronState[] = [];
    SHELLS.forEach((shell) => {
      for (let i = 0; i < shell.count; i++) {
        electrons.push({
          shellRadius: shell.radius,
          angle: (i / shell.count) * Math.PI * 2,
          speed: shell.speed,
          offsetX: 0,
          offsetY: 0,
          vx: 0,
          vy: 0,
          color: shell.color,
        });
      }
    });

    const pointer = { x: -9999, y: -9999, active: false };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * size;
      pointer.y = ((e.clientY - rect.top) / rect.height) * size;
      pointer.active = true;
    };

    const onPointerLeave = () => {
      pointer.active = false;
      pointer.x = -9999;
      pointer.y = -9999;
    };

    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerleave", onPointerLeave);

    // Precomputed nucleus cluster offsets
    const nucleons = [
      { dx: -6, dy: -5, r: 7.5, c: "#2EE59D" },
      { dx: 7, dy: -4, r: 7, c: "#43C6D9" },
      { dx: -4, dy: 7, r: 7, c: "#4C9BE8" },
      { dx: 6, dy: 6, r: 7.5, c: "#2EE59D" },
      { dx: 0, dy: 0, r: 8, c: "#A78BFA" },
    ];

    let animId = 0;
    let inView = true;

    const observer = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting;
      },
      { threshold: 0.05 }
    );
    observer.observe(canvas);

    const render = () => {
      animId = requestAnimationFrame(render);
      if (!inView) return;
      ctx.clearRect(0, 0, size, size);

      // Soft radial aura behind nucleus
      const aura = ctx.createRadialGradient(cx, cy, 4, cx, cy, 175);
      aura.addColorStop(0, "rgba(46, 229, 157, 0.22)");
      aura.addColorStop(0.5, "rgba(67, 198, 217, 0.08)");
      aura.addColorStop(1, "rgba(5, 17, 16, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, 175, 0, Math.PI * 2);
      ctx.fill();

      // Bohr orbital rings
      SHELLS.forEach((shell, idx) => {
        ctx.beginPath();
        ctx.arc(cx, cy, shell.radius, 0, Math.PI * 2);
        ctx.strokeStyle =
          idx === 0
            ? "rgba(46, 229, 157, 0.35)"
            : idx === 1
              ? "rgba(67, 198, 217, 0.26)"
              : "rgba(76, 155, 232, 0.22)";
        ctx.lineWidth = 1.4;
        ctx.setLineDash(idx === 2 ? [4, 5] : []);
        ctx.stroke();
      });
      ctx.setLineDash([]);

      // Nucleus
      nucleons.forEach((n) => {
        const grad = ctx.createRadialGradient(
          cx + n.dx - 2,
          cy + n.dy - 2,
          1,
          cx + n.dx,
          cy + n.dy,
          n.r
        );
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(0.45, n.c);
        grad.addColorStop(1, "#06251f");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx + n.dx, cy + n.dy, n.r, 0, Math.PI * 2);
        ctx.fill();
      });

      // Electrons with pointer scatter + spring return
      electrons.forEach((el) => {
        if (!reducedMotion) {
          el.angle += el.speed;
        }

        const baseX = cx + Math.cos(el.angle) * el.shellRadius;
        const baseY = cy + Math.sin(el.angle) * el.shellRadius;
        const curX = baseX + el.offsetX;
        const curY = baseY + el.offsetY;

        if (pointer.active) {
          const dx = curX - pointer.x;
          const dy = curY - pointer.y;
          const dist = Math.hypot(dx, dy);
          const repelRadius = 115;

          if (dist < repelRadius && dist > 0.5) {
            const force = Math.pow((repelRadius - dist) / repelRadius, 1.4) * 5.8;
            // Push outwards away from pointer and away from nucleus
            const nx = dx / dist;
            const ny = dy / dist;
            const outX = (curX - cx) / Math.max(1, Math.hypot(curX - cx, curY - cy));
            const outY = (curY - cy) / Math.max(1, Math.hypot(curX - cx, curY - cy));
            el.vx += (nx * 0.7 + outX * 0.5) * force;
            el.vy += (ny * 0.7 + outY * 0.5) * force;
          }
        }

        // Spring back to orbital shell
        el.vx += -el.offsetX * 0.055;
        el.vy += -el.offsetY * 0.055;
        el.vx *= 0.84;
        el.vy *= 0.84;
        el.offsetX += el.vx;
        el.offsetY += el.vy;

        const drawX = baseX + el.offsetX;
        const drawY = baseY + el.offsetY;

        // Electron glow
        ctx.beginPath();
        ctx.arc(drawX, drawY, 9.5, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(46, 229, 157, 0.16)";
        ctx.fill();

        // Electron core
        ctx.beginPath();
        ctx.arc(drawX, drawY, 5.2, 0, Math.PI * 2);
        ctx.fillStyle = el.color;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(drawX - 1.5, drawY - 1.5, 1.8, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
      });

      animId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animId);
      observer.disconnect();
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  return (
    <div className="relative flex flex-col items-center justify-center">
      <canvas
        ref={canvasRef}
        className="h-[340px] w-[340px] cursor-crosshair sm:h-[400px] sm:w-[400px]"
        aria-label="Interactive Bohr atom model — hover to scatter electrons"
      />
      <span className="mt-1 rounded-full border border-emerald-400/20 bg-[#0A1B19]/80 px-3.5 py-1 text-[13px] text-[#9CB8B0]">
        Hover near electrons to scatter orbitals
      </span>
    </div>
  );
}
