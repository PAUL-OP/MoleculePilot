"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AlertTriangle, BookmarkCheck, Check, Copy, Cpu, Eye, ShieldCheck } from "lucide-react";
import type { MoleculeEntry } from "@/lib/molecules";

interface MoleculeCardProps {
  molecule: MoleculeEntry & { promptFit?: number };
  onPreview3D?: (mol: MoleculeEntry) => void;
  onSave?: (mol: MoleculeEntry) => void;
}

export default function MoleculeCard({ molecule, onPreview3D, onSave }: MoleculeCardProps) {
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
    nonToxPct >= 70 ? "text-[#35B88A]" : nonToxPct >= 55 ? "text-[#E6B85C]" : "text-rose-400";

  return (
    <article className="lab-surface flex flex-col justify-between p-5 transition hover:border-[#4C9BE8]/55">
      <div className="space-y-4">
        {/* Molecule Name & Violet QED Badge + Model Subtitle */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-[19px] font-semibold tracking-tight text-[#E8EEF2]" title={molecule.name}>
              {molecule.name}
            </h3>
            <p className="mt-1 truncate text-[14px] text-[#A8B5C0]">{molecule.model}</p>
          </div>
          <span className="shrink-0 rounded-md bg-[#A78BFA]/15 px-3 py-1 font-mono text-[14px] font-semibold tabular-nums text-[#A78BFA] ring-1 ring-[#A78BFA]/25">
            QED {molecule.qed.toFixed(3)}
          </span>
        </div>

        {/* Unified SMILES Container */}
        <div className="lab-subsurface flex items-center justify-between gap-2 px-3.5 py-2.5">
          <code className="min-w-0 flex-1 truncate font-mono text-[14px] text-[#43C6D9]" title={molecule.smiles}>
            {molecule.smiles}
          </code>
          <button
            type="button"
            onClick={handleCopy}
            className="shrink-0 rounded-md p-1.5 text-[#A8B5C0] transition hover:bg-white/5 hover:text-[#E8EEF2]"
            aria-label="Copy SMILES"
            title="Copy SMILES"
          >
            {copied ? <Check className="h-[18px] w-[18px] text-[#35B88A]" /> : <Copy className="h-[18px] w-[18px]" />}
          </button>
        </div>

        {/* Clean Two-Column Data Grid with Distinct Scientific Colour Accents */}
        <div className="grid grid-cols-2 gap-x-5 gap-y-3">
          <div>
            <div className="flex items-center gap-1.5 text-[14px] text-[#A8B5C0]">
              <span className="h-2 w-2 rounded-full bg-[#43C6D9]" />
              SA Score
            </div>
            <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#43C6D9]">
              {molecule.saScore.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-[14px] text-[#A8B5C0]">
              <span className="h-2 w-2 rounded-full bg-[#4C9BE8]" />
              Mol Weight
            </div>
            <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#4C9BE8]">
              {molecule.mw.toFixed(1)} Da
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-[14px] text-[#A8B5C0]">
              <span className="h-2 w-2 rounded-full bg-[#E6B85C]" />
              LogP
            </div>
            <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#E6B85C]">
              {molecule.logp.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-[14px] text-[#A8B5C0]">
              <span className="h-2 w-2 rounded-full bg-[#35B88A]" />
              Non-Toxicity
            </div>
            <div className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${toxColor}`}>
              {nonToxPct}%
            </div>
          </div>
        </div>

        {/* Compact Safety Status Row */}
        <div className="flex items-center justify-between border-t border-[#344451] pt-3 text-[14px]">
          {alerts === 0 ? (
            <span className="inline-flex items-center gap-1.5 text-[#A8B5C0]">
              <ShieldCheck className="h-[18px] w-[18px] text-[#35B88A]" />
              0 PAINS/Brenk alerts
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-rose-400">
              <AlertTriangle className="h-[18px] w-[18px]" />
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

      {/* Main Actions (+15% button sizing) */}
      <div className="mt-4 flex items-center gap-2.5">
        {onPreview3D && (
          <button
            type="button"
            onClick={() => onPreview3D(molecule)}
            className="lab-btn-secondary inline-flex flex-1 items-center justify-center gap-2 px-4 py-2.5 text-[15px]"
          >
            <Eye className="h-5 w-5 text-[#43C6D9]" />
            Preview 3D
          </button>
        )}
        <Link
          href={`/inspector?smiles=${encodeURIComponent(molecule.smiles)}`}
          className="lab-btn-primary inline-flex flex-1 items-center justify-center gap-2 px-4 py-2.5 text-[15px]"
        >
          <Cpu className="h-5 w-5" />
          Inspect in 3D
        </Link>
        {onSave && (
          <button
            type="button"
            onClick={() => onSave(molecule)}
            className="lab-btn-secondary inline-flex items-center justify-center px-3 py-2.5"
            aria-label="Save to MongoDB Atlas"
            title="Save to MongoDB Atlas"
          >
            <BookmarkCheck className="h-5 w-5 text-[#4C9BE8]" />
          </button>
        )}
      </div>
    </article>
  );
}
