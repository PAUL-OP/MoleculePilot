"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Atom, Gauge, Info, Orbit, RotateCcw, Sparkles, X, ZoomIn, ZoomOut } from "lucide-react";
import { compute3DGraphInWorker } from "@/lib/moleculeWorker";
import type { Atom3D, Bond3D } from "@/lib/molecules";

type ViewMode = "ball_stick" | "density" | "orbital";
type QualityTier = "performance" | "balanced" | "high";

const QUALITY_CONFIG: Record<
  QualityTier,
  { label: string; maxDpr: number; atomSegs: [number, number]; orbSegs: [number, number]; bondSegs: number; pulse: boolean }
> = {
  performance: { label: "Performance", maxDpr: 1.0, atomSegs: [12, 10], orbSegs: [12, 10], bondSegs: 8, pulse: false },
  balanced: { label: "Balanced", maxDpr: 1.35, atomSegs: [18, 14], orbSegs: [16, 12], bondSegs: 10, pulse: false },
  high: { label: "High Quality", maxDpr: 1.75, atomSegs: [26, 20], orbSegs: [24, 18], bondSegs: 14, pulse: true },
};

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

const FRESNEL_VERT = `
  #include <common>
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  #ifdef USE_INSTANCING
    varying vec3 vInstColor;
  #endif
  void main() {
    #ifdef USE_INSTANCING
      vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      vNormalView = normalize(normalMatrix * mat3(instanceMatrix) * normal);
      vInstColor = instanceColor;
    #else
      vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
      vNormalView = normalize(normalMatrix * normal);
    #endif
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRESNEL_FRAG = `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uPulse;
  uniform float uUseInstColor;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  #ifdef USE_INSTANCING
    varying vec3 vInstColor;
  #endif
  void main() {
    float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float fresnel = pow(1.0 - ndotv, 1.8);
    float alpha = uOpacity * (0.28 + 0.72 * fresnel) * uPulse;
    vec3 col = uColor;
    #ifdef USE_INSTANCING
      if (uUseInstColor > 0.5) {
        col = vInstColor;
      }
    #endif
    gl_FragColor = vec4(col, alpha);
  }
