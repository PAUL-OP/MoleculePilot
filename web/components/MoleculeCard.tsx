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
          <span className="shrink-0 rounded-md bg-[#A78BFA]/15 px-2.5 py-1 font-mono text-[13px] font-semibold tabular-nums text-[#A78BFA] ring-1 ring-[#A78BFA]/25">
            QED {molecule.qed.toFixed(3)}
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
          <div>
            <div className="text-[13px] text-[#94A3B8]">SA Score</div>
            <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#22D3EE]">
              {molecule.saScore.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="text-[13px] text-[#94A3B8]">Mol Weight</div>
            <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#60A5FA]">
              {molecule.mw.toFixed(1)} Da
            </div>
          </div>
          <div>
            <div className="text-[13px] text-[#94A3B8]">LogP</div>
            <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#F59E0B]">
              {molecule.logp.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="text-[13px] text-[#94A3B8]">Non-Toxicity</div>
            <div className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${toxColor}`}>
              {nonToxPct}%
            </div>
          </div>
        </div>

        {/* Dual QED & Non-Tox Visual Bar */}
        <div className="grid grid-cols-2 gap-3 pt-0.5">
          <div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#17202B]">
              <div className="h-full bg-[#A78BFA]" style={{ width: `${Math.min(100, molecule.qed * 100)}%` }} />
            </div>
          </div>
          <div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#17202B]">
              <div className={`h-full ${toxBar}`} style={{ width: `${nonToxPct}%` }} />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-400/15 pt-3 text-[13px]">
          {alerts === 0 ? (
            <span className="inline-flex items-center gap-1.5 text-[#94A3B8]">
              <ShieldCheck className="h-4 w-4 text-[#10B981]" />
              0 PAINS/Brenk alerts
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[#FB7185]">
              <AlertTriangle className="h-4 w-4" />
              {alerts} safety alerts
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
