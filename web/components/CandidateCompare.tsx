"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, Cpu, Info, ShieldCheck, X } from "lucide-react";
import VoxelMolecule3D from "@/components/VoxelMolecule3D";
import type { MoleculeEntry } from "@/lib/molecules";
import { DOMAIN_MODELS, type DomainMode } from "@/lib/onnxEngine";

interface CandidateCompareProps {
  candidates: MoleculeEntry[];
  onRemove: (smiles: string) => void;
  onClear: () => void;
}

interface CompareMetricRow {
  label: string;
  source: "Calculated" | "Predicted";
  better: "higher" | "lower" | "none";
  format: (m: MoleculeEntry) => string;
  value: (m: MoleculeEntry) => number | null;
}

function fmt(v: number | undefined | null, digits: number): string {
  return typeof v === "number" && Number.isFinite(v) ? v.toFixed(digits) : "—";
}

function getMetricsForDomain(domain: DomainMode): CompareMetricRow[] {
  const commonSafety: CompareMetricRow[] = [
    {
      label: "ClinTox Non-Tox",
      source: "Predicted",
      better: "higher",
      format: (m) =>
        typeof m.nonToxProb === "number" && Number.isFinite(m.nonToxProb)
          ? `${Math.round(m.nonToxProb * 100)}%`
          : "—",
      value: (m) =>
        typeof m.nonToxProb === "number" && Number.isFinite(m.nonToxProb) ? m.nonToxProb : null,
    },
    {
      label: "PAINS / Brenk Alerts",
      source: "Calculated",
      better: "lower",
      format: (m) => `${(m.painsAlerts ?? 0) + (m.brenkAlerts ?? 0)}`,
      value: (m) => (m.painsAlerts ?? 0) + (m.brenkAlerts ?? 0),
    },
  ];

  if (domain === "green_solvent") {
    return [
      {
        label: "Solubility (logS)",
        source: "Predicted",
        better: "higher",
        format: (m) => m.solubilityLogS.toFixed(2),
        value: (m) => m.solubilityLogS,
      },
      {
        label: "LogP",
        source: "Calculated",
        better: "lower",
        format: (m) => m.logp.toFixed(2),
        value: (m) => m.logp,
      },
      {
        label: "Mol Weight (Da)",
        source: "Calculated",
        better: "lower",
        format: (m) => m.mw.toFixed(1),
        value: (m) => m.mw,
      },
      {
        label: "SA Score",
        source: "Calculated",
        better: "lower",
        format: (m) => m.saScore.toFixed(2),
        value: (m) => m.saScore,
      },
      {
        label: "Boiling Point (°C)",
        source: "Predicted",
        better: "none",
        format: (m) => `${m.boilingPointC}`,
        value: (m) => m.boilingPointC,
      },
      ...commonSafety,
    ];
  }

  if (domain === "organic_dye") {
    return [
      {
        label: "Aromatic Rings",
        source: "Calculated",
        better: "higher",
        format: (m) => (m.aromaticRings !== undefined ? String(m.aromaticRings) : "—"),
        value: (m) => (m.aromaticRings !== undefined ? m.aromaticRings : null),
      },
      {
        label: "Planarity (sp²)",
        source: "Calculated",
        better: "higher",
        format: (m) =>
          m.fractionCsp3 !== undefined ? `${Math.round((1 - m.fractionCsp3) * 100)}%` : "—",
        value: (m) => (m.fractionCsp3 !== undefined ? 1 - m.fractionCsp3 : null),
      },
      {
        label: "Mol Weight (Da)",
        source: "Calculated",
        better: "none",
        format: (m) => m.mw.toFixed(1),
        value: (m) => m.mw,
      },
      {
        label: "LogP",
        source: "Calculated",
        better: "none",
        format: (m) => m.logp.toFixed(2),
        value: (m) => m.logp,
      },
      {
        label: "SA Score",
        source: "Calculated",
        better: "lower",
        format: (m) => m.saScore.toFixed(2),
        value: (m) => m.saScore,
      },
      ...commonSafety,
    ];
  }

  if (domain === "fragrance") {
    return [
      {
        label: "TPSA (Å²)",
        source: "Calculated",
        better: "lower",
        format: (m) => m.tpsa.toFixed(1),
        value: (m) => m.tpsa,
      },
      {
        label: "Mol Weight (Da)",
        source: "Calculated",
        better: "lower",
        format: (m) => m.mw.toFixed(1),
        value: (m) => m.mw,
      },
      {
        label: "Est. Boiling Point (°C)",
        source: "Predicted",
        better: "lower",
        format: (m) => `${m.boilingPointC}`,
        value: (m) => m.boilingPointC,
      },
      {
        label: "HBD Count",
        source: "Calculated",
        better: "lower",
        format: (m) => `${m.hbd}`,
        value: (m) => m.hbd,
      },
      {
        label: "LogP",
        source: "Calculated",
        better: "none",
        format: (m) => m.logp.toFixed(2),
        value: (m) => m.logp,
      },
      ...commonSafety,
    ];
  }

  // Default: Drug-Like
  return [
    {
      label: "QED Score",
      source: "Calculated",
      better: "higher",
      format: (m) => fmt(m.qed, 3),
      value: (m) => (typeof m.qed === "number" && Number.isFinite(m.qed) ? m.qed : null),
    },
    {
      label: "SA Score",
      source: "Calculated",
      better: "lower",
      format: (m) => fmt(m.saScore, 2),
      value: (m) => (typeof m.saScore === "number" && Number.isFinite(m.saScore) ? m.saScore : null),
    },
    {
      label: "Mol Weight (Da)",
      source: "Calculated",
      better: "none",
      format: (m) => fmt(m.mw, 1),
      value: (m) => (typeof m.mw === "number" && Number.isFinite(m.mw) ? m.mw : null),
    },
    {
      label: "LogP",
      source: "Calculated",
      better: "none",
      format: (m) => fmt(m.logp, 2),
      value: (m) => (typeof m.logp === "number" && Number.isFinite(m.logp) ? m.logp : null),
    },
    {
      label: "TPSA (Å²)",
      source: "Calculated",
      better: "none",
      format: (m) => fmt(m.tpsa, 1),
      value: (m) => (typeof m.tpsa === "number" && Number.isFinite(m.tpsa) ? m.tpsa : null),
    },
    {
      label: "HBD / HBA",
      source: "Calculated",
      better: "none",
      format: (m) => `${m.hbd ?? "—"} / ${m.hba ?? "—"}`,
      value: () => null,
    },
    {
      label: "Solubility (logS)",
      source: "Predicted",
      better: "higher",
      format: (m) => fmt(m.solubilityLogS, 2),
      value: (m) =>
        typeof m.solubilityLogS === "number" && Number.isFinite(m.solubilityLogS)
          ? m.solubilityLogS
          : null,
    },
    ...commonSafety,
  ];
}

