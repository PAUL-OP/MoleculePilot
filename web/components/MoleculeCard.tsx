"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Eye,
  Scale,
  ShieldCheck,
} from "lucide-react";
import SpotlightCard from "@/components/SpotlightCard";
import type { MoleculeEntry } from "@/lib/molecules";

interface MoleculeCardProps {
  molecule: MoleculeEntry & { promptFit?: number };
  isActivePreview?: boolean;
  isCompared?: boolean;
  onSelect?: (mol: MoleculeEntry) => void;
  onPreview3D?: (mol: MoleculeEntry) => void;
  onToggleCompare?: (mol: MoleculeEntry) => void;
  onSave?: (mol: MoleculeEntry) => void;
}

const DOMAIN_ACCENT: Record<
  string,
  { ring: string; pill: string; bar: string; spot: string }
> = {
  drug: {
    ring: "ring-1 ring-[#10B981]/55",
    pill: "bg-[#10B981]/15 text-[#10B981]",
    bar: "bg-[#A78BFA]",
    spot: "rgba(16, 185, 129, 0.12)",
  },
  organic_dye: {
    ring: "ring-1 ring-[#E879F9]/55",
    pill: "bg-[#E879F9]/15 text-[#E879F9]",
    bar: "bg-[#E879F9]",
    spot: "rgba(232, 121, 249, 0.12)",
  },
  green_solvent: {
    ring: "ring-1 ring-[#2DD4BF]/55",
    pill: "bg-[#2DD4BF]/15 text-[#2DD4BF]",
    bar: "bg-[#2DD4BF]",
    spot: "rgba(45, 212, 191, 0.12)",
  },
  fragrance: {
    ring: "ring-1 ring-[#FBBF24]/55",
    pill: "bg-[#FBBF24]/15 text-[#FBBF24]",
    bar: "bg-[#FBBF24]",
    spot: "rgba(251, 191, 36, 0.12)",
  },
};

