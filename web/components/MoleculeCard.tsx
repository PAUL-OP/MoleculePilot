"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertTriangle, BookmarkCheck, Check, Copy, Cpu, Eye, ShieldCheck } from "lucide-react";
import SpotlightCard from "@/components/SpotlightCard";
import type { MoleculeEntry } from "@/lib/molecules";

interface MoleculeCardProps {
  molecule: MoleculeEntry & { promptFit?: number };
  isActivePreview?: boolean;
  onPreview3D?: (mol: MoleculeEntry) => void;
  onSave?: (mol: MoleculeEntry) => void;
}

export default function MoleculeCard({
  molecule,
  isActivePreview = false,
  onPreview3D,
  onSave,
}: MoleculeCardProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(molecule.smiles);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const alerts = (molecule.painsAlerts ?? 0) + (molecule.brenkAlerts ?? 0);
  const nonToxPct = Math.round((molecule.nonToxProb ?? 0.65) * 100);
  const toxColor =
    nonToxPct >= 70 ? "text-[#10B981]" : nonToxPct >= 55 ? "text-[#F59E0B]" : "text-[#FB7185]";
  const toxBar =
    nonToxPct >= 70 ? "bg-[#10B981]" : nonToxPct >= 55 ? "bg-[#F59E0B]" : "bg-[#FB7185]";

  const domain = molecule.domain || "drug";
  const planarityPct =
    molecule.fractionCsp3 !== undefined ? Math.round((1 - molecule.fractionCsp3) * 100) : null;

  // Domain-relevant primary pill (no irrelevant QED on dyes/solvents/fragrances)
  const primaryBadge =
    domain === "green_solvent"
      ? { label: `logS ${molecule.solubilityLogS.toFixed(2)}`, cls: "bg-[#22D3EE]/15 text-[#22D3EE] ring-[#22D3EE]/25" }
      : domain === "organic_dye"
        ? { label: `${molecule.aromaticRings ?? 0} Arom. Rings`, cls: "bg-[#A78BFA]/15 text-[#A78BFA] ring-[#A78BFA]/25" }
        : domain === "fragrance"
          ? { label: `TPSA ${molecule.tpsa.toFixed(0)} Å²`, cls: "bg-[#F59E0B]/15 text-[#F59E0B] ring-[#F59E0B]/25" }
          : { label: `QED ${molecule.qed.toFixed(3)}`, cls: "bg-[#A78BFA]/15 text-[#A78BFA] ring-[#A78BFA]/25" };

  // Domain-relevant 4-metric grid
  const metrics =
    domain === "organic_dye"
      ? [
          { label: "Planarity (sp²)", val: planarityPct !== null ? `${planarityPct}%` : "—", cls: "text-[#22D3EE]" },
          { label: "Mol Weight", val: `${molecule.mw.toFixed(1)} Da`, cls: "text-[#60A5FA]" },
          { label: "LogP", val: molecule.logp.toFixed(2), cls: "text-[#F59E0B]" },
          { label: "SA Score", val: molecule.saScore.toFixed(2), cls: "text-[#10B981]" },
        ]
      : domain === "fragrance"
        ? [
            { label: "Mol Weight", val: `${molecule.mw.toFixed(1)} Da`, cls: "text-[#60A5FA]" },
            { label: "Est. BP", val: `${molecule.boilingPointC.toFixed(0)} °C`, cls: "text-[#F59E0B]" },
            { label: "HBD Count", val: `${molecule.hbd}`, cls: "text-[#22D3EE]" },
            { label: "Non-Toxicity", val: `${nonToxPct}%`, cls: toxColor },
          ]
        : domain === "green_solvent"
          ? [
              { label: "LogP", val: molecule.logp.toFixed(2), cls: "text-[#F59E0B]" },
              { label: "Mol Weight", val: `${molecule.mw.toFixed(1)} Da`, cls: "text-[#60A5FA]" },
              { label: "SA Score", val: molecule.saScore.toFixed(2), cls: "text-[#22D3EE]" },
              { label: "Non-Toxicity", val: `${nonToxPct}%`, cls: toxColor },
            ]
          : [
              { label: "SA Score", val: molecule.saScore.toFixed(2), cls: "text-[#22D3EE]" },
              { label: "Mol Weight", val: `${molecule.mw.toFixed(1)} Da`, cls: "text-[#60A5FA]" },
              { label: "LogP", val: molecule.logp.toFixed(2), cls: "text-[#F59E0B]" },
              { label: "Non-Toxicity", val: `${nonToxPct}%`, cls: toxColor },
            ];

  const barLeftPct =
    domain === "organic_dye"
      ? planarityPct ?? 60
      : domain === "fragrance"
        ? Math.max(10, Math.min(100, (1 - molecule.tpsa / 100) * 100))
        : domain === "green_solvent"
          ? Math.max(10, Math.min(100, (1 - Math.max(0, molecule.logp + 1) / 5) * 100))
          : Math.min(100, molecule.qed * 100);
  const barLeftCls =
    domain === "green_solvent"
      ? "bg-[#22D3EE]"
      : domain === "fragrance"
        ? "bg-[#F59E0B]"
        : "bg-[#A78BFA]";

  return (
    <SpotlightCard
      className={`p-5 transition ${
        isActivePreview ? "ring-1 ring-[#22D3EE]/50" : "hover:border-slate-400/35"
      }`}
      spotlightColor={isActivePreview ? "rgba(34, 211, 238, 0.12)" : "rgba(96, 165, 250, 0.08)"}
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="truncate font-display text-[19px] font-semibold tracking-tight text-[#F1F5F9]" title={molecule.name}>
                {molecule.name}
              </h3>
              {isActivePreview && (
                <span className="shrink-0 rounded bg-[#22D3EE]/15 px-2 py-0.5 font-mono text-[11px] font-medium text-[#22D3EE]">
                  3D Active
                </span>
              )}
            </div>
            <p className="mt-1 truncate text-[13px] text-[#94A3B8]">{molecule.model}</p>
          </div>
          <span className={`shrink-0 rounded-md px-2.5 py-1 font-mono text-[13px] font-semibold tabular-nums ring-1 ${primaryBadge.cls}`}>
            {primaryBadge.label}
          </span>
        </div>

        <div className="lab-subsurface flex items-center justify-between gap-2 px-3 py-2">
          <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-[#22D3EE]" title={molecule.smiles}>
            {molecule.smiles}
          </code>
          <button
            type="button"
            onClick={handleCopy}
            className="shrink-0 rounded p-1.5 text-[#94A3B8] transition hover:bg-white/5 hover:text-[#F1F5F9]"
            aria-label="Copy SMILES"
            title="Copy SMILES"
          >
            {copied ? <Check className="h-4 w-4 text-[#10B981]" /> : <Copy className="h-4 w-4" />}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-x-5 gap-y-3">
          {metrics.map((m) => (
            <div key={m.label}>
              <div className="text-[13px] text-[#94A3B8]">{m.label}</div>
              <div className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${m.cls}`}>
                {m.val}
              </div>
            </div>
          ))}
        </div>

        {/* Domain Score & Non-Tox Visual Bar */}
        <div className="grid grid-cols-2 gap-3 pt-0.5">
          <div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#17202B]">
              <div className={`h-full ${barLeftCls}`} style={{ width: `${barLeftPct}%` }} />
            </div>
          </div>
          <div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#17202B]">
              <div className={`h-full ${toxBar}`} style={{ width: `${nonToxPct}%` }} />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/15 pt-3 text-[13px]">
          {alerts === 0 ? (
            <span className="inline-flex items-center gap-1.5 text-[#94A3B8]">
              <ShieldCheck className="h-4 w-4 text-[#10B981]" />
              0 safety flags
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 text-[#FB7185]"
              title={molecule.safetyFlags?.join(", ") || `${alerts} alerts`}
            >
              <AlertTriangle className="h-4 w-4" />
              {molecule.safetyFlags && molecule.safetyFlags.length > 0
                ? molecule.safetyFlags.slice(0, 2).join(" · ")
                : `${alerts} safety alerts`}
            </span>
          )}
          {molecule.promptFit !== undefined && (
            <span className="font-mono font-medium tabular-nums text-[#A78BFA]">
              Fit {(molecule.promptFit * 100).toFixed(0)}%
            </span>
          )}
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2.5">
        {onPreview3D && (
          <button
            type="button"
            onClick={() => onPreview3D(molecule)}
            className="lab-btn-secondary inline-flex flex-1 items-center justify-center gap-2 px-4 py-2 text-[14px]"
          >
            <Eye className="h-[18px] w-[18px] text-[#22D3EE]" />
            Preview 3D
          </button>
        )}
        <Link
          href={`/inspector?smiles=${encodeURIComponent(molecule.smiles)}`}
          className="lab-btn-primary inline-flex flex-1 items-center justify-center gap-2 px-4 py-2 text-[14px]"
        >
          <Cpu className="h-[18px] w-[18px]" />
          Inspect in 3D
        </Link>
        {onSave && (
          <button
            type="button"
            onClick={() => onSave(molecule)}
            className="lab-btn-secondary inline-flex items-center justify-center px-3 py-2"
            aria-label="Save to MongoDB Atlas"
            title="Save to MongoDB Atlas"
          >
            <BookmarkCheck className="h-[18px] w-[18px] text-[#60A5FA]" />
          </button>
        )}
      </div>
    </SpotlightCard>
  );
}