export default function CandidateCompare({
  candidates,
  onRemove,
  onClear,
}: CandidateCompareProps) {
  if (candidates.length === 0) return null;

  const domainKey = (candidates[0].domain as DomainMode) || "drug";
  const domainCfg = DOMAIN_MODELS[domainKey] ?? DOMAIN_MODELS.drug;
  const rows = getMetricsForDomain(domainKey);

  return (
    <div className="lab-surface space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-400/15 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-display text-xl font-semibold text-[#F1F5F9]">
              Candidate Comparison ({candidates.length}/3)
            </h3>
            <span className={`rounded px-2 py-0.5 font-mono text-[11px] font-medium ring-1 ${domainCfg.badgeClass}`}>
              {domainCfg.shortLabel}
            </span>
          </div>
          <p className="mt-1 text-[13px] text-[#94A3B8]">
            Side-by-side comparison using actual RDKit-calculated descriptors and model predictions.
          </p>
        </div>
        <button
          type="button"
          onClick={onClear}
          className="lab-btn-secondary px-3.5 py-1.5 text-[13px]"
        >
          Clear Selection
        </button>
      </div>

      {candidates.length < 2 ? (
        <div className="rounded-lg bg-[#0E151D] p-5 text-center text-[14px] text-[#94A3B8]">
          Select <span className="font-semibold text-[#F1F5F9]">1 more candidate</span> (up to 3 total) to compare metrics and differences side by side.
        </div>
      ) : (
        <>
          {/* 3D Conformer Previews */}
          <div className={`grid gap-4 ${candidates.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
            {candidates.map((mol) => (
              <div key={mol.smiles} className="space-y-2.5 rounded-xl bg-[#0E151D] p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-display text-[15px] font-semibold text-[#F1F5F9]">
                      {mol.name}
                    </div>
                    <div className="truncate font-mono text-[11px] text-[#22D3EE]" title={mol.smiles}>
                      {mol.smiles}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemove(mol.smiles)}
                    aria-label={`Remove ${mol.name} from comparison`}
                    className="shrink-0 rounded p-1 text-[#94A3B8] hover:bg-white/5 hover:text-[#F1F5F9]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <VoxelMolecule3D
                  smiles={mol.smiles}
                  height={190}
                  title={mol.name}
                />

                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="inline-flex items-center gap-1 text-[#94A3B8]">
                    {mol.painsAlerts + mol.brenkAlerts === 0 ? (
                      <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 text-[#FB7185]" />
                    )}
                    {mol.painsAlerts + mol.brenkAlerts === 0
                      ? "Clean alerts"
                      : `${mol.painsAlerts + mol.brenkAlerts} alert(s)`}
                  </span>
                  <Link
                    href={`/inspector?smiles=${encodeURIComponent(mol.smiles)}`}
                    className="inline-flex items-center gap-1 font-medium text-[#10B981] hover:underline"
                  >
                    <Cpu className="h-3.5 w-3.5" />
                    Inspect
                  </Link>
                </div>
              </div>
            ))}
          </div>

          {/* Metric Comparison Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] tabular-nums">
              <thead>
                <tr className="border-b border-slate-400/15 font-mono text-[11px] uppercase tracking-wider text-[#94A3B8]">
                  <th className="py-2.5 pr-4 font-medium">Metric</th>
                  <th className="py-2.5 pr-4 font-medium">Origin</th>
                  {candidates.map((mol) => (
                    <th key={mol.smiles} className="py-2.5 pr-4 font-medium text-[#F1F5F9]">
                      {mol.name}
                    </th>
                  ))}
                  <th className="py-2.5 font-medium">Spread</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const vals = candidates.map((m) => row.value(m));
                  const validVals = vals.filter((v): v is number => v !== null);
                  const minVal = validVals.length > 0 ? Math.min(...validVals) : null;
                  const maxVal = validVals.length > 0 ? Math.max(...validVals) : null;
                  const spread =
                    minVal !== null && maxVal !== null ? maxVal - minVal : null;
                  const bestVal =
                    row.better === "higher" ? maxVal : row.better === "lower" ? minVal : null;

                  return (
                    <tr key={row.label} className="border-b border-slate-400/10 last:border-b-0">
                      <td className="py-2.5 pr-4 font-medium text-[#F1F5F9]">{row.label}</td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                            row.source === "Calculated"
                              ? "bg-[#22D3EE]/10 text-[#22D3EE]"
                              : "bg-[#F59E0B]/10 text-[#F59E0B]"
                          }`}
                        >
                          {row.source}
                        </span>
                      </td>
                      {candidates.map((mol, i) => {
                        const v = vals[i];
                        const isBest =
                          bestVal !== null && v !== null && validVals.length > 1 && v === bestVal && spread !== 0;
                        return (
                          <td
                            key={mol.smiles}
                            className={`py-2.5 pr-4 font-mono ${
                              isBest ? "font-semibold text-[#10B981]" : "text-[#F1F5F9]"
                            }`}
                          >
                            {row.format(mol)}
                            {isBest && (
                              <span className="ml-1.5 text-[10px] uppercase tracking-wider text-[#10B981]">
                                Best
                              </span>
                            )}
                          </td>
                        );
                      })}
                      <td className="py-2.5 font-mono text-[#94A3B8]">
                        {spread !== null && spread > 0 ? `Δ ${spread.toFixed(2)}` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="flex items-start gap-2 rounded-lg bg-[#0E151D] px-3.5 py-2.5 text-[12px] text-[#94A3B8]">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
        <span>
          <strong className="text-[#F1F5F9]">Calculated</strong> descriptors are computed deterministically via RDKit;{" "}
          <strong className="text-[#F1F5F9]">Predicted</strong> values come from ML models (ClinTox / Random Forest). None are experimentally measured.
        </span>
      </div>
    </div>
  );
}
