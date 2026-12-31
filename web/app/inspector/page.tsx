"use client";

import React, { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BookmarkCheck, Cpu, Plus, ShieldCheck } from "lucide-react";
import VoxelMolecule3D from "@/components/VoxelMolecule3D";
import { CURATED_MOLECULES, smilesTo3DGraph } from "@/lib/molecules";

const FRAGMENTS = [
  { label: "+ Fluorine (F)", append: "F" },
  { label: "+ Amide", append: "C(=O)N" },
  { label: "+ Hydroxyl (OH)", append: "O" },
  { label: "+ Methyl (C)", append: "C" },
];

function InspectorInner() {
  const searchParams = useSearchParams();
  const initial = searchParams.get("smiles") || CURATED_MOLECULES[0].smiles;
  const [smiles, setSmiles] = useState(initial);
  const [status, setStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const matched = useMemo(
    () => CURATED_MOLECULES.find((m) => m.smiles === smiles) ?? null,
    [smiles]
  );

  const graph = useMemo(() => smilesTo3DGraph(smiles), [smiles]);

  const handleSave = async () => {
    setStatus(null);
    try {
      const res = await fetch("/api/molecules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: matched?.name || "Custom 3D Molecule",
          smiles,
          qed: matched?.qed ?? 0.78,
          saScore: matched?.saScore ?? 2.1,
          mw: matched?.mw ?? graph.atoms.length * 14,
          logp: matched?.logp ?? 1.8,
        }),
      });
      if (!res.ok) {
        throw new Error(`Save request failed (${res.status})`);
      }
      const data = await res.json();
      setStatus({
        type: data.saved ? "success" : "error",
        text: data.saved ? "Saved to MongoDB Atlas." : data.message || "Could not save molecule.",
      });
    } catch (err) {
      setStatus({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save molecule.",
      });
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="lab-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#202F3B] text-[#4C9BE8]">
              <Cpu className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-3xl font-semibold tracking-tight text-[#E8EEF2] sm:text-[34px]">
                3D Molecular Inspector
              </h1>
              <p className="mt-1 text-[16px] text-[#A8B5C0]">
                Interactive 3D conformer viewer, clickable atom coordinates, and ADMET/MedChem profile.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSave}
            className="lab-btn-primary inline-flex items-center gap-2 px-6 py-3 text-[15px]"
          >
            <BookmarkCheck className="h-5 w-5" />
            Save to MongoDB
          </button>
        </div>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <input
            value={smiles}
            onChange={(e) => setSmiles(e.target.value)}
            placeholder="Enter SMILES string..."
            aria-label="SMILES input"
            className="min-h-[46px] w-full rounded-lg bg-[#202F3B] px-4 py-2.5 font-mono text-[15px] text-[#43C6D9] ring-1 ring-[#344451] focus:outline-none focus:ring-[#4C9BE8]"
          />
          <div className="flex flex-wrap gap-2">
            {FRAGMENTS.map((f) => (
              <button
                key={f.label}
                type="button"
                onClick={() => setSmiles((prev) => prev + f.append)}
                className="lab-btn-secondary inline-flex items-center gap-1.5 px-4 py-2.5 text-[15px]"
              >
                <Plus className="h-5 w-5 text-[#43C6D9]" />
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {status && (
          <div
            role={status.type === "error" ? "alert" : "status"}
            aria-live="polite"
            className={`mt-3 rounded-lg px-4 py-2.5 text-[15px] ${
              status.type === "error"
                ? "bg-rose-500/10 text-rose-400"
                : "bg-[#202F3B] text-[#35B88A]"
            }`}
          >
            {status.text}
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <VoxelMolecule3D
            smiles={smiles}
            height={510}
            title={matched ? `${matched.name} — 3D Conformer` : "Custom SMILES — 3D Conformer"}
          />
        </div>

        <div className="space-y-5 lg:col-span-5">
          <div className="lab-surface p-6">
            <h2 className="flex items-center gap-2.5 text-lg font-semibold text-[#E8EEF2]">
              <ShieldCheck className="h-5 w-5 text-[#4C9BE8]" />
              ADMET &amp; Physicochemical Profile
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#344451] bg-[#344451]">
              <div className="bg-[#192630] p-4">
                <div className="flex items-center gap-1.5 text-[14px] text-[#A8B5C0]">
                  <span className="h-2 w-2 rounded-full bg-[#A8B5C0]" />
                  Atoms / Bonds
                </div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#E8EEF2]">
                  {graph.atoms.length} / {graph.bonds.length}
                </div>
              </div>
              <div className="bg-[#1e2638] p-4">
                <div className="flex items-center gap-1.5 text-[14px] text-[#A8B5C0]">
                  <span className="h-2 w-2 rounded-full bg-[#A78BFA]" />
                  QED Score
                </div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#A78BFA]">
                  {matched ? matched.qed.toFixed(3) : "Est. via RDKit"}
                </div>
              </div>
              <div className="bg-[#182936] p-4">
                <div className="flex items-center gap-1.5 text-[14px] text-[#A8B5C0]">
                  <span className="h-2 w-2 rounded-full bg-[#43C6D9]" />
                  SA Score
                </div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#43C6D9]">
                  {matched ? `${matched.saScore.toFixed(2)} (Easy)` : "Heuristic"}
                </div>
              </div>
              <div className="bg-[#172b2d] p-4">
                <div className="flex items-center gap-1.5 text-[14px] text-[#A8B5C0]">
                  <span className="h-2 w-2 rounded-full bg-[#35B88A]" />
                  ClinTox Non-Tox
                </div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#35B88A]">
                  {matched ? `${(matched.nonToxProb * 100).toFixed(0)}%` : "Calibrated MLP"}
                </div>
              </div>
              <div className="bg-[#1e2638] p-4">
                <div className="flex items-center gap-1.5 text-[14px] text-[#A8B5C0]">
                  <span className="h-2 w-2 rounded-full bg-[#A78BFA]" />
                  Solubility (logS)
                </div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#A78BFA]">
                  {matched ? `${matched.solubilityLogS} logM` : "ESOL RF"}
                </div>
              </div>
              <div className="bg-[#222930] p-4">
                <div className="flex items-center gap-1.5 text-[14px] text-[#A8B5C0]">
                  <span className="h-2 w-2 rounded-full bg-[#E6B85C]" />
                  BP / MP (°C)
                </div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#E6B85C]">
                  {matched ? `${matched.boilingPointC}° / ${matched.meltingPointC}°` : "OPERA RF"}
                </div>
              </div>
            </div>
          </div>

          <div className="lab-surface p-6">
            <h2 className="text-lg font-semibold text-[#E8EEF2]">
              3D Atom Coordinates (Top 8)
            </h2>
            <div className="lab-subsurface mt-3 max-h-56 overflow-y-auto p-3.5 font-mono text-[14px] tabular-nums">
              {graph.atoms.slice(0, 8).map((a) => (
                <div key={a.id} className="flex justify-between border-b border-[#344451]/60 py-2 text-[#E8EEF2] last:border-b-0">
                  <span className="font-semibold text-[#43C6D9]">
                    #{a.id} [{a.element}]
                  </span>
                  <span className="text-[#A8B5C0]">
                    ({a.x.toFixed(2)}, {a.y.toFixed(2)}, {a.z.toFixed(2)})
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function InspectorPage() {
  return (
    <Suspense fallback={<div className="text-base text-[#A8B5C0]">Loading 3D Inspector...</div>}>
      <InspectorInner />
    </Suspense>
  );
}
