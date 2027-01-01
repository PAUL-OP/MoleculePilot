"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Atom, Info, Orbit, RotateCcw, Sparkles, X, ZoomIn, ZoomOut } from "lucide-react";
import { smilesTo3DGraph, type Atom3D } from "@/lib/molecules";

type ViewMode = "ball_stick" | "density" | "orbital";

const ELEMENT_COLORS: Record<string, number> = {
  C: 0x475569,
  N: 0x3b82f6,
  O: 0xef4444,
  S: 0xeab308,
  F: 0x2dd4bf,
  Cl: 0x22c55e,
  Br: 0xb45309,
  P: 0xf97316,
};

const ELEMENT_RADII: Record<string, number> = {
  C: 0.48,
  N: 0.46,
  O: 0.44,
  S: 0.56,
  F: 0.40,
  Cl: 0.54,
  Br: 0.58,
  P: 0.54,
};

const DENSITY_COLORS: Record<string, number> = {
  C: 0x60a5fa,
  N: 0x22d3ee,
  O: 0xa78bfa,
  S: 0x22d3ee,
  F: 0x2dd4bf,
  Cl: 0x60a5fa,
  Br: 0xa78bfa,
  P: 0x22d3ee,
};

const CPK_LEGEND = [
  { el: "C", color: "bg-slate-500" },
  { el: "N", color: "bg-blue-500" },
  { el: "O", color: "bg-red-500" },
  { el: "S", color: "bg-yellow-500" },
  { el: "Cl", color: "bg-green-500" },
  { el: "F", color: "bg-teal-400" },
];

interface VoxelMolecule3DProps {
  smiles: string;
  height?: number;
  title?: string;
  interactiveControls?: boolean;
}

