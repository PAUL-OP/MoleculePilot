"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Atom, Orbit, RotateCcw, Sparkles, X, ZoomIn, ZoomOut } from "lucide-react";
import { smilesTo3DGraph, type Atom3D } from "@/lib/molecules";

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
  const [selectedAtom, setSelectedAtom] = useState<Atom3D | null>(null);
  const resetCamRef = useRef<(() => void) | null>(null);
  const zoomCamRef = useRef<((delta: number) => void) | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setAutoRotate(false);
      autoRotateRef.current = false;
    }
  }, []);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x080c10);

    const fov = 42;
    const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 200);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Sophisticated 3-point studio lighting: neutral warm key + cool cyan rim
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

    const atomMeshes: THREE.Mesh[] = [];
    atoms.forEach((atom) => {
      const color = ELEMENT_COLORS[atom.element] ?? 0x94a3b8;
      const r = ELEMENT_RADII[atom.element] ?? 0.46;
      const geo = new THREE.SphereGeometry(r, 36, 36);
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
        const geo = new THREE.CylinderGeometry(radius, radius, len, 18);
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
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      molGroup.rotation.y += (e.clientX - prevX) * 0.01;
      molGroup.rotation.x += (e.clientY - prevY) * 0.01;
      prevX = e.clientX;
      prevY = e.clientY;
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
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      camera.position.z = Math.min(maxDist, Math.max(minDist, camera.position.z + e.deltaY * 0.008));
    };

    resetCamRef.current = () => {
      molGroup.rotation.set(0, 0, 0);
      camera.position.set(0, fitRadius * 0.18, idealDist);
      setSelectedAtom(null);
    };
    zoomCamRef.current = (delta: number) => {
      camera.position.z = Math.min(maxDist, Math.max(minDist, camera.position.z + delta));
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
    };
    window.addEventListener("resize", onResize);

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (autoRotateRef.current && !isDragging) {
        molGroup.rotation.y += 0.005;
      }
      renderer.render(scene, camera);
    };
    animate();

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
            <div className="inline-flex overflow-hidden rounded-lg border border-slate-400/15 bg-[#17202B]">
              <button
                type="button"
                onClick={() => zoomCamRef.current?.(-1.2)}
                className="inline-flex min-h-[44px] items-center justify-center px-3.5 text-[#F1F5F9] transition hover:bg-[#1e2937]"
                aria-label="Zoom in"
                title="Zoom In"
              >
                <ZoomIn className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => zoomCamRef.current?.(1.2)}
                className="inline-flex min-h-[44px] items-center justify-center border-l border-slate-400/15 px-3.5 text-[#F1F5F9] transition hover:bg-[#1e2937]"
                aria-label="Zoom out"
                title="Zoom Out"
              >
                <ZoomOut className="h-5 w-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              aria-pressed={autoRotate}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-[15px] font-medium transition ${
                autoRotate
                  ? "bg-[#A78BFA]/15 text-[#A78BFA] ring-1 ring-[#A78BFA]/40"
                  : "lab-btn-secondary"
              }`}
              title="Toggle Spin"
            >
              <Orbit className="h-5 w-5" />
              {autoRotate ? "Spin: On" : "Spin: Off"}
            </button>
            <button
              type="button"
              onClick={() => resetCamRef.current?.()}
              className="lab-btn-secondary inline-flex min-h-[44px] items-center gap-2 px-4 py-2 text-[15px]"
              title="Reset View"
            >
              <RotateCcw className="h-5 w-5" />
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

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 text-[14px] text-[#94A3B8]">
        <div className="flex flex-wrap items-center gap-3.5">
          <span>Drag to rotate · Scroll to zoom · Click atom sphere</span>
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
    </div>
  );
}