export default function MoleculeCard({
  molecule,
  isActivePreview = false,
  isCompared = false,
  onSelect,
  onPreview3D,
  onToggleCompare,
  onSave,
}: MoleculeCardProps) {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(molecule.smiles);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const handleSelect = () => {
    if (onSelect) {
      onSelect(molecule);
    } else if (onPreview3D) {
      onPreview3D(molecule);
    }
  };

  const alerts = (molecule.painsAlerts ?? 0) + (molecule.brenkAlerts ?? 0);
  const nonToxPct = Math.round((molecule.nonToxProb ?? 0.65) * 100);
  const mw = Number.isFinite(molecule.mw) ? molecule.mw : null;
  const logp = Number.isFinite(molecule.logp) ? molecule.logp : null;
  const tpsa = Number.isFinite(molecule.tpsa) ? molecule.tpsa : null;
  const qed = Number.isFinite(molecule.qed) ? molecule.qed : null;
  const saScore = Number.isFinite(molecule.saScore) ? molecule.saScore : null;
  const solubilityLogS = Number.isFinite(molecule.solubilityLogS) ? molecule.solubilityLogS : null;
  const boilingPointC = Number.isFinite(molecule.boilingPointC) ? molecule.boilingPointC : null;
  const meltingPointC = Number.isFinite(molecule.meltingPointC) ? molecule.meltingPointC : null;
  const toxColor =
    nonToxPct >= 70 ? "text-[#10B981]" : nonToxPct >= 55 ? "text-[#F59E0B]" : "text-[#FB7185]";

  const domain = molecule.domain || "drug";
  const accent = DOMAIN_ACCENT[domain] ?? DOMAIN_ACCENT.drug;
  const planarityPct =
    molecule.fractionCsp3 !== undefined ? Math.round((1 - molecule.fractionCsp3) * 100) : null;

  // Domain-specific primary metric (QED prominent only in Drug-Like)
  const primaryBadge =
    domain === "green_solvent"
      ? {
          label: `logS ${solubilityLogS !== null ? solubilityLogS.toFixed(2) : "—"}`,
          cls: "bg-[#2DD4BF]/15 text-[#2DD4BF] ring-[#2DD4BF]/25",
        }
      : domain === "organic_dye"
        ? {
            label: `${molecule.aromaticRings ?? 0} Arom. Rings`,
            cls: "bg-[#E879F9]/15 text-[#E879F9] ring-[#E879F9]/25",
          }
        : domain === "fragrance"
          ? {
              label: `TPSA ${tpsa !== null ? `${tpsa.toFixed(0)} Å²` : "—"}`,
              cls: "bg-[#FBBF24]/15 text-[#FBBF24] ring-[#FBBF24]/25",
            }
          : {
              label: `QED ${qed !== null ? qed.toFixed(3) : "—"}`,
              cls: "bg-[#A78BFA]/15 text-[#A78BFA] ring-[#A78BFA]/30",
            };

  // Three domain-specific secondary metrics for a clean, scannable card
  const secondaryMetrics =
    domain === "organic_dye"
      ? [
          {
            label: "Planarity (sp²)",
            val: planarityPct !== null ? `${planarityPct}%` : "—",
            cls: "text-[#22D3EE]",
          },
          { label: "Mol Weight", val: mw !== null ? `${mw.toFixed(1)} Da` : "—", cls: "text-[#60A5FA]" },
          { label: "SA Score", val: saScore !== null ? saScore.toFixed(2) : "—", cls: "text-[#10B981]" },
        ]
      : domain === "fragrance"
        ? [
            { label: "Mol Weight", val: mw !== null ? `${mw.toFixed(1)} Da` : "—", cls: "text-[#60A5FA]" },
            { label: "Est. BP", val: boilingPointC !== null ? `${boilingPointC.toFixed(0)} °C` : "—", cls: "text-[#F59E0B]" },
            { label: "HBD", val: molecule.hbd !== undefined ? `${molecule.hbd}` : "—", cls: "text-[#22D3EE]" },
          ]
        : domain === "green_solvent"
          ? [
              { label: "LogP", val: logp !== null ? logp.toFixed(2) : "—", cls: "text-[#F59E0B]" },
              { label: "Mol Weight", val: mw !== null ? `${mw.toFixed(1)} Da` : "—", cls: "text-[#60A5FA]" },
              { label: "SA Score", val: saScore !== null ? saScore.toFixed(2) : "—", cls: "text-[#22D3EE]" },
            ]
          : [
              { label: "SA Score", val: saScore !== null ? saScore.toFixed(2) : "—", cls: "text-[#22D3EE]" },
              { label: "Mol Weight", val: mw !== null ? `${mw.toFixed(1)} Da` : "—", cls: "text-[#60A5FA]" },
              { label: "LogP", val: logp !== null ? logp.toFixed(2) : "—", cls: "text-[#F59E0B]" },
            ];

  const primaryBarPct =
    domain === "organic_dye"
      ? Math.max(0, Math.min(100, planarityPct ?? 0))
      : domain === "fragrance"
        ? tpsa !== null
          ? Math.max(0, Math.min(100, (1 - tpsa / 100) * 100))
          : 0
        : domain === "green_solvent"
          ? logp !== null
            ? Math.max(0, Math.min(100, (1 - Math.max(0, logp + 1) / 5) * 100))
            : 0
          : qed !== null
            ? Math.max(0, Math.min(100, qed * 100))
            : 0;

  const primaryBarMeta =
    domain === "organic_dye"
      ? {
          label: "Planarity (sp²)",
          valueText: planarityPct !== null ? `${planarityPct}%` : "N/A",
          colorNote: "Magenta · pigments, colour & optical materials",
          tooltip:
            "Planarity index: (1 − fractionCsp3) × 100 from RDKit. Magenta represents colour, pigments, and optical materials. A fuller bar indicates more sp² carbons, an indirect indicator of conjugation—not a direct optical/electronic measurement.",
        }
      : domain === "fragrance"
        ? {
            label: "Low-TPSA Score",
            valueText: tpsa !== null ? `${Math.round(primaryBarPct)}%` : "N/A",
            colorNote: "Amber · warmth, aroma & volatility cue",
            tooltip:
              `Low-TPSA score from TPSA = ${tpsa !== null ? `${tpsa.toFixed(1)} Å²` : "N/A"}. Amber evokes warmth, aroma, and volatility. A fuller bar indicates lower polar surface area; low TPSA is not a direct measurement of volatility.`,
          }
        : domain === "green_solvent"
          ? {
              label: "Low-LogP Score",
              valueText: logp !== null ? `${Math.round(primaryBarPct)}%` : "N/A",
              colorNote: "Teal · environmental & sustainability cue",
              tooltip:
                `Low-LogP score from LogP = ${logp !== null ? logp.toFixed(2) : "N/A"}. Teal reflects environmental and sustainability association. A fuller bar indicates lower lipophilicity (greater polarity), which does not independently establish solvent quality.`,
            }
          : {
              label: "QED Index",
              valueText: qed !== null ? `${Math.round(primaryBarPct)}%` : "N/A",
              colorNote: "Electric violet · computational drug-likeness",
              tooltip:
                `Quantitative Estimate of Drug-likeness: QED × 100 (QED = ${qed !== null ? qed.toFixed(3) : "N/A"}). Electric violet denotes scientific, computational drug-likeness scoring. A fuller bar reflects stronger physicochemical balance—not clinical efficacy.`,
            };

  // Additional descriptors revealed on demand
  const extraDescriptors = [
    { label: "TPSA", val: tpsa !== null ? `${tpsa.toFixed(1)} Å²` : "—" },
    { label: "HBD / HBA", val: `${molecule.hbd ?? "—"} / ${molecule.hba ?? "—"}` },
    { label: "Solubility (logS)", val: solubilityLogS !== null ? solubilityLogS.toFixed(2) : "—" },
    {
      label: "BP / MP",
      val:
        boilingPointC !== null || meltingPointC !== null
          ? `${boilingPointC ?? "—"}° / ${meltingPointC ?? "—"}°C`
          : "—",
    },
    ...(domain !== "drug"
      ? [{ label: "QED (ref)", val: qed !== null ? qed.toFixed(3) : "—" }]
      : []),
    ...(molecule.aromaticRings !== undefined
      ? [{ label: "Aromatic Rings", val: String(molecule.aromaticRings) }]
      : []),
    ...(planarityPct !== null
      ? [{ label: "Planarity (sp²)", val: `${planarityPct}%` }]
      : []),
    { label: "PAINS / Brenk", val: `${molecule.painsAlerts ?? 0} / ${molecule.brenkAlerts ?? 0}` },
  ];

  const persistSelection = () => {
    try {
      sessionStorage.setItem("moleculepilot:selected", JSON.stringify(molecule));
    } catch {
      // ignore storage errors
    }
  };

  return (
    <SpotlightCard
      className={`cursor-pointer p-5 transition ${
        isActivePreview
          ? "ring-1 ring-[#10B981]/55 bg-[#10B981]/[0.03]"
          : "hover:border-slate-400/35"
      }`}
      spotlightColor={isActivePreview ? "rgba(16, 185, 129, 0.1)" : "rgba(96, 165, 250, 0.08)"}
    >
      <div
        role="button"
        tabIndex={0}
        aria-pressed={isActivePreview}
        onClick={handleSelect}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleSelect();
          }
        }}
        className="space-y-4 focus:outline-none"
      >
        {/* Header: Title + Primary Domain Metric */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3
                className="truncate font-display text-[18px] font-semibold tracking-tight text-[#F1F5F9]"
                title={molecule.name}
              >
                {molecule.name}
              </h3>
              {isActivePreview && (
                <span className={`shrink-0 rounded px-2 py-0.5 font-mono text-[11px] font-medium ${accent.pill}`}>
                  Selected
                </span>
              )}
            </div>
            {molecule.promptFit !== undefined && (
              <p
                className="mt-1 font-mono text-[12px] text-[#94A3B8]"
                title="Relative constraint-matching rank within the current generated batch (not an absolute scientific score)."
              >
                Prompt fit{" "}
                <span className="font-semibold tabular-nums text-[#F1F5F9]">
                  {(molecule.promptFit * 100).toFixed(0)}%
                </span>
              </p>
            )}
          </div>
          <span
            className={`shrink-0 rounded-md px-2.5 py-1 font-mono text-[13px] font-semibold tabular-nums ring-1 ${primaryBadge.cls}`}
            title={
              domain === "drug"
                ? "QED (0–1): RDKit Quantitative Estimate of Drug-likeness. Higher values indicate more drug-like physicochemical properties."
                : domain === "green_solvent"
                  ? "Predicted aqueous solubility (logS, mol/L). Higher (less negative) values indicate higher expected water solubility."
                  : domain === "organic_dye"
                    ? "Number of aromatic rings calculated by RDKit (indirect structural indicator of conjugation)."
                    : "Topological Polar Surface Area (Å²) calculated by RDKit. Not a direct measurement of volatility."
            }
          >
            {primaryBadge.label}
          </span>
        </div>

        {/* 3 Secondary Domain Metrics */}
        <div className="grid grid-cols-3 gap-3">
          {secondaryMetrics.map((m) => {
            const metricTip =
              m.label === "SA Score"
                ? "Synthetic Accessibility heuristic (1 = easy, 10 = hard). Computational estimate, not lab-verified."
                : m.label === "Mol Weight"
                  ? "Molecular weight in Daltons (Da) calculated by RDKit."
                  : m.label === "LogP"
                    ? "Calculated octanol–water partition coefficient (lipophilicity). Lower values mean higher polarity."
                    : m.label === "Planarity (sp²)"
                      ? "Indirect indicator of conjugation: (1 − fractionCsp3) × 100 from RDKit."
                      : m.label === "Est. BP"
                        ? "Estimated boiling point (°C) from heuristic regression; not experimentally measured."
                        : m.label === "HBD"
                          ? "Hydrogen-bond donor count calculated by RDKit."
                          : undefined;
            return (
              <div key={m.label} title={metricTip}>
                <div className="text-[12px] text-[#94A3B8]">{m.label}</div>
                <div className={`mt-0.5 font-mono text-[15px] font-semibold tabular-nums ${m.cls}`}>
                  {m.val}
                </div>
              </div>
            );
          })}
        </div>

        {/* Primary Domain Metric Gauge */}
        <div className="space-y-1.5" title={primaryBarMeta.tooltip}>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#94A3B8]">{primaryBarMeta.label}</span>
            <span className="font-mono font-medium tabular-nums text-[#F1F5F9]">
              {primaryBarMeta.valueText}
            </span>
          </div>
          <div
            className="h-1 w-full overflow-hidden rounded-full bg-[#17202B]"
            role="progressbar"
            aria-label={primaryBarMeta.label}
            aria-valuenow={Math.round(primaryBarPct)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className={`h-full transition-all duration-300 ${accent.bar}`} style={{ width: `${primaryBarPct}%` }} />
          </div>
          <p className="text-[10px] leading-snug text-[#94A3B8]/80">{primaryBarMeta.colorNote}</p>
        </div>

        {/* Unified Safety Strip (Toxicity + Structural Alerts + Flags) */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#0E151D] px-3 py-2 text-[13px]">
          <span
            className={`inline-flex items-center gap-1.5 font-mono text-[12px] font-medium tabular-nums ${toxColor}`}
            title="Predicted probability of non-toxicity (ClinTox proxy). Does not guarantee biological or human safety."
          >
            Non-Tox {nonToxPct}%
          </span>
          {alerts === 0 ? (
            <span
              className="inline-flex items-center gap-1 text-[12px] text-[#94A3B8]"
              title="No RDKit/SMARTS structural alerts detected (PAINS/Brenk/defensive screen). Not experimental validation."
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
              0 alerts
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1 text-[12px] text-[#FB7185]"
              title={
                (molecule.safetyFlags?.join(", ") || `${alerts} alerts`) +
                " — computational structural alert(s), not experimental validation."
              }
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {molecule.safetyFlags && molecule.safetyFlags.length > 0
                ? molecule.safetyFlags.slice(0, 2).join(" · ")
                : `${alerts} alert${alerts === 1 ? "" : "s"}`}
            </span>
          )}
        </div>
      </div>

      {/* Expandable SMILES & Secondary Descriptors */}
      <div className="mt-3">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((prev) => !prev);
          }}
          aria-expanded={expanded}
          className="inline-flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[12px] font-medium text-[#94A3B8] transition hover:bg-white/5 hover:text-[#F1F5F9]"
        >
          <span>{expanded ? "Hide SMILES & details" : "Show SMILES & details"}</span>
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {expanded && (
          <div
            className="mt-2 space-y-3 rounded-lg bg-[#0E151D] p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 rounded-md bg-[#111821] px-2.5 py-2">
              <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-[#22D3EE]" title={molecule.smiles}>
                {molecule.smiles}
              </code>
              <button
                type="button"
                onClick={handleCopy}
                className="shrink-0 rounded p-1 text-[#94A3B8] transition hover:bg-white/5 hover:text-[#F1F5F9]"
                aria-label="Copy SMILES"
                title="Copy SMILES"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#10B981]" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[12px]">
              {extraDescriptors.map((d) => (
                <div key={d.label} className="flex items-baseline justify-between gap-2">
                  <span className="text-[#94A3B8]">{d.label}</span>
                  <span className="font-mono font-medium tabular-nums text-[#F1F5F9]">{d.val}</span>
                </div>
              ))}
            </div>
            <p className="border-t border-slate-400/10 pt-2 text-[11px] text-[#94A3B8]">
              QED, SA, MW, LogP, TPSA, HBD/HBA &amp; alerts are RDKit-calculated; Non-Tox, logS &amp; BP/MP are ML-predicted.
            </p>
          </div>
        )}
      </div>

      {/* Card Actions */}
      <div className="mt-3.5 flex items-center gap-2">
        {onPreview3D && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              persistSelection();
              onPreview3D(molecule);
            }}
            className="lab-btn-secondary inline-flex flex-1 items-center justify-center gap-1.5 px-3 py-2 text-[13px]"
          >
            <Eye className="h-4 w-4 text-[#22D3EE]" />
            Preview 3D
          </button>
        )}
        <Link
          href={`/inspector?smiles=${encodeURIComponent(molecule.smiles)}`}
          onClick={(e) => {
            e.stopPropagation();
            persistSelection();
          }}
          className="lab-btn-primary inline-flex flex-1 items-center justify-center gap-1.5 px-3 py-2 text-[13px]"
        >
          <Cpu className="h-4 w-4" />
          Inspect
        </Link>
        {onToggleCompare && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCompare(molecule);
            }}
            aria-pressed={isCompared}
            aria-label={isCompared ? "Remove from comparison" : "Add to comparison"}
            title={isCompared ? "Remove from comparison" : "Compare (up to 3)"}
            className={`inline-flex items-center justify-center rounded-lg px-2.5 py-2 transition ${
              isCompared
                ? "bg-[#A78BFA]/20 text-[#A78BFA] ring-1 ring-[#A78BFA]/45"
                : "lab-btn-secondary text-[#94A3B8] hover:text-[#F1F5F9]"
            }`}
          >
            <Scale className="h-4 w-4" />
          </button>
        )}
        {onSave && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSave(molecule);
            }}
            className="lab-btn-secondary inline-flex items-center justify-center px-3 py-2"
            aria-label="Save to MongoDB Atlas"
            title="Save to MongoDB Atlas"
          >
            <BookmarkCheck className="h-4 w-4 text-[#60A5FA]" />
          </button>
        )}
      </div>
    </SpotlightCard>
  );
}