export default function VoxelMolecule3D({
  smiles,
  height = 420,
  title,
  interactiveControls = true,
}: VoxelMolecule3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const autoRotateRef = useRef(true);
  const [viewMode, setViewMode] = useState<ViewMode>("ball_stick");
  const viewModeRef = useRef<ViewMode>("ball_stick");
  const [selectedAtom, setSelectedAtom] = useState<Atom3D | null>(null);
  const selectedAtomRef = useRef<Atom3D | null>(null);

  const resetCamRef = useRef<(() => void) | null>(null);
  const zoomCamRef = useRef<((delta: number) => void) | null>(null);
  const wakeRenderRef = useRef<(() => void) | null>(null);
  const updateOrbitalTargetRef = useRef<((atom: Atom3D | null) => void) | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setAutoRotate(false);
      autoRotateRef.current = false;
    }
  }, []);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
    wakeRenderRef.current?.();
  }, [autoRotate]);

  useEffect(() => {
    viewModeRef.current = viewMode;
    wakeRenderRef.current?.();
  }, [viewMode]);

  useEffect(() => {
    selectedAtomRef.current = selectedAtom;
    updateOrbitalTargetRef.current?.(selectedAtom);
    wakeRenderRef.current?.();
  }, [selectedAtom]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x080c10);

    const fov = 42;
    const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 200);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const ambient = new THREE.AmbientLight(0xf1f5f9, 0.95);
    scene.add(ambient);
    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.8);
    keyLight.position.set(8, 12, 10);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x22d3ee, 0.75);
    rimLight.position.set(-9, -6, -7);
    scene.add(rimLight);

    const molGroup = new THREE.Group();
    const { atoms, bonds } = smilesTo3DGraph(smiles);

    // 1. Atoms
    const atomMeshes: THREE.Mesh[] = [];
    atoms.forEach((atom) => {
      const color = ELEMENT_COLORS[atom.element] ?? 0x94a3b8;
      const r = ELEMENT_RADII[atom.element] ?? 0.46;
      const geo = new THREE.SphereGeometry(r, 24, 24);
      const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.16,
        metalness: 0.25,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(atom.x, atom.y, atom.z);
      mesh.userData = { atom };
      molGroup.add(mesh);
      atomMeshes.push(mesh);
    });

    // 2. Bonds
    bonds.forEach((b) => {
      const a1 = atoms[b.from];
      const a2 = atoms[b.to];
      if (!a1 || !a2) return;
      const p1 = new THREE.Vector3(a1.x, a1.y, a1.z);
      const p2 = new THREE.Vector3(a2.x, a2.y, a2.z);
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const len = dir.length();
      if (len < 1e-4) return;
      const unitDir = dir.clone().normalize();
      const perp = new THREE.Vector3(0, 0, 1).cross(unitDir);
      if (perp.lengthSq() < 1e-4) perp.set(1, 0, 0).cross(unitDir);
      perp.normalize();

      const offsets = b.order === 2 ? [-0.12, 0.12] : b.order === 3 ? [-0.15, 0, 0.15] : [0];
      const radius = b.order > 1 ? 0.075 : 0.11;

      offsets.forEach((off) => {
        const geo = new THREE.CylinderGeometry(radius, radius, len, 14);
        const mat = new THREE.MeshStandardMaterial({
          color: 0xf8fafc,
          roughness: 0.22,
          metalness: 0.08,
        });
        const cyl = new THREE.Mesh(geo, mat);
        cyl.position.copy(p1).add(p2).multiplyScalar(0.5).addScaledVector(perp, off);
        cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), unitDir);
        molGroup.add(cyl);
      });
    });

    // 3. Illustrative Electron Probability-Density Clouds (dual translucent shells)
    const densityGroup = new THREE.Group();
    const densityMats: { mat: THREE.MeshPhysicalMaterial; baseOpacity: number }[] = [];
    atoms.forEach((atom) => {
      const r = ELEMENT_RADII[atom.element] ?? 0.46;
      const color = DENSITY_COLORS[atom.element] ?? 0x60a5fa;

      const innerGeo = new THREE.SphereGeometry(r * 1.9, 20, 20);
      const innerMat = new THREE.MeshPhysicalMaterial({
        color,
        transparent: true,
        opacity: 0,
        roughness: 0.25,
        depthWrite: false,
      });
      const innerMesh = new THREE.Mesh(innerGeo, innerMat);
      innerMesh.position.set(atom.x, atom.y, atom.z);
      densityGroup.add(innerMesh);
      densityMats.push({ mat: innerMat, baseOpacity: 0.18 });

      const outerGeo = new THREE.SphereGeometry(r * 2.55, 20, 20);
      const outerMat = new THREE.MeshPhysicalMaterial({
        color: 0xa78bfa,
        transparent: true,
        opacity: 0,
        roughness: 0.3,
        depthWrite: false,
      });
      const outerMesh = new THREE.Mesh(outerGeo, outerMat);
      outerMesh.position.set(atom.x, atom.y, atom.z);
      densityGroup.add(outerMesh);
      densityMats.push({ mat: outerMat, baseOpacity: 0.08 });
    });
    molGroup.add(densityGroup);

    // 4. Illustrative s & p Orbital Group (centered on selected atom or default heteroatom)
    const defaultOrbitalAtom =
      atoms.find((a) => a.element !== "C" && a.element !== "H") ?? atoms[0] ?? null;

    const orbitalGroup = new THREE.Group();
    const sMat = new THREE.MeshPhysicalMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0,
      roughness: 0.2,
      depthWrite: false,
    });
    const sOrbital = new THREE.Mesh(new THREE.SphereGeometry(1.05, 24, 24), sMat);
    orbitalGroup.add(sOrbital);

    // p-orbital two-lobe dumbbell (+ phase cyan, - phase violet)
    const pMatPos = new THREE.MeshPhysicalMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0,
      roughness: 0.2,
      depthWrite: false,
    });
    const pMatNeg = new THREE.MeshPhysicalMaterial({
      color: 0xa78bfa,
      transparent: true,
      opacity: 0,
      roughness: 0.2,
      depthWrite: false,
    });
    const lobeGeo = new THREE.SphereGeometry(0.62, 22, 22);
    lobeGeo.scale(0.85, 1.45, 0.85);

    const pLobePos = new THREE.Mesh(lobeGeo, pMatPos);
    pLobePos.position.set(0, 0.92, 0);
    const pLobeNeg = new THREE.Mesh(lobeGeo, pMatNeg);
    pLobeNeg.position.set(0, -0.92, 0);
    orbitalGroup.add(pLobePos, pLobeNeg);

    const applyOrbitalTarget = (target: Atom3D | null) => {
      const atom = target ?? defaultOrbitalAtom;
      if (!atom) return;
      orbitalGroup.position.set(atom.x, atom.y, atom.z);
      const hasP = atom.element !== "H";
      pLobePos.visible = hasP;
      pLobeNeg.visible = hasP;
    };
    applyOrbitalTarget(selectedAtomRef.current);
    updateOrbitalTargetRef.current = applyOrbitalTarget;
    molGroup.add(orbitalGroup);

    scene.add(molGroup);

    const box = new THREE.Box3().setFromObject(molGroup);
    const sphere = new THREE.Sphere();
    box.getBoundingSphere(sphere);
    const fitRadius = Math.max(2.2, sphere.radius);
    const idealDist = (fitRadius / Math.tan((fov * Math.PI) / 360)) * 0.92;
    const minDist = Math.max(2.5, fitRadius * 1.15);
    const maxDist = Math.max(18, fitRadius * 5.0);

    camera.position.set(0, fitRadius * 0.18, idealDist);
    camera.lookAt(0, 0, 0);

    const grid = new THREE.GridHelper(Math.ceil(fitRadius * 4.2), 20, 0x334155, 0x1e293b);
    const gridMat = grid.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.28;
    grid.position.y = -fitRadius - 1.1;
    scene.add(grid);

    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let densityProgress = viewModeRef.current === "density" ? 1 : 0;
    let orbitalProgress = viewModeRef.current === "orbital" ? 1 : 0;

    let animId = 0;
    let loopScheduled = false;

    const tick = () => {
      loopScheduled = false;
      const targetDensity = viewModeRef.current === "density" ? 1 : 0;
      const targetOrbital = viewModeRef.current === "orbital" ? 1 : 0;

      densityProgress += (targetDensity - densityProgress) * 0.14;
      orbitalProgress += (targetOrbital - orbitalProgress) * 0.14;

      if (Math.abs(targetDensity - densityProgress) < 0.005) densityProgress = targetDensity;
      if (Math.abs(targetOrbital - orbitalProgress) < 0.005) orbitalProgress = targetOrbital;

      densityGroup.visible = densityProgress > 0.005;
      densityMats.forEach(({ mat, baseOpacity }) => {
        mat.opacity = baseOpacity * densityProgress;
      });

      orbitalGroup.visible = orbitalProgress > 0.005;
      sMat.opacity = 0.16 * orbitalProgress;
      pMatPos.opacity = 0.34 * orbitalProgress;
      pMatNeg.opacity = 0.34 * orbitalProgress;
      const orbScale = 0.72 + 0.28 * orbitalProgress;
      orbitalGroup.scale.set(orbScale, orbScale, orbScale);

      if (autoRotateRef.current && !isDragging) {
        molGroup.rotation.y += 0.0045;
      }

      renderer.render(scene, camera);

      const transitioning =
        Math.abs(targetDensity - densityProgress) > 0.005 ||
        Math.abs(targetOrbital - orbitalProgress) > 0.005;

      if (autoRotateRef.current || isDragging || transitioning) {
        scheduleRender();
      }
    };

    const scheduleRender = () => {
      if (!loopScheduled) {
        loopScheduled = true;
        animId = requestAnimationFrame(tick);
      }
    };

    wakeRenderRef.current = scheduleRender;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
      scheduleRender();
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      molGroup.rotation.y += (e.clientX - prevX) * 0.01;
      molGroup.rotation.x += (e.clientY - prevY) * 0.01;
      prevX = e.clientX;
      prevY = e.clientY;
      scheduleRender();
    };
    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.abs(e.clientX - prevX) + Math.abs(e.clientY - prevY);
      isDragging = false;
      if (moved < 4) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(atomMeshes, false);
        if (hits.length > 0) {
          setSelectedAtom(hits[0].object.userData.atom as Atom3D);
        }
      }
      scheduleRender();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      camera.position.z = Math.min(maxDist, Math.max(minDist, camera.position.z + e.deltaY * 0.008));
      scheduleRender();
    };

    resetCamRef.current = () => {
      molGroup.rotation.set(0, 0, 0);
      camera.position.set(0, fitRadius * 0.18, idealDist);
      setSelectedAtom(null);
      scheduleRender();
    };
    zoomCamRef.current = (delta: number) => {
      camera.position.z = Math.min(maxDist, Math.max(minDist, camera.position.z + delta));
      scheduleRender();
    };

    const dom = renderer.domElement;
    dom.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("wheel", onWheel, { passive: false });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      renderer.setSize(w, height);
      scheduleRender();
    };
    window.addEventListener("resize", onResize);

    // Initial render
    scheduleRender();

    return () => {
      cancelAnimationFrame(animId);
      dom.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
    };
  }, [smiles, height]);

  return (
    <div className="lab-surface p-5">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-400/15 bg-[#17202B] text-[#22D3EE]">
            <Atom className="h-5 w-5" />
          </div>
          <span className="font-display text-lg font-semibold tracking-tight text-[#F1F5F9]">
            {title ?? "3D Molecular Viewer"}
          </span>
        </div>

        {interactiveControls && (
          <div className="flex flex-wrap items-center gap-2">
            {/* Viewer Mode Switcher */}
            <div
              role="group"
              aria-label="Molecular visualization mode"
              className="inline-flex overflow-hidden rounded-lg border border-slate-400/15 bg-[#17202B]"
            >
              {(
                [
                  { id: "ball_stick", label: "Ball & Stick" },
                  { id: "density", label: "Electron Density" },
                  { id: "orbital", label: "Orbital View" },
                ] as const
              ).map((m, idx) => {
                const active = viewMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setViewMode(m.id)}
                    className={`min-h-[42px] px-3.5 text-[13px] font-medium transition ${
                      idx > 0 ? "border-l border-slate-400/15" : ""
                    } ${
                      active
                        ? "bg-[#22D3EE]/15 text-[#22D3EE]"
                        : "text-[#94A3B8] hover:bg-[#1e2937] hover:text-[#F1F5F9]"
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <div className="inline-flex overflow-hidden rounded-lg border border-slate-400/15 bg-[#17202B]">
              <button
                type="button"
                onClick={() => zoomCamRef.current?.(-1.2)}
                className="inline-flex min-h-[42px] items-center justify-center px-3 text-[#F1F5F9] transition hover:bg-[#1e2937]"
                aria-label="Zoom in"
                title="Zoom In"
              >
                <ZoomIn className="h-[18px] w-[18px]" />
              </button>
              <button
                type="button"
                onClick={() => zoomCamRef.current?.(1.2)}
                className="inline-flex min-h-[42px] items-center justify-center border-l border-slate-400/15 px-3 text-[#F1F5F9] transition hover:bg-[#1e2937]"
                aria-label="Zoom out"
                title="Zoom Out"
              >
                <ZoomOut className="h-[18px] w-[18px]" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              aria-pressed={autoRotate}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-[13px] font-medium transition ${
                autoRotate
                  ? "bg-[#A78BFA]/15 text-[#A78BFA] ring-1 ring-[#A78BFA]/40"
                  : "lab-btn-secondary !min-h-[42px]"
              }`}
              title="Toggle Spin"
            >
              <Orbit className="h-[18px] w-[18px]" />
              {autoRotate ? "Spin: On" : "Spin: Off"}
            </button>

            <button
              type="button"
              onClick={() => resetCamRef.current?.()}
              className="lab-btn-secondary inline-flex !min-h-[42px] items-center gap-1.5 px-3.5 py-2 text-[13px]"
              title="Reset View"
            >
              <RotateCcw className="h-[18px] w-[18px]" />
              Reset
            </button>
          </div>
        )}
      </div>

      <div
        ref={mountRef}
        style={{ height }}
        className="w-full cursor-grab overflow-hidden rounded-lg border border-slate-400/15 bg-[#080C10] active:cursor-grabbing"
      />

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 text-[13px] text-[#94A3B8]">
        <div className="flex flex-wrap items-center gap-3.5">
          <span>Drag to rotate · Scroll to zoom · Click atom to focus orbitals</span>
          <div className="flex flex-wrap items-center gap-2.5 border-l border-slate-400/15 pl-3.5">
            {CPK_LEGEND.map((item) => (
              <span key={item.el} className="inline-flex items-center gap-1.5 font-mono text-[13px] font-medium text-[#F1F5F9]">
                <span className={`h-2.5 w-2.5 rounded-full ${item.color}`} />
                {item.el}
              </span>
            ))}
          </div>
        </div>
        {selectedAtom ? (
          <button
            type="button"
            onClick={() => setSelectedAtom(null)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-400/20 bg-[#17202B] px-3 py-1 font-mono text-[13px] text-[#22D3EE] transition hover:text-white"
            title="Clear selected atom"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#A78BFA]" />
            {selectedAtom.element} #{selectedAtom.id} ({selectedAtom.x.toFixed(2)},{" "}
            {selectedAtom.y.toFixed(2)}, {selectedAtom.z.toFixed(2)})
            <X className="ml-1 h-3.5 w-3.5 text-[#94A3B8]" />
          </button>
        ) : (
          <code className="max-w-[360px] truncate font-mono text-[13px] text-[#22D3EE]">{smiles}</code>
        )}
      </div>

      {viewMode !== "ball_stick" && (
        <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-slate-400/15 bg-[#17202B] px-3 py-2 text-[12px] text-[#94A3B8]">
          <Info className="h-4 w-4 shrink-0 text-[#60A5FA]" />
          <span>
            {viewMode === "density"
              ? "Illustrative electron probability-density surface (heuristic atomic radii, not DFT-computed)."
              : `Illustrative valence s (blue) & p (cyan/violet) orbital lobes on ${
                  selectedAtom ? `${selectedAtom.element} #${selectedAtom.id}` : "primary heteroatom"
                } (not quantum-chemically computed).`}
          </span>
        </div>
      )}
    </div>
  );
}
