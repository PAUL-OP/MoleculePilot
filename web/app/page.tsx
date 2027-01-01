"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  AlertTriangle,
  ArrowRight,
  Atom,
  BarChart3,
  Box,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  FlaskConical,
  Info,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sparkles,
  Wand2,
} from "lucide-react";
import CandidateCompare from "@/components/CandidateCompare";
import MoleculeCard from "@/components/MoleculeCard";
import ScrollAtomExplosion from "@/components/ScrollAtomExplosion";
import SpotlightCard from "@/components/SpotlightCard";
import VoxelMolecule3D from "@/components/VoxelMolecule3D";
import { consumeReopenHistoryRun, saveGenerationRun } from "@/lib/history";
import { DOMAIN_MODELS, generateOnDevice, type DomainMode } from "@/lib/onnxEngine";
import { CURATED_MOLECULES, type MoleculeEntry } from "@/lib/molecules";

const STEPS = [
  {
    num: "01",
    title: "Select a Domain & Prompt",
    desc: "Choose Drug-Like, Green Solvent, Organic Dye, or Fragrance and describe target bounds.",
    href: "#prompt-designer",
    accent: "text-[#10B981]",
  },
  {
    num: "02",
    title: "Compare & Screen Candidates",
    desc: "Evaluate domain-specific metrics, SA score, and grouped toxicity/safety alerts.",
    href: "/workspace",
    accent: "text-[#22D3EE]",
  },
  {
    num: "03",
    title: "Inspect in 3D",
    desc: "Select any candidate to synchronize its 3D conformer and full descriptor profile.",
    href: "/inspector",
    accent: "text-[#A78BFA]",
  },
];

function persistSelectedMolecule(mol: MoleculeEntry) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem("moleculepilot:selected", JSON.stringify(mol));
  } catch {
    // ignore storage errors
  }
}