`;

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
  const fpsBadgeRef = useRef<HTMLSpanElement | null>(null);

  const [autoRotate, setAutoRotate] = useState(true);
  const autoRotateRef = useRef(true);
  const [viewMode, setViewMode] = useState<ViewMode>("ball_stick");
  const viewModeRef = useRef<ViewMode>("ball_stick");
  const [quality, setQuality] = useState<QualityTier>("balanced");
  const [selectedAtom, setSelectedAtom] = useState<Atom3D | null>(null);
  const selectedAtomRef = useRef<Atom3D | null>(null);
  const [graphData, setGraphData] = useState<{ atoms: Atom3D[]; bonds: Bond3D[] } | null>(null);

  const resetCamRef = useRef<(() => void) | null>(null);
  const zoomCamRef = useRef<((delta: number) => void) | null>(null);
  const wakeRenderRef = useRef<(() => void) | null>(null);
  const updateOrbitalTargetRef = useRef<((atom: Atom3D | null) => void) | null>(null);

  // Respect device capability and reduced motion on initial mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setAutoRotate(false);
      autoRotateRef.current = false;
    }
    if (typeof navigator !== "undefined" && navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) {
      setQuality("performance");
    }
  }, []);

  // Offload 3D force-field layout computation to Web Worker
  useEffect(() => {
    let cancelled = false;
    compute3DGraphInWorker(smiles).then((res) => {
      if (!cancelled) {
        setGraphData({ atoms: res.atoms, bonds: res.bonds });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [smiles]);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
    if (!autoRotate && fpsBadgeRef.current) {
      fpsBadgeRef.current.textContent = "Idle (0 FPS)";
    }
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
    if (!container || !graphData) return;

    const qCfg = QUALITY_CONFIG[quality];
    const { atoms, bonds } = graphData;
    const width = container.clientWidth || 640;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x080c10);

    const fov = 42;
    const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 200);

    const renderer = new THREE.WebGLRenderer({
      antialias: quality !== "performance",
      powerPreference: "high-performance",
      stencil: false,
    });
    renderer.shadowMap.enabled = false;
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qCfg.maxDpr));
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const ambient = new THREE.AmbientLight(0xf1f5f9, 1.0);
    scene.add(ambient);
    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.75);
    keyLight.position.set(8, 12, 10);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x22d3ee, 0.7);
    rimLight.position.set(-9, -6, -7);
    scene.add(rimLight);

    const molGroup = new THREE.Group();

    // Shared geometries scaled per instance
    const unitAtomGeo = new THREE.SphereGeometry(1, qCfg.atomSegs[0], qCfg.atomSegs[1]);
    const unitOrbitalGeo = new THREE.SphereGeometry(1, qCfg.orbSegs[0], qCfg.orbSegs[1]);
    const unitBondGeo = new THREE.CylinderGeometry(1, 1, 1, qCfg.bondSegs);

    const dummy = new THREE.Object3D();
    const colorTmp = new THREE.Color();

    // 1. InstancedMesh for ALL atoms (1 draw call)
    const atomMat = new THREE.MeshStandardMaterial({
      roughness: 0.18,
      metalness: 0.24,
    });
    const atomInstanced = new THREE.InstancedMesh(unitAtomGeo, atomMat, atoms.length);
    atoms.forEach((atom, i) => {
      const r = ELEMENT_RADII[atom.element] ?? 0.46;
      dummy.position.set(atom.x, atom.y, atom.z);
      dummy.quaternion.identity();
      dummy.scale.setScalar(r);
      dummy.updateMatrix();
      atomInstanced.setMatrixAt(i, dummy.matrix);
      colorTmp.setHex(ELEMENT_COLORS[atom.element] ?? 0x94a3b8);
      atomInstanced.setColorAt(i, colorTmp);
    });
    atomInstanced.instanceMatrix.needsUpdate = true;
    if (atomInstanced.instanceColor) atomInstanced.instanceColor.needsUpdate = true;
    molGroup.add(atomInstanced);

    // 2. InstancedMesh for ALL bonds (1 draw call)
    const bondInstances: { pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 }[] = [];
    const upVec = new THREE.Vector3(0, 1, 0);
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
      const quat = new THREE.Quaternion().setFromUnitVectors(upVec, unitDir);

      offsets.forEach((off) => {
        const pos = p1.clone().add(p2).multiplyScalar(0.5).addScaledVector(perp, off);
        bondInstances.push({ pos, quat, scale: new THREE.Vector3(radius, len, radius) });
      });
    });

    const bondMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.24,
      metalness: 0.08,
    });
    const bondInstanced = new THREE.InstancedMesh(
      unitBondGeo,
      bondMat,
      Math.max(1, bondInstances.length)
    );
    bondInstanced.count = bondInstances.length;
    bondInstances.forEach((bi, i) => {
      dummy.position.copy(bi.pos);
      dummy.quaternion.copy(bi.quat);
      dummy.scale.copy(bi.scale);
      dummy.updateMatrix();
      bondInstanced.setMatrixAt(i, dummy.matrix);
    });
    bondInstanced.instanceMatrix.needsUpdate = true;
    molGroup.add(bondInstanced);

    // 3. InstancedMesh + GPU Fresnel ShaderMaterial for Electron Density (1 draw call)
    const heavyAtoms = atoms.filter((a) => a.element !== "H");
    const densityMat = new THREE.ShaderMaterial({
      vertexShader: FRESNEL_VERT,
      fragmentShader: FRESNEL_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(0x60a5fa) },
        uOpacity: { value: 0 },
        uPulse: { value: 1.0 },
        uUseInstColor: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
    });
    const densityInstanced = new THREE.InstancedMesh(
      unitOrbitalGeo,
      densityMat,
      Math.max(1, heavyAtoms.length)
    );
    densityInstanced.count = heavyAtoms.length;
    heavyAtoms.forEach((atom, i) => {
      const r = (ELEMENT_RADII[atom.element] ?? 0.46) * 2.05;
      dummy.position.set(atom.x, atom.y, atom.z);
      dummy.quaternion.identity();
      dummy.scale.setScalar(r);
      dummy.updateMatrix();
      densityInstanced.setMatrixAt(i, dummy.matrix);
      colorTmp.setHex(DENSITY_COLORS[atom.element] ?? 0x60a5fa);
      densityInstanced.setColorAt(i, colorTmp);
    });
    densityInstanced.instanceMatrix.needsUpdate = true;
    if (densityInstanced.instanceColor) densityInstanced.instanceColor.needsUpdate = true;
    densityInstanced.visible = false;
    molGroup.add(densityInstanced);

    // 4. GPU Fresnel ShaderMaterial for Selected-Atom s & p Orbitals (renders ONLY on selected atom)
    const defaultOrbitalAtom =
      atoms.find((a) => a.element !== "C" && a.element !== "H") ?? atoms[0] ?? null;

    const orbitalGroup = new THREE.Group();
    const makeOrbitalShader = (hex: number) =>
      new THREE.ShaderMaterial({
        vertexShader: FRESNEL_VERT,
        fragmentShader: FRESNEL_FRAG,
        uniforms: {
          uColor: { value: new THREE.Color(hex) },
          uOpacity: { value: 0 },
          uPulse: { value: 1.0 },
          uUseInstColor: { value: 0.0 },
        },
        transparent: true,
        depthWrite: false,
      });

    const sMat = makeOrbitalShader(0x60a5fa);
    const pMatPos = makeOrbitalShader(0x22d3ee);
    const pMatNeg = makeOrbitalShader(0xa78bfa);

    const sOrbital = new THREE.Mesh(unitOrbitalGeo, sMat);
    sOrbital.scale.setScalar(1.02);

    const pLobePos = new THREE.Mesh(unitOrbitalGeo, pMatPos);
    pLobePos.position.set(0, 0.88, 0);
    pLobePos.scale.set(0.55, 0.92, 0.55);

    const pLobeNeg = new THREE.Mesh(unitOrbitalGeo, pMatNeg);
    pLobeNeg.position.set(0, -0.88, 0);
    pLobeNeg.scale.set(0.55, 0.92, 0.55);

    orbitalGroup.add(sOrbital, pLobePos, pLobeNeg);
    orbitalGroup.visible = false;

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

    const grid = new THREE.GridHelper(Math.ceil(fitRadius * 4.2), 18, 0x334155, 0x1e293b);
    const gridMat = grid.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.25;
    grid.position.y = -fitRadius - 1.1;
    scene.add(grid);

    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let densityProgress = viewModeRef.current === "density" ? 1 : 0;
    let orbitalProgress = viewModeRef.current === "orbital" ? 1 : 0;

    let animId = 0;
    let loopScheduled = false;
    let fpsFrames = 0;
    let fpsLastTime = performance.now();
    let lowFpsStreak = 0;

    const tick = (now: number) => {
      loopScheduled = false;
      const targetDensity = viewModeRef.current === "density" ? 1 : 0;
      const targetOrbital = viewModeRef.current === "orbital" ? 1 : 0;

      const densityChanged = Math.abs(targetDensity - densityProgress) > 0.005;
      const orbitalChanged = Math.abs(targetOrbital - orbitalProgress) > 0.005;

      if (densityChanged) {
        densityProgress += (targetDensity - densityProgress) * 0.18;
        if (Math.abs(targetDensity - densityProgress) <= 0.005) densityProgress = targetDensity;
        densityInstanced.visible = densityProgress > 0.005;
        densityMat.uniforms.uOpacity.value = 0.52 * densityProgress;
      }

      if (orbitalChanged) {
        orbitalProgress += (targetOrbital - orbitalProgress) * 0.18;
        if (Math.abs(targetOrbital - orbitalProgress) <= 0.005) orbitalProgress = targetOrbital;
        orbitalGroup.visible = orbitalProgress > 0.005;
        sMat.uniforms.uOpacity.value = 0.34 * orbitalProgress;
        pMatPos.uniforms.uOpacity.value = 0.62 * orbitalProgress;
        pMatNeg.uniforms.uOpacity.value = 0.62 * orbitalProgress;
        const orbScale = 0.78 + 0.22 * orbitalProgress;
        orbitalGroup.scale.setScalar(orbScale);
      }

      if (qCfg.pulse && (densityInstanced.visible || orbitalGroup.visible)) {
        const pulse = 0.92 + 0.08 * Math.sin(now * 0.003);
        densityMat.uniforms.uPulse.value = pulse;
        sMat.uniforms.uPulse.value = pulse;
        pMatPos.uniforms.uPulse.value = pulse;
        pMatNeg.uniforms.uPulse.value = pulse;
      }

      if (autoRotateRef.current && !isDragging) {
        molGroup.rotation.y += 0.0045;
      }

      renderer.render(scene, camera);

      fpsFrames += 1;
      if (now - fpsLastTime >= 600) {
        const measuredFps = Math.round((fpsFrames * 1000) / (now - fpsLastTime));
        if (fpsBadgeRef.current && (autoRotateRef.current || isDragging)) {
          fpsBadgeRef.current.textContent = `${measuredFps} FPS · ${qCfg.label}`;
        }
        // Adaptive quality downgrade if sustained < 28 FPS on High/Balanced
        if ((autoRotateRef.current || isDragging) && measuredFps < 28 && quality !== "performance") {
          lowFpsStreak += 1;
          if (lowFpsStreak >= 3) {
            setQuality(quality === "high" ? "balanced" : "performance");
          }
        } else {
          lowFpsStreak = 0;
        }
        fpsFrames = 0;
        fpsLastTime = now;
      }

      if (autoRotateRef.current || isDragging || densityChanged || orbitalChanged) {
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
        const hits = raycaster.intersectObject(atomInstanced, false);
        if (hits.length > 0 && hits[0].instanceId !== undefined) {
          const hitAtom = atoms[hits[0].instanceId];
          if (hitAtom) setSelectedAtom(hitAtom);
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

    scheduleRender();

    return () => {
      cancelAnimationFrame(animId);
      dom.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", onResize);

      unitAtomGeo.dispose();
      unitOrbitalGeo.dispose();
      unitBondGeo.dispose();
      atomMat.dispose();
      bondMat.dispose();
      densityMat.dispose();
      sMat.dispose();
      pMatPos.dispose();
      pMatNeg.dispose();
      grid.geometry.dispose();
      gridMat.dispose();
      renderer.dispose();
    };
  }, [graphData, height, quality]);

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
          <span
            ref={fpsBadgeRef}
            className="rounded bg-[#17202B] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#10B981]"
          >
            {QUALITY_CONFIG[quality].label}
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
                    className={`min-h-[40px] px-3 text-[13px] font-medium transition ${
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

            {/* Quality Selector */}
            <div className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-400/15 bg-[#17202B] px-2.5">
              <Gauge className="h-4 w-4 text-[#60A5FA]" />
              <select
                value={quality}
                onChange={(e) => setQuality(e.target.value as QualityTier)}
                aria-label="3D rendering quality"
                className="bg-transparent text-[13px] font-medium text-[#F1F5F9] focus:outline-none"
              >
                <option value="performance" className="bg-[#111821]">Performance</option>
                <option value="balanced" className="bg-[#111821]">Balanced</option>
                <option value="high" className="bg-[#111821]">High Quality</option>
              </select>
            </div>

            <div className="inline-flex overflow-hidden rounded-lg border border-slate-400/15 bg-[#17202B]">
              <button
                type="button"
                onClick={() => zoomCamRef.current?.(-1.2)}
                className="inline-flex min-h-[40px] items-center justify-center px-2.5 text-[#F1F5F9] transition hover:bg-[#1e2937]"
                aria-label="Zoom in"
                title="Zoom In"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => zoomCamRef.current?.(1.2)}
                className="inline-flex min-h-[40px] items-center justify-center border-l border-slate-400/15 px-2.5 text-[#F1F5F9] transition hover:bg-[#1e2937]"
                aria-label="Zoom out"
                title="Zoom Out"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              aria-pressed={autoRotate}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition ${
                autoRotate
                  ? "bg-[#A78BFA]/15 text-[#A78BFA] ring-1 ring-[#A78BFA]/40"
                  : "lab-btn-secondary !min-h-[40px]"
              }`}
              title="Toggle Spin"
            >
              <Orbit className="h-4 w-4" />
              {autoRotate ? "Spin: On" : "Spin: Off"}
            </button>

            <button
              type="button"
              onClick={() => resetCamRef.current?.()}
              className="lab-btn-secondary inline-flex !min-h-[40px] items-center gap-1.5 px-3 py-1.5 text-[13px]"
              title="Reset View"
            >
              <RotateCcw className="h-4 w-4" />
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
              ? "Illustrative electron probability-density surface via GPU Fresnel shader (heuristic radii, not DFT-computed)."
              : `Illustrative valence s (blue) & p (cyan/violet) orbital lobes on ${
                  selectedAtom ? `${selectedAtom.element} #${selectedAtom.id}` : "primary heteroatom"
                } (not quantum-chemically computed).`}
          </span>
        </div>
      )}
    </div>
  );
}
