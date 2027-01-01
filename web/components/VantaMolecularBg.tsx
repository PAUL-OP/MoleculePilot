"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

export default function VantaMolecularBg() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let effect: { destroy?: () => void } | null = null;
    let cancelled = false;

    const init = async () => {
      try {
        const mod = await import("vanta/dist/vanta.net.min");
        const NET = mod.default;
        if (cancelled || !containerRef.current || typeof NET !== "function") return;

        effect = NET({
          el: containerRef.current,
          THREE,
          mouseControls: true,
          touchControls: true,
          gyroControls: false,
          minHeight: 200,
          minWidth: 200,
          scale: 1.0,
          scaleMobile: 1.0,
          color: 0x2ee59d,
          backgroundColor: 0x051110,
          points: 9.0,
          maxDistance: 21.0,
          spacing: 18.0,
          showDots: true,
        });
      } catch {
        // Gracefully fall back to CSS radial/hex background if WebGL Vanta fails
      }
    };

    init();

    return () => {
      cancelled = true;
      effect?.destroy?.();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 opacity-40"
    />
  );
}