export default function HomePage() {
  const [domain, setDomain] = useState<DomainMode>("drug");
  const [prompt, setPrompt] = useState(DOMAIN_MODELS.drug.presets[1].prompt);
  const [activeMol, setActiveMol] = useState<MoleculeEntry>(CURATED_MOLECULES[0]);
  const [candidates, setCandidates] = useState<(MoleculeEntry & { promptFit?: number })[]>(
    CURATED_MOLECULES.slice(0, 6).map((m) => ({ ...m, domain: "drug", promptFit: 0.94 }))
  );
  const [loading, setLoading] = useState(false);
  const [copiedSmiles, setCopiedSmiles] = useState(false);
  const [compareList, setCompareList] = useState<MoleculeEntry[]>([]);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const viewerSectionRef = useRef<HTMLDivElement | null>(null);
  const pageRootRef = useRef<HTMLDivElement | null>(null);

  const activeDomainConfig = DOMAIN_MODELS[domain];

  useEffect(() => {
    persistSelectedMolecule(activeMol);
  }, [activeMol]);

  useEffect(() => {
    const reopened = consumeReopenHistoryRun();
    if (reopened && reopened.candidates.length > 0) {
      setDomain(reopened.domain);
      setPrompt(reopened.prompt);
      setCandidates(reopened.candidates);
      setActiveMol(reopened.candidates[0]);
      setFeedback({
        type: "success",
        text: `Reopened ${DOMAIN_MODELS[reopened.domain].shortLabel} run (${reopened.candidates.length} candidates).`,
      });
    }
  }, []);

  const toggleCompare = (mol: MoleculeEntry) => {
    setCompareList((prev) => {
      if (prev.some((m) => m.smiles === mol.smiles)) {
        return prev.filter((m) => m.smiles !== mol.smiles);
      }
      if (prev.length >= 3) {
        setFeedback({
          type: "error",
          text: "You can compare up to 3 candidates at a time.",
        });
        return prev;
      }
      return [...prev, mol];
    });
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>(".gsap-reveal").forEach((el) => {
        gsap.from(el, {
          y: 24,
          opacity: 0,
          duration: 0.6,
          ease: "power2.out",
          scrollTrigger: {
            trigger: el,
            start: "top 86%",
            once: true,
          },
        });
      });
    }, pageRootRef);

    return () => ctx.revert();
  }, []);

  const selectCandidate = (mol: MoleculeEntry, scrollToViewer = false) => {
    setActiveMol(mol);
    persistSelectedMolecule(mol);
    if (scrollToViewer) {
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      viewerSectionRef.current?.scrollIntoView({
        behavior: reduced ? "auto" : "smooth",
        block: "nearest",
      });
    }
  };

  const handleCopyActiveSmiles = async () => {
    try {
      await navigator.clipboard.writeText(activeMol.smiles);
      setCopiedSmiles(true);
      setTimeout(() => setCopiedSmiles(false), 1500);
    } catch {
      setCopiedSmiles(false);
    }
  };

  const handleDesign = async () => {
    setLoading(true);
    setFeedback(null);
    try {
      let onnxError = "";
      try {
        const localRes = await generateOnDevice(prompt, domain);
        setCandidates(localRes.candidates);
        setActiveMol(localRes.candidates[0]);
        setCompareList([]);
        saveGenerationRun({
          domain,
          model: `${DOMAIN_MODELS[domain].label} · ONNX`,
          prompt,
          candidateCount: localRes.candidates.length,
          elapsedMs: localRes.elapsedMs,
          candidates: localRes.candidates,
        });
        setFeedback({
          type: "success",
          text: `Generated ${localRes.candidates.length} ${DOMAIN_MODELS[domain].shortLabel} molecules on-device (ONNX + RDKit.js) in ${localRes.elapsedMs} ms.`,
        });
        return;
      } catch (e) {
        onnxError = e instanceof Error ? e.message : String(e);
      }

      const res = await fetch("/api/design", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      if (!res.ok) {
        throw new Error(`Design request failed (${res.status}). ONNX error: ${onnxError}`);
      }
      const data = await res.json();
      if (Array.isArray(data.candidates) && data.candidates.length > 0) {
        setCandidates(data.candidates.slice(0, 6));
        setActiveMol(data.candidates[0]);
        if (data.source === "curated_fallback") {
          setFeedback({
            type: "error",
            text: `ONNX error: ${onnxError} | Render fallback: ${data.fallbackReason || "unreachable"}`,
          });
        } else if (onnxError) {
          setFeedback({
            type: "error",
            text: `Used Render (ONNX error: ${onnxError})`,
          });
        }
      } else {
        setFeedback({ type: "error", text: "No candidates returned for this prompt." });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to generate candidates.",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSaveToMongo = async (mol: MoleculeEntry) => {
    setFeedback(null);
    try {
      const res = await fetch("/api/molecules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: mol.name,
          smiles: mol.smiles,
          sourceModel: mol.model,
          prompt,
          qed: mol.qed,
          saScore: mol.saScore,
          mw: mol.mw,
          logp: mol.logp,
          nonToxProb: mol.nonToxProb,
          painsAlerts: mol.painsAlerts,
        }),
      });
      if (!res.ok) {
        throw new Error(`Save request failed (${res.status})`);
      }
      const data = await res.json();
      setFeedback({
        type: data.saved ? "success" : "error",
        text: data.saved ? `Saved ${mol.name} to MongoDB Atlas.` : data.message || "Could not save molecule.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save molecule.",
      });
    }
  };

  const activeAlerts = activeMol.painsAlerts + activeMol.brenkAlerts;
  const nonToxPct = Math.round(activeMol.nonToxProb * 100);
  const activeDomain = (activeMol.domain as DomainMode) || "drug";
  const activeMolDomain = DOMAIN_MODELS[activeDomain] ?? DOMAIN_MODELS.drug;
  const activePlanarityPct =
    activeMol.fractionCsp3 !== undefined ? Math.round((1 - activeMol.fractionCsp3) * 100) : null;

  const inspectorMetrics = [
    { label: "QED Score", val: activeMol.qed.toFixed(3), cls: "text-[#A78BFA]" },
    { label: "SA Score", val: activeMol.saScore.toFixed(2), cls: "text-[#22D3EE]" },
    { label: "Mol Weight", val: `${activeMol.mw.toFixed(1)} Da`, cls: "text-[#60A5FA]" },
    { label: "LogP", val: activeMol.logp.toFixed(2), cls: "text-[#F59E0B]" },
    { label: "TPSA", val: `${activeMol.tpsa.toFixed(1)} Å²`, cls: "text-[#60A5FA]" },
    { label: "HBD / HBA", val: `${activeMol.hbd} / ${activeMol.hba}`, cls: "text-[#22D3EE]" },
    { label: "Solubility (logS)", val: activeMol.solubilityLogS.toFixed(2), cls: "text-[#A78BFA]" },
    {
      label: "BP / MP (°C)",
      val: `${activeMol.boilingPointC}° / ${activeMol.meltingPointC}°`,
      cls: "text-[#F59E0B]",
    },
    ...(activeMol.aromaticRings !== undefined
      ? [{ label: "Aromatic Rings", val: String(activeMol.aromaticRings), cls: "text-[#A78BFA]" }]
      : []),
    ...(activePlanarityPct !== null
      ? [{ label: "Planarity (sp²)", val: `${activePlanarityPct}%`, cls: "text-[#22D3EE]" }]
      : []),
  ];

  return (
    <div ref={pageRootRef} className="w-full space-y-16 pb-16">
      {/* 1. Scroll-Driven Atom Zoom & Explosion Hero */}
      <ScrollAtomExplosion activeSmiles={activeMol.smiles} />

      {/* 2. Synchronized 3D Viewer + Active Molecule Inspector */}
      <section ref={viewerSectionRef} className="gsap-reveal grid items-start gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <VoxelMolecule3D
            smiles={activeMol.smiles}
            height={460}
            title={`3D Molecular Viewer — ${activeMol.name}`}
          />
          {/* Synchronized Candidate Switcher */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="pr-1 font-mono text-[11px] uppercase tracking-wider text-[#94A3B8]">
              Candidates:
            </span>
            {candidates.slice(0, 6).map((m) => {
              const selected = activeMol.smiles === m.smiles;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => selectCandidate(m)}
                  className={`min-h-[34px] rounded-md px-3 py-1 text-[12px] font-medium transition ${
                    selected
                      ? "bg-[#22D3EE]/15 text-[#22D3EE] ring-1 ring-[#22D3EE]/45"
                      : "bg-[#111821] text-[#94A3B8] ring-1 ring-slate-400/15 hover:text-[#F1F5F9]"
                  }`}
                >
                  {m.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Inline Selected Molecule Inspector (replaces duplicate bottom section) */}
        <aside className="lab-surface flex flex-col justify-between p-5 lg:col-span-4">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-slate-400/15 pb-3.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${activeMolDomain.dotClass}`} />
                  <span className="font-mono text-[11px] uppercase tracking-widest text-[#94A3B8]">
                    {activeMolDomain.shortLabel}
                  </span>
                </div>
                <h2 className="mt-1 truncate font-display text-lg font-semibold text-[#F1F5F9]">
                  {activeMol.name}
                </h2>
              </div>
              <span className="shrink-0 inline-flex items-center gap-1 rounded bg-[#10B981]/10 px-2 py-0.5 font-mono text-[11px] text-[#10B981]">
                <CheckCircle2 className="h-3 w-3" />
                Live 3D
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0E151D] px-3 py-2">
              <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-[#22D3EE]" title={activeMol.smiles}>
                {activeMol.smiles}
              </code>
              <button
                type="button"
                onClick={handleCopyActiveSmiles}
                className="shrink-0 rounded p-1 text-[#94A3B8] transition hover:bg-white/5 hover:text-[#F1F5F9]"
                aria-label="Copy active SMILES"
                title="Copy SMILES"
              >
                {copiedSmiles ? <Check className="h-3.5 w-3.5 text-[#10B981]" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>

            {/* Grouped Safety Summary */}
            <div className="flex items-center justify-between rounded-lg bg-[#0E151D] px-3 py-2.5 text-[13px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#F1F5F9]">
                {activeAlerts === 0 ? (
                  <ShieldCheck className="h-4 w-4 text-[#10B981]" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-[#FB7185]" />
                )}
                {activeAlerts === 0 ? "0 PAINS / Brenk alerts" : `${activeAlerts} safety alert${activeAlerts === 1 ? "" : "s"}`}
              </span>
              <span
                className={`font-mono text-[12px] font-semibold tabular-nums ${
                  nonToxPct >= 70 ? "text-[#10B981]" : nonToxPct >= 55 ? "text-[#F59E0B]" : "text-[#FB7185]"
                }`}
              >
                Non-Tox {nonToxPct}%
              </span>
            </div>

            {/* Complete Descriptor Grid */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 pt-1">
              {inspectorMetrics.map((item) => (
                <div key={item.label} className="border-b border-slate-400/10 pb-2">
                  <div className="text-[11px] text-[#94A3B8]">{item.label}</div>
                  <div className={`mt-0.5 font-mono text-[14px] font-semibold tabular-nums ${item.cls}`}>
                    {item.val}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 space-y-2.5">
            <Link
              href={`/inspector?smiles=${encodeURIComponent(activeMol.smiles)}`}
              onClick={() => persistSelectedMolecule(activeMol)}
              className="lab-btn-primary inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-[14px]"
            >
              <Cpu className="h-4 w-4" />
              Open Full Inspector
            </Link>
            <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-[#94A3B8]">
              <Info className="mt-0.5 h-3 w-3 shrink-0 text-[#60A5FA]" />
              Descriptors are RDKit-calculated or ML-predicted; not experimentally measured.
            </p>
          </div>
        </aside>
      </section>

      {/* 3. Multi-Domain Prompt-Guided Molecular Designer */}
      <section id="prompt-designer" className="scroll-mt-24 space-y-6">
        <div className="lab-surface p-6">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#17202B] text-[#10B981]">
                <Wand2 className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
                  Molecular Design Studio
                </h2>
                <p className="text-[14px] text-[#94A3B8]">
                  Four specialized RL models running on-device with RDKit.js validation and defensive safety screening.
                </p>
              </div>
            </div>
            <span className={`rounded-md px-3 py-1 font-mono text-[12px] font-medium ring-1 ${activeDomainConfig.badgeClass}`}>
              {activeDomainConfig.badge}
            </span>
          </div>

          {/* 4 Distinct Domain Environments */}
          <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(Object.keys(DOMAIN_MODELS) as DomainMode[]).map((d) => {
              const cfg = DOMAIN_MODELS[d];
              const active = domain === d;
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setDomain(d);
                    setPrompt(cfg.samplePrompt);
                  }}
                  className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                    active
                      ? cfg.activeClass
                      : "border-slate-400/15 bg-[#0E151D] text-[#94A3B8] hover:border-slate-400/30 hover:text-[#F1F5F9]"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-display text-[15px] font-semibold text-[#F1F5F9]">
                      <span className={`h-2 w-2 rounded-full ${cfg.dotClass}`} />
                      {cfg.shortLabel}
                    </span>
                    {active && (
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[#94A3B8]">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-[#94A3B8]">
                    {cfg.description}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Domain Parameters & Target Metrics Bar */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#0E151D] px-4 py-2.5 text-[12px]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono uppercase tracking-wider text-[#94A3B8]">Evaluates:</span>
              {activeDomainConfig.targetMetrics.map((metric) => (
                <span
                  key={metric}
                  className="rounded bg-[#17202B] px-2 py-0.5 font-mono text-[11px] text-[#F1F5F9]"
                >
                  {metric}
                </span>
              ))}
            </div>
            <span className="font-mono text-[11px] text-[#94A3B8]">
              {activeDomainConfig.paramsSummary}
            </span>
          </div>

          {/* Domain-Matched Presets */}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="pr-1 font-mono text-[11px] uppercase tracking-wider text-[#94A3B8]">
              Presets:
            </span>
            {activeDomainConfig.presets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setPrompt(p.prompt)}
                className="lab-btn-secondary px-3 py-1.5 text-[12px]"
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Prompt Input */}
          <div className="lab-subsurface flex flex-col gap-3 p-3.5 sm:flex-row">
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={2}
              placeholder="Describe desired molecular weight, LogP, motifs (pyridine, ester, thiophene), or safety constraints..."
              className="w-full resize-none bg-transparent p-2 font-mono text-[15px] text-[#F1F5F9] placeholder:text-[#94A3B8]/60 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleDesign}
              disabled={loading}
              className="lab-btn-primary inline-flex shrink-0 items-center justify-center gap-2 px-6 py-3 text-[15px] disabled:opacity-60"
            >
              <Sparkles className="h-5 w-5" />
              {loading ? "Designing..." : `Design ${activeDomainConfig.shortLabel}`}
            </button>
          </div>

          {feedback && (
            <div
              role={feedback.type === "error" ? "alert" : "status"}
              aria-live="polite"
              className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg px-4 py-2.5 text-[14px] ${
                feedback.type === "error"
                  ? "bg-[#FB7185]/10 text-[#FB7185]"
                  : "bg-[#10B981]/10 text-[#10B981]"
              }`}
            >
              <span>{feedback.text}</span>
              {feedback.type === "error" && !loading && (
                <button
                  type="button"
                  onClick={handleDesign}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#FB7185]/15 px-3 py-1 text-[12px] font-medium text-[#FB7185] hover:bg-[#FB7185]/25"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry
                </button>
              )}
            </div>
          )}

          {compareList.length > 0 && (
            <div className="mt-5">
              <CandidateCompare
                candidates={compareList}
                onRemove={(smiles) => setCompareList((prev) => prev.filter((m) => m.smiles !== smiles))}
                onClear={() => setCompareList([])}
              />
            </div>
          )}

          {/* Candidate Grid */}
          {loading ? (
            <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="lab-surface h-56 animate-pulse p-5">
                  <div className="h-5 w-2/3 rounded bg-[#17202B]" />
                  <div className="mt-5 grid grid-cols-3 gap-3">
                    <div className="h-10 rounded bg-[#17202B]" />
                    <div className="h-10 rounded bg-[#17202B]" />
                    <div className="h-10 rounded bg-[#17202B]" />
                  </div>
                  <div className="mt-5 h-9 rounded bg-[#17202B]" />
                </div>
              ))}
            </div>
          ) : candidates.length === 0 ? (
            <div className="mt-6 rounded-xl bg-[#0E151D] p-10 text-center">
              <p className="font-display text-lg font-medium text-[#F1F5F9]">No generated candidates</p>
              <p className="mt-1 text-[14px] text-[#94A3B8]">
                Adjust your prompt or domain and click Design to generate molecules.
              </p>
            </div>
          ) : (
            <>
              <div className="mt-5 flex items-center justify-between text-[12px] text-[#94A3B8]">
                <span>Click a card to preview in 3D, or use the scale icon to compare 2–3 candidates.</span>
                {compareList.length > 0 && (
                  <span className="inline-flex items-center gap-1 font-mono text-[#A78BFA]">
                    <Scale className="h-3.5 w-3.5" />
                    {compareList.length}/3 selected
                  </span>
                )}
              </div>
              <div className="mt-3 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {candidates.map((mol) => (
                  <MoleculeCard
                    key={mol.id}
                    molecule={mol}
                    isActivePreview={activeMol.smiles === mol.smiles}
                    isCompared={compareList.some((c) => c.smiles === mol.smiles)}
                    onSelect={(m) => selectCandidate(m, false)}
                    onPreview3D={(m) => selectCandidate(m, true)}
                    onToggleCompare={toggleCompare}
                    onSave={handleSaveToMongo}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* 4. Editorial 3 Simple Steps Strip */}
      <section className="gsap-reveal border-y border-slate-400/15 py-10">
        <div className="mb-8 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#F1F5F9] sm:text-3xl">
            From Prompt to Validated Candidate in 3 Steps
          </h2>
          <p className="text-[15px] text-[#94A3B8]">
            Unified workflow across four chemical domains.
          </p>
        </div>

        <div className="grid gap-8 divide-y divide-slate-400/15 lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          {STEPS.map((step, idx) => (
            <Link
              key={step.num}
              href={step.href}
              className={`group flex flex-col justify-between pt-6 lg:pt-0 ${
                idx > 0 ? "lg:pl-8" : ""
              }`}
            >
              <div>
                <span className={`font-mono text-4xl font-semibold tabular-nums ${step.accent}`}>
                  {step.num}
                </span>
                <h3 className="mt-3 font-display text-xl font-semibold text-[#F1F5F9] transition group-hover:text-[#10B981]">
                  {step.title}
                </h3>
                <p className="mt-2 text-[15px] leading-relaxed text-[#94A3B8]">{step.desc}</p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-medium text-[#94A3B8] group-hover:text-[#F1F5F9]">
                Open step
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* 5. Controlled Benchmark Summary & Platform Architecture */}
      <section className="gsap-reveal grid items-stretch gap-6 lg:grid-cols-12">
        <div className="flex flex-col justify-between space-y-5 border-t border-slate-400/15 pt-5 lg:col-span-5">
          <div>
            <div className="flex items-center gap-2 font-mono text-[12px] uppercase tracking-widest text-[#94A3B8]">
              <BarChart3 className="h-4 w-4 text-[#10B981]" />
              Controlled 3-Seed Benchmark
            </div>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#F1F5F9]">
              Model C Performance
            </h2>
            <p className="mt-2 text-[15px] leading-relaxed text-[#94A3B8]">
              Diversity-aware REINFORCE RL doubles unique scaffold output relative to QED-only RL while keeping high validity.
            </p>
          </div>

          <div className="divide-y divide-slate-400/15 border-y border-slate-400/15">
            <div className="flex items-baseline justify-between py-3.5">
              <span className="text-[14px] font-medium text-[#F1F5F9]">Chemical Validity</span>
              <span className="font-mono text-2xl font-semibold tabular-nums text-[#60A5FA]">92.3%</span>
            </div>
            <div className="flex items-baseline justify-between py-3.5">
              <span className="text-[14px] font-medium text-[#F1F5F9]">Unique Scaffolds</span>
              <span className="font-mono text-2xl font-semibold tabular-nums text-[#22D3EE]">84.7</span>
            </div>
            <div className="flex items-baseline justify-between py-3.5">
              <span className="text-[14px] font-medium text-[#F1F5F9]">Mean QED Score</span>
              <span className="font-mono text-2xl font-semibold tabular-nums text-[#A78BFA]">0.834</span>
            </div>
          </div>

          <div>
            <Link
              href="/benchmark"
              className="lab-btn-secondary inline-flex items-center gap-2 px-6 py-3 text-[15px]"
            >
              View Full Benchmark
              <ArrowRight className="h-4 w-4 text-[#10B981]" />
            </Link>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
          <SpotlightCard className="p-6 sm:row-span-2" spotlightColor="rgba(16, 185, 129, 0.12)">
            <div>
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-lg bg-[#10B981]/15 text-[#10B981]">
                <Atom className="h-6 w-6" />
              </div>
              <h3 className="mt-5 font-display text-xl font-semibold text-[#F1F5F9]">
                Multi-Domain RL Generation
              </h3>
              <p className="mt-2.5 text-[15px] leading-relaxed text-[#94A3B8]">
                Autoregressive SMILES GRUs fine-tuned with REINFORCE policy gradients for Drug-Like, Green Solvent, Organic Dye, and Fragrance objectives.
              </p>
            </div>
            <a
              href="#prompt-designer"
              className="mt-6 inline-flex items-center gap-1.5 text-[14px] font-medium text-[#10B981]"
            >
              Launch Designer
              <ArrowRight className="h-4 w-4" />
            </a>
          </SpotlightCard>

          <SpotlightCard className="p-5" spotlightColor="rgba(96, 165, 250, 0.12)">
            <div className="flex items-start gap-4">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#60A5FA]/15 text-[#60A5FA]">
                <FlaskConical className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-semibold text-[#F1F5F9]">
                  RDKit &amp; Safety Screening
                </h3>
                <p className="mt-1 text-[14px] text-[#94A3B8]">
                  In-browser descriptor scoring, toxicity probability, and defensive SMARTS alerts.
                </p>
              </div>
            </div>
          </SpotlightCard>

          <SpotlightCard className="p-5" spotlightColor="rgba(167, 139, 250, 0.12)">
            <div className="flex items-start gap-4">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#A78BFA]/15 text-[#A78BFA]">
                <Box className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-lg font-semibold text-[#F1F5F9]">
                  Interactive 3D Conformers
                </h3>
                <p className="mt-1 text-[14px] text-[#94A3B8]">
                  Synchronized Three.js geometry with clickable atom inspection.
                </p>
              </div>
            </div>
          </SpotlightCard>
        </div>
      </section>

      {/* 6. Editorial Closing CTA */}
      <section className="gsap-reveal lab-canvas-grid flex flex-wrap items-center justify-between gap-6 rounded-xl border border-slate-400/15 bg-[#111821] px-8 py-10">
        <div className="max-w-2xl space-y-2">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#F1F5F9] sm:text-3xl">
            Ready to Curate Your Molecular Workspace?
          </h2>
          <p className="text-[15px] text-[#94A3B8]">
            Filter candidates by model, export CSV datasets, and persist leads in MongoDB Atlas.
          </p>
        </div>
        <Link
          href="/workspace"
          className="lab-btn-primary inline-flex items-center gap-2.5 px-7 py-3 text-[15px]"
        >
          Open Workspace
          <ArrowRight className="h-5 w-5" />
        </Link>
      </section>
    </div>
  );
}
