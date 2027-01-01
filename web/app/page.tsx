"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  ArrowRight,
  Atom,
  BarChart3,
  Box,
  CheckCircle2,
  Cpu,
  FlaskConical,
  ShieldCheck,
  Sparkles,
  Wand2,
} from "lucide-react";
import InteractiveBohrAtom from "@/components/InteractiveBohrAtom";
import MoleculeCard from "@/components/MoleculeCard";
import SpotlightCard from "@/components/SpotlightCard";
import VoxelMolecule3D from "@/components/VoxelMolecule3D";
import { CURATED_MOLECULES, type MoleculeEntry } from "@/lib/molecules";

const PRESETS = [
  {
    label: "Oral CNS Lead",
    prompt: "Design a small oral CNS drug-like molecule, MW under 350, LogP between 1 and 3, safe no alerts",
  },
  {
    label: "Pyridine Sulfonamide",
    prompt: "Design a pyridine sulfonamide lead with high QED, safe no alerts, easy to synthesize",
  },
  {
    label: "Fluoro-Morpholine",
    prompt: "Design a soluble fluorinated morpholine amide for CNS with low SA score",
  },
  {
    label: "Aspirin Core",
    prompt: "Design a small oral soluble molecule inspired by aspirin with zero PAINS alerts",
  },
];

const STEPS = [
  {
    num: "01",
    title: "Design a Molecule",
    desc: "Specify target scaffolds, QED, MW, or LogP bounds in natural language.",
    href: "#prompt-designer",
    accent: "text-[#10B981]",
  },
  {
    num: "02",
    title: "Explore & Analyze",
    desc: "Evaluate ADMET descriptors, SA score, and ClinTox safety probabilities.",
    href: "/workspace",
    accent: "text-[#22D3EE]",
  },
  {
    num: "03",
    title: "Inspect in 3D",
    desc: "Rotate 3D conformers, inspect atom coordinates, and persist top leads.",
    href: "/inspector",
    accent: "text-[#A78BFA]",
  },
];

