"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, BookmarkCheck, Check, Copy, Cpu, Plus, ShieldCheck } from "lucide-react";
import VoxelMolecule3D from "@/components/VoxelMolecule3D";
import { CURATED_MOLECULES, smilesTo3DGraph, type MoleculeEntry } from "@/lib/molecules";
import { DOMAIN_MODELS, type DomainMode } from "@/lib/onnxEngine";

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
  const [storedMol, setStoredMol] = useState<MoleculeEntry | null>(null);
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("moleculepilot:selected");
      if (raw) {
        const parsed = JSON.parse(raw) as MoleculeEntry;
        if (parsed && parsed.smiles) setStoredMol(parsed);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const matched = useMemo(() => {
    if (storedMol && storedMol.smiles === smiles) return storedMol;
    return CURATED_MOLECULES.find((m) => m.smiles === smiles) ?? null;
  }, [smiles, storedMol]);

  const graph = useMemo(() => smilesTo3DGraph(smiles), [smiles]);

  const activeAlerts = matched ? matched.painsAlerts + matched.brenkAlerts : 0;
  const nonToxPct = matched ? Math.round(matched.nonToxProb * 100) : null;
  const planarityPct =
    matched?.fractionCsp3 !== undefined ? Math.round((1 - matched.fractionCsp3) * 100) : null;
  const domainKey = (matched?.domain as DomainMode) || "drug";
  const domainCfg = DOMAIN_MODELS[domainKey] ?? DOMAIN_MODELS.drug;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(smiles);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const handleSave = async () => {
    setStatus(null);
    try {
      const res = await fetch("/api/molecules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: matched?.name || "Custom 3D Molecule",
          smiles,
          sourceModel: matched?.model || "Inspector",
          qed: matched?.qed ?? 0.78,
          saScore: matched?.saScore ?? 2.1,
          mw: matched?.mw ?? graph.atoms.length * 14,
          logp: matched?.logp ?? 1.8,
          nonToxProb: matched?.nonToxProb ?? 0.7,
          painsAlerts: matched?.painsAlerts ?? 0,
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

  const profileTiles = [
    {
      label: "QED Score",
      val: matched ? matched.qed.toFixed(3) : "Est. via RDKit",
      cls: "text-[#A78BFA]",
    },
    {
      label: "SA Score",
      val: matched ? matched.saScore.toFixed(2) : "Heuristic",
      cls: "text-[#22D3EE]",
    },
    {
      label: "Mol Weight",
      val: matched ? `${matched.mw.toFixed(1)} Da` : `${(graph.atoms.length * 14).toFixed(0)} Da (est.)`,
      cls: "text-[#60A5FA]",
    },
    {
      label: "LogP",
      val: matched ? matched.logp.toFixed(2) : "—",
      cls: "text-[#F59E0B]",
    },
    {
      label: "TPSA",
      val: matched ? `${matched.tpsa.toFixed(1)} Å²` : "—",
      cls: "text-[#60A5FA]",
    },
    {
      label: "HBD / HBA",
      val: matched ? `${matched.hbd} / ${matched.hba}` : "—",
      cls: "text-[#22D3EE]",
    },
    {
      label: "Solubility (logS)",
      val: matched ? `${matched.solubilityLogS.toFixed(2)}` : "ESOL RF",
      cls: "text-[#A78BFA]",
    },
    {
      label: "Boiling / Melting",
      val: matched ? `${matched.boilingPointC}° / ${matched.meltingPointC}°C` : "OPERA RF",
      cls: "text-[#F59E0B]",
    },
    {
      label: "Atoms / Bonds",
      val: `${graph.atoms.length} / ${graph.bonds.length}`,
      cls: "text-[#F1F5F9]",
    },
    {
      label: "Aromatic / sp²",
      val:
        matched?.aromaticRings !== undefined || planarityPct !== null
          ? `${matched?.aromaticRings ?? "—"} rings · ${planarityPct ?? "—"}%`
          : "—",
      cls: "text-[#22D3EE]",
    },
  ];

  return (
    <div className="space-y-6 pb-12">
      <div className="lab-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#17202B] text-[#60A5FA]">
              <Cpu className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-3xl font-bold tracking-tight text-[#F1F5F9] sm:text-[34px]">
                  3D Molecular Inspector
                </h1>
                {matched && (
                  <span className={`rounded-md px-2.5 py-0.5 font-mono text-[12px] font-medium ring-1 ${domainCfg.badgeClass}`}>
                    {domainCfg.shortLabel}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[16px] text-[#94A3B8]">
                Complete descriptors, safety screening, interactive 3D conformer, and atom coordinates.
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
          <div className="relative flex-1">
            <input
              value={smiles}
              onChange={(e) => setSmiles(e.target.value)}
              placeholder="Enter SMILES string..."
              aria-label="SMILES input"
              className="min-h-[46px] w-full rounded-lg bg-[#17202B] py-2.5 pl-4 pr-11 font-mono text-[15px] text-[#22D3EE] ring-1 ring-slate-400/15 focus:outline-none focus:ring-[#60A5FA]"
            />
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy SMILES"
              title="Copy SMILES"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1.5 text-[#94A3B8] transition hover:bg-white/5 hover:text-[#F1F5F9]"
            >
              {copied ? <Check className="h-4 w-4 text-[#10B981]" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {FRAGMENTS.map((f) => (
              <button
                key={f.label}
                type="button"
                onClick={() => setSmiles((prev) => prev + f.append)}
                className="lab-btn-secondary inline-flex items-center gap-1.5 px-4 py-2.5 text-[14px]"
              >
                <Plus className="h-4 w-4 text-[#22D3EE]" />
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
                ? "bg-[#FB7185]/10 text-[#FB7185]"
                : "bg-[#10B981]/10 text-[#10B981]"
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
            height={540}
            title={matched ? `${matched.name} — 3D Conformer` : "Custom SMILES — 3D Conformer"}
          />
        </div>

        <div className="space-y-5 lg:col-span-5">
          {/* Complete Molecule Attributes (relocated from homepage) */}
          <div className="lab-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-[#F1F5F9]">
                <ShieldCheck className="h-5 w-5 text-[#10B981]" />
                Full Descriptor Profile
              </h2>
              {matched && (
                <span className="font-mono text-[11px] text-[#94A3B8]">{matched.model}</span>
              )}
            </div>

            {/* Grouped Safety Status */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#0E151D] px-3.5 py-3 text-[13px]">
              <span className="inline-flex items-center gap-2 font-medium text-[#F1F5F9]">
                {activeAlerts === 0 ? (
                  <ShieldCheck className="h-4 w-4 text-[#10B981]" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-[#FB7185]" />
                )}
                {matched
                  ? activeAlerts === 0
                    ? "0 PAINS / Brenk alerts"
                    : `${matched.painsAlerts} PAINS · ${matched.brenkAlerts} Brenk alerts`
                  : "Custom SMILES — run designer for full screen"}
              </span>
              {nonToxPct !== null && (
                <span
                  className={`font-mono text-[13px] font-semibold tabular-nums ${
                    nonToxPct >= 70 ? "text-[#10B981]" : nonToxPct >= 55 ? "text-[#F59E0B]" : "text-[#FB7185]"
                  }`}
                >
                  ClinTox Non-Tox {nonToxPct}%
                </span>
              )}
            </div>

            {matched?.safetyFlags && matched.safetyFlags.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {matched.safetyFlags.map((flag) => (
                  <span
                    key={flag}
                    className="rounded bg-[#FB7185]/15 px-2 py-0.5 font-mono text-[11px] text-[#FB7185]"
                  >
                    {flag}
                  </span>
                ))}
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-400/15 bg-slate-400/15">
              {profileTiles.map((item) => (
                <div key={item.label} className="bg-[#111821] p-3.5">
                  <div className="text-[12px] text-[#94A3B8]">{item.label}</div>
                  <div className={`mt-1 font-mono text-[15px] font-semibold tabular-nums ${item.cls}`}>
                    {item.val}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lab-surface p-6">
            <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">
              3D Atom Coordinates (Top 8)
            </h2>
            <div className="lab-subsurface mt-3 max-h-52 overflow-y-auto p-3.5 font-mono text-[13px] tabular-nums">
              {graph.atoms.slice(0, 8).map((a) => (
                <div
                  key={a.id}
                  className="flex justify-between border-b border-slate-400/10 py-2 text-[#F1F5F9] last:border-b-0"
                >
                  <span className="font-semibold text-[#22D3EE]">
                    #{a.id} [{a.element}]
                  </span>
                  <span className="text-[#94A3B8]">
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
    <Suspense fallback={<div className="text-base text-[#94A3B8]">Loading 3D Inspector...</div>}>
      <InspectorInner />
    </Suspense>
  );
}