export default function HomePage() {
  const [prompt, setPrompt] = useState(PRESETS[1].prompt);
  const [activeMol, setActiveMol] = useState<MoleculeEntry>(CURATED_MOLECULES[0]);
  const [candidates, setCandidates] = useState<(MoleculeEntry & { promptFit?: number })[]>(
    CURATED_MOLECULES.slice(0, 6).map((m) => ({ ...m, promptFit: 0.94 }))
  );
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const viewerSectionRef = useRef<HTMLDivElement | null>(null);
  const pageRootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      gsap.from(".gsap-hero-stagger", {
        y: 20,
        opacity: 0,
        duration: 0.65,
        stagger: 0.08,
        ease: "power3.out",
      });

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

  const handleDesign = async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/design", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      if (!res.ok) {
        throw new Error(`Design request failed (${res.status})`);
      }
      const data = await res.json();
      if (Array.isArray(data.candidates) && data.candidates.length > 0) {
        setCandidates(data.candidates.slice(0, 6));
        setActiveMol(data.candidates[0]);
        if (data.source === "curated_fallback") {
          setFeedback({
            type: "error",
            text: `Fallback mode (${data.fallbackReason || "server unreachable"}). Click Design Candidates again once Render is awake.`,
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

  const attributeTiles = [
    { label: "QED Score", val: activeMol.qed.toFixed(3), cls: "text-[#A78BFA]" },
    { label: "SA Score", val: activeMol.saScore.toFixed(2), cls: "text-[#22D3EE]" },
    { label: "Mol Weight", val: `${activeMol.mw.toFixed(1)} Da`, cls: "text-[#60A5FA]" },
    { label: "LogP", val: activeMol.logp.toFixed(2), cls: "text-[#F59E0B]" },
    {
      label: "ClinTox Non-Tox",
      val: `${nonToxPct}%`,
      cls: nonToxPct >= 70 ? "text-[#10B981]" : nonToxPct >= 55 ? "text-[#F59E0B]" : "text-[#FB7185]",
    },
    { label: "TPSA", val: `${activeMol.tpsa.toFixed(1)} Å²`, cls: "text-[#60A5FA]" },
    { label: "HBD / HBA", val: `${activeMol.hbd} / ${activeMol.hba}`, cls: "text-[#22D3EE]" },
    { label: "Solubility (logS)", val: activeMol.solubilityLogS.toFixed(2), cls: "text-[#A78BFA]" },
    {
      label: "Boiling / Melting",
      val: `${activeMol.boilingPointC}° / ${activeMol.meltingPointC}°C`,
      cls: "text-[#F59E0B]",
    },
    {
      label: "PAINS / Brenk",
      val: `${activeAlerts} alerts`,
      cls: activeAlerts === 0 ? "text-[#F1F5F9]" : "text-[#FB7185]",
    },
  ];

  return (
    <div ref={pageRootRef} className="w-full space-y-16 pb-16">
      {/* 1. Asymmetric 7/5 Editorial Hero with Fine Scientific Grid */}
      <section className="lab-canvas-grid relative overflow-hidden rounded-xl border border-slate-400/15 bg-[#0D131A] px-6 py-10 sm:px-10 lg:py-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#10B981]/10 blur-3xl"
        />
        <div className="relative z-10 grid items-center gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="gsap-hero-stagger inline-flex items-center gap-2.5 font-mono text-[13px] uppercase tracking-widest text-[#22D3EE]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              MOSES 100k · REINFORCE Diversity RL · RDKit
            </div>

            <h1 className="gsap-hero-stagger font-display text-4xl font-bold leading-[1.06] tracking-tight text-[#F1F5F9] sm:text-5xl xl:text-[60px]">
              Design. Explore.
              <span className="block text-[#10B981]">Discover.</span>
            </h1>

            <p className="gsap-hero-stagger max-w-2xl text-base leading-relaxed text-[#94A3B8] sm:text-lg">
              Computational molecular discovery powered by a trained SMILES GRU generator,
              diversity-aware reinforcement learning, and real-time 3D conformer inspection.
            </p>

            <div className="gsap-hero-stagger flex flex-wrap items-center gap-3.5 pt-2">
              <a
                href="#prompt-designer"
                className="lab-btn-primary inline-flex items-center gap-2.5 px-7 py-3 text-[15px]"
              >
                Start Designing
                <ArrowRight className="h-5 w-5" />
              </a>
              <Link
                href={`/inspector?smiles=${encodeURIComponent(activeMol.smiles)}`}
                className="lab-btn-secondary inline-flex items-center gap-2.5 px-6 py-3 text-[15px]"
              >
                <Cpu className="h-5 w-5 text-[#22D3EE]" />
                Inspect in 3D
              </Link>
            </div>
          </div>

          <div className="relative flex items-center justify-center lg:col-span-5">
            <InteractiveBohrAtom />
          </div>
        </div>
      </section>

      {/* 2. Asymmetric 4/8 Workbench Band: Unboxed Editorial Metrics + 3D Viewer */}
      <section ref={viewerSectionRef} className="gsap-reveal grid items-start gap-8 lg:grid-cols-12">
        <div className="flex flex-col justify-between space-y-6 border-t border-slate-400/15 pt-5 lg:col-span-4">
          <div>
            <div className="flex items-center gap-2 font-mono text-[12px] uppercase tracking-widest text-[#94A3B8]">
              <BarChart3 className="h-4 w-4 text-[#10B981]" />
              Controlled 3-Seed Benchmark
            </div>
            <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
              Model C Performance
            </h2>
          </div>

          <div className="divide-y divide-slate-400/15 border-y border-slate-400/15">
            <div className="flex items-baseline justify-between py-4">
              <div>
                <div className="text-[14px] font-medium text-[#F1F5F9]">Chemical Validity</div>
                <div className="text-[13px] text-[#94A3B8]">RDKit sanitization pass</div>
              </div>
              <div className="font-mono text-3xl font-semibold tabular-nums text-[#60A5FA]">
                92.3%
              </div>
            </div>
            <div className="flex items-baseline justify-between py-4">
              <div>
                <div className="text-[14px] font-medium text-[#F1F5F9]">Unique Scaffolds</div>
                <div className="text-[13px] text-[#94A3B8]">2× Model B structural diversity</div>
              </div>
              <div className="font-mono text-3xl font-semibold tabular-nums text-[#22D3EE]">
                84.7
              </div>
            </div>
            <div className="flex items-baseline justify-between py-4">
              <div>
                <div className="text-[14px] font-medium text-[#F1F5F9]">Mean QED Score</div>
                <div className="text-[13px] text-[#94A3B8]">Quantitative drug-likeness</div>
              </div>
              <div className="font-mono text-3xl font-semibold tabular-nums text-[#A78BFA]">
                0.834
              </div>
            </div>
          </div>

          <div>
            <div className="mb-2.5 flex items-center justify-between text-[13px] text-[#94A3B8]">
              <span>Switch 3D Conformer</span>
              <span className="inline-flex items-center gap-1 text-[#10B981]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Live Three.js
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {CURATED_MOLECULES.slice(0, 5).map((m) => {
                const selected = activeMol.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setActiveMol(m)}
                    className={`min-h-[38px] rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition ${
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
        </div>

        <div className="lg:col-span-8">
          <VoxelMolecule3D
            smiles={activeMol.smiles}
            height={440}
            title={`3D Molecular Viewer — ${activeMol.name}`}
          />
        </div>
      </section>

      {/* 3. Editorial 3 Simple Steps Strip (No repetitive cards) */}
      <section className="gsap-reveal border-y border-slate-400/15 py-10">
        <div className="mb-8 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#F1F5F9] sm:text-3xl">
            From Prompt to Validated Lead in 3 Steps
          </h2>
          <p className="text-[15px] text-[#94A3B8]">
            End-to-end generative chemistry workflow.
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
                <h3 className="mt-3 font-display text-xl font-semibold text-[#F1F5F9] group-hover:text-[#10B981] transition">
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

      {/* 4. Asymmetric Bento Feature Showcase */}
      <section className="gsap-reveal grid items-stretch gap-6 lg:grid-cols-12">
        <div className="flex flex-col justify-between space-y-5 lg:col-span-5">
          <div className="space-y-4">
            <span className="font-mono text-[12px] uppercase tracking-widest text-[#A78BFA]">
              Platform Architecture
            </span>
            <h2 className="font-display text-3xl font-bold leading-tight tracking-tight text-[#F1F5F9] sm:text-4xl">
              Smarter Tools.
              <span className="block text-[#22D3EE]">Deeper Insights.</span>
            </h2>
            <p className="text-[16px] leading-relaxed text-[#94A3B8]">
              Compare baseline GRU, QED-only RL, and Diversity-aware RL side by side with full
              ClinTox and MedChem alert filtering.
            </p>
          </div>
          <div>
            <Link
              href="/benchmark"
              className="lab-btn-secondary inline-flex items-center gap-2 px-6 py-3 text-[15px]"
            >
              View 3-Seed Benchmark
              <ArrowRight className="h-5 w-5 text-[#10B981]" />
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
                AI-Powered Generation
              </h3>
              <p className="mt-2.5 text-[15px] leading-relaxed text-[#94A3B8]">
                Autoregressive SMILES GRU trained on 100k MOSES structures and tuned with
                REINFORCE policy gradients to balance drug-likeness and scaffold novelty.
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
                  ADMET &amp; ClinTox Scoring
                </h3>
                <p className="mt-1 text-[14px] text-[#94A3B8]">
                  Calibrated toxicity probability, SA score, and PAINS/Brenk checks.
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
                  Inspect 3D bond geometry and click individual atom spheres in Three.js.
                </p>
              </div>
            </div>
          </SpotlightCard>
        </div>
      </section>

      {/* 5. Prompt-Guided Molecular Designer & Active Molecule Readout */}
      <section id="prompt-designer" className="scroll-mt-24 space-y-8">
        <div className="lab-surface p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#17202B] text-[#10B981]">
                <Wand2 className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-semibold tracking-tight text-[#F1F5F9]">
                  Prompt-Guided Molecular Designer
                </h2>
                <p className="text-[14px] text-[#94A3B8]">
                  Specify target scaffolds, physicochemical bounds, or safety constraints.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setPrompt(p.prompt)}
                  className="lab-btn-secondary px-3.5 py-2 text-[13px]"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="lab-subsurface flex flex-col gap-3 p-3.5 sm:flex-row">
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={2}
              placeholder="Describe desired molecular weight, LogP, motifs (pyridine, morpholine), or safety constraints..."
              className="w-full resize-none bg-transparent p-2 font-mono text-[15px] text-[#F1F5F9] placeholder:text-[#94A3B8]/60 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleDesign}
              disabled={loading}
              className="lab-btn-primary inline-flex shrink-0 items-center justify-center gap-2 px-6 py-3 text-[15px] disabled:opacity-60"
            >
              <Sparkles className="h-5 w-5" />
              {loading ? "Designing..." : "Design Candidates"}
            </button>
          </div>

          {feedback && (
            <div
              role={feedback.type === "error" ? "alert" : "status"}
              aria-live="polite"
              className={`mt-4 rounded-lg px-4 py-2.5 text-[14px] ${
                feedback.type === "error"
                  ? "bg-[#FB7185]/10 text-[#FB7185]"
                  : "bg-[#10B981]/10 text-[#10B981]"
              }`}
            >
              {feedback.text}
            </div>
          )}

          {loading ? (
            <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="lab-surface h-64 animate-pulse p-5">
                  <div className="h-5 w-2/3 rounded bg-[#17202B]" />
                  <div className="mt-4 h-10 rounded bg-[#17202B]" />
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div className="h-12 rounded bg-[#17202B]" />
                    <div className="h-12 rounded bg-[#17202B]" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {candidates.map((mol) => (
                <MoleculeCard
                  key={mol.id}
                  molecule={mol}
                  isActivePreview={activeMol.smiles === mol.smiles}
                  onPreview3D={(m) => {
                    setActiveMol(m);
                    const reduced =
                      typeof window !== "undefined" &&
                      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                    viewerSectionRef.current?.scrollIntoView({
                      behavior: reduced ? "auto" : "smooth",
                      block: "nearest",
                    });
                  }}
                  onSave={handleSaveToMongo}
                />
              ))}
            </div>
          )}
        </div>

        {/* Unboxed Hairline Scientific Attribute Readout */}
        <div className="lab-surface p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-400/15 pb-4">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-6 w-6 text-[#10B981]" />
              <div>
                <h2 className="font-display text-xl font-semibold text-[#F1F5F9]">
                  Active Molecule Attributes — {activeMol.name}
                </h2>
                <code className="font-mono text-[13px] text-[#22D3EE]">{activeMol.smiles}</code>
              </div>
            </div>
            <span className="rounded-md bg-[#17202B] px-3.5 py-1.5 font-mono text-[13px] font-medium text-[#A78BFA] ring-1 ring-slate-400/15">
              {activeMol.model}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-400/15 bg-slate-400/15 sm:grid-cols-3 lg:grid-cols-5">
            {attributeTiles.map((item) => (
              <div key={item.label} className="bg-[#111821] p-4">
                <div className="text-[13px] text-[#94A3B8]">{item.label}</div>
                <div className={`mt-1.5 font-mono text-lg font-semibold tabular-nums ${item.cls}`}>
                  {item.val}
                </div>
              </div>
            ))}
          </div>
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
