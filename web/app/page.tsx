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
  ChevronRight,
  Cpu,
  FlaskConical,
  ShieldCheck,
  Sparkles,
  Star,
  Wand2,
} from "lucide-react";
import MoleculeCard from "@/components/MoleculeCard";
import VantaMolecularBg from "@/components/VantaMolecularBg";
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
    num: "1",
    title: "Design a Molecule",
    desc: "Use our AI-powered prompt designer to generate novel drug-like candidates.",
    href: "#prompt-designer",
  },
  {
    num: "2",
    title: "Explore & Analyze",
    desc: "View ADMET properties, ClinTox safety scores, and drug-likeness.",
    href: "/workspace",
  },
  {
    num: "3",
    title: "Discover Possibilities",
    desc: "Inspect 3D conformers and save top leads to your research workspace.",
    href: "/inspector",
  },
];

const FEATURES = [
  {
    title: "AI-Powered Generation",
    desc: "Create molecules with 100k MOSES GRU + REINFORCE diversity RL.",
    icon: Atom,
    accent: "text-[#43C6D9] bg-[#43C6D9]/15",
    href: "#prompt-designer",
  },
  {
    title: "Comprehensive Analysis",
    desc: "Check QED, SA Score, ClinTox safety, and 3-seed benchmarks.",
    icon: BarChart3,
    accent: "text-[#2EE59D] bg-emerald-500/15",
    href: "/benchmark",
  },
  {
    title: "Interactive 3D Visualization",
    desc: "Explore molecular conformers and atom coordinates in real-time 3D.",
    icon: Box,
    accent: "text-[#A78BFA] bg-[#A78BFA]/15",
    href: "/inspector",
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
        y: 22,
        opacity: 0,
        duration: 0.7,
        stagger: 0.09,
        ease: "power3.out",
      });

      gsap.utils.toArray<HTMLElement>(".gsap-reveal").forEach((el) => {
        gsap.from(el, {
          y: 26,
          opacity: 0,
          duration: 0.65,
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
    { label: "QED Score", val: activeMol.qed.toFixed(3), cls: "text-[#A78BFA]", dot: "bg-[#A78BFA]" },
    { label: "SA Score", val: activeMol.saScore.toFixed(2), cls: "text-[#43C6D9]", dot: "bg-[#43C6D9]" },
    { label: "Mol Weight", val: `${activeMol.mw.toFixed(1)} Da`, cls: "text-[#4C9BE8]", dot: "bg-[#4C9BE8]" },
    { label: "LogP", val: activeMol.logp.toFixed(2), cls: "text-[#E6B85C]", dot: "bg-[#E6B85C]" },
    {
      label: "ClinTox Non-Tox",
      val: `${nonToxPct}%`,
      cls: nonToxPct >= 70 ? "text-[#2EE59D]" : nonToxPct >= 55 ? "text-[#E6B85C]" : "text-rose-400",
      dot: nonToxPct >= 70 ? "bg-[#2EE59D]" : nonToxPct >= 55 ? "bg-[#E6B85C]" : "bg-rose-400",
    },
    { label: "TPSA", val: `${activeMol.tpsa.toFixed(1)} Å²`, cls: "text-[#4C9BE8]", dot: "bg-[#4C9BE8]" },
    { label: "HBD / HBA", val: `${activeMol.hbd} / ${activeMol.hba}`, cls: "text-[#43C6D9]", dot: "bg-[#43C6D9]" },
    { label: "Solubility (logS)", val: activeMol.solubilityLogS.toFixed(2), cls: "text-[#A78BFA]", dot: "bg-[#A78BFA]" },
    {
      label: "Boiling / Melting",
      val: `${activeMol.boilingPointC}° / ${activeMol.meltingPointC}°C`,
      cls: "text-[#E6B85C]",
      dot: "bg-[#E6B85C]",
    },
    {
      label: "PAINS / Brenk",
      val: `${activeAlerts} alerts`,
      cls: activeAlerts === 0 ? "text-[#EDF7F4]" : "text-rose-400",
      dot: activeAlerts === 0 ? "bg-[#9CB8B0]" : "bg-rose-400",
    },
  ];

  return (
    <div ref={pageRootRef} className="w-full space-y-14 pb-14">
      {/* 1. Hero Section */}
      <section className="lab-hex-bg relative overflow-hidden rounded-2xl px-4 py-8 sm:px-8 lg:py-12">
        <VantaMolecularBg />
        <div className="relative z-10 grid items-center gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-6">
            <span className="gsap-hero-stagger inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-[#0A1B19]/90 px-4 py-1.5 text-[14px] font-medium text-[#2EE59D]">
              <Sparkles className="h-4 w-4" />
              Next-Gen Molecular Design
            </span>

            <h1 className="gsap-hero-stagger text-4xl font-bold leading-[1.08] tracking-tight text-[#EDF7F4] sm:text-5xl xl:text-[56px]">
              Design. Explore.
              <span className="block text-[#2EE59D]">Discover.</span>
            </h1>

            <p className="gsap-hero-stagger max-w-xl text-base leading-relaxed text-[#9CB8B0] sm:text-lg">
              Harness the power of AI to design, analyze and explore molecules like never before.
            </p>

            <div className="gsap-hero-stagger flex flex-wrap items-center gap-3.5 pt-1">
              <a
                href="#prompt-designer"
                className="lab-btn-primary inline-flex items-center gap-2.5 px-7 py-3.5 text-[16px]"
              >
                Start Designing
                <ArrowRight className="h-5 w-5" />
              </a>
              <Link
                href={`/inspector?smiles=${encodeURIComponent(activeMol.smiles)}`}
                className="lab-btn-secondary inline-flex items-center gap-2.5 px-6 py-3.5 text-[16px]"
              >
                <Cpu className="h-5 w-5 text-[#2EE59D]" />
                Inspect in 3D
              </Link>
            </div>
          </div>

          {/* Stylized Orbital 3D Molecule Visual */}
          <div className="relative flex items-center justify-center lg:col-span-6">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute h-72 w-72 rounded-full bg-emerald-500/15 blur-3xl sm:h-96 sm:w-96"
            />
            <div className="animate-float-slow relative w-full max-w-[460px]">
              <svg
                viewBox="0 0 460 300"
                className="h-auto w-full drop-shadow-[0_18px_36px_rgba(0,0,0,0.65)]"
                role="img"
                aria-label="3D molecular orbital illustration"
              >
                <defs>
                  <radialGradient id="sphereC" cx="35%" cy="30%" r="70%">
                    <stop offset="0%" stopColor="#94a3b8" />
                    <stop offset="55%" stopColor="#475569" />
                    <stop offset="100%" stopColor="#1e293b" />
                  </radialGradient>
                  <radialGradient id="sphereN" cx="35%" cy="30%" r="70%">
                    <stop offset="0%" stopColor="#93c5fd" />
                    <stop offset="55%" stopColor="#3b82f6" />
                    <stop offset="100%" stopColor="#1d4ed8" />
                  </radialGradient>
                  <radialGradient id="sphereO" cx="35%" cy="30%" r="70%">
                    <stop offset="0%" stopColor="#fca5a5" />
                    <stop offset="55%" stopColor="#ef4444" />
                    <stop offset="100%" stopColor="#b91c1c" />
                  </radialGradient>
                  <radialGradient id="sphereH" cx="35%" cy="30%" r="70%">
                    <stop offset="0%" stopColor="#ffffff" />
                    <stop offset="65%" stopColor="#cbd5e1" />
                    <stop offset="100%" stopColor="#64748b" />
                  </radialGradient>
                </defs>

                {/* Orbital Rings */}
                <ellipse
                  cx="230"
                  cy="160"
                  rx="205"
                  ry="68"
                  transform="rotate(-14 230 160)"
                  fill="none"
                  stroke="#2ee59d"
                  strokeOpacity="0.32"
                  strokeWidth="1.5"
                />
                <ellipse
                  cx="230"
                  cy="155"
                  rx="170"
                  ry="48"
                  transform="rotate(10 230 155)"
                  fill="none"
                  stroke="#43c6d9"
                  strokeOpacity="0.22"
                  strokeWidth="1.2"
                />

                {/* Bonds */}
                <g stroke="#e2e8f0" strokeWidth="6.5" strokeLinecap="round">
                  <line x1="110" y1="150" x2="155" y2="115" />
                  <line x1="155" y1="115" x2="210" y2="130" />
                  <line x1="210" y1="130" x2="210" y2="185" />
                  <line x1="210" y1="185" x2="155" y2="205" />
                  <line x1="155" y1="205" x2="110" y2="150" />
                  <line x1="210" y1="130" x2="268" y2="105" />
                  <line x1="268" y1="105" x2="318" y2="140" />
                  <line x1="318" y1="140" x2="275" y2="195" />
                  <line x1="275" y1="195" x2="210" y2="185" />
                  <line x1="318" y1="140" x2="375" y2="135" />
                  <line x1="268" y1="105" x2="278" y2="55" />
                  <line x1="155" y1="115" x2="142" y2="68" />
                  <line x1="110" y1="150" x2="64" y2="155" />
                  <line x1="375" y1="135" x2="405" y2="95" />
                </g>

                {/* Atom Spheres */}
                <circle cx="110" cy="150" r="17" fill="url(#sphereC)" />
                <circle cx="155" cy="115" r="18" fill="url(#sphereC)" />
                <circle cx="210" cy="130" r="18" fill="url(#sphereN)" />
                <circle cx="210" cy="185" r="17" fill="url(#sphereC)" />
                <circle cx="155" cy="205" r="16" fill="url(#sphereC)" />
                <circle cx="268" cy="105" r="18" fill="url(#sphereC)" />
                <circle cx="318" cy="140" r="18" fill="url(#sphereN)" />
                <circle cx="275" cy="195" r="17" fill="url(#sphereO)" />
                <circle cx="375" cy="135" r="16" fill="url(#sphereC)" />

                {/* Terminal Oxygen & Hydrogen Atoms */}
                <circle cx="64" cy="155" r="13" fill="url(#sphereO)" />
                <circle cx="278" cy="55" r="12" fill="url(#sphereH)" />
                <circle cx="142" cy="68" r="12" fill="url(#sphereH)" />
                <circle cx="405" cy="95" r="12" fill="url(#sphereH)" />
              </svg>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Quick Stats + Interactive 3D Molecular Viewer */}
      <section ref={viewerSectionRef} className="gsap-reveal grid items-stretch gap-6 lg:grid-cols-12">
        <div className="lab-surface flex flex-col justify-between p-6 lg:col-span-5">
          <div>
            <div className="flex items-center gap-2.5 text-lg font-semibold text-[#EDF7F4]">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 text-[#2EE59D]">
                <BarChart3 className="h-5 w-5" />
              </div>
              Quick Stats
            </div>

            <div className="mt-5 grid grid-cols-3 gap-3.5">
              <div className="lab-subsurface p-4 text-center">
                <FlaskConical className="mx-auto h-6 w-6 text-[#43C6D9]" />
                <div className="mt-2.5 font-mono text-2xl font-bold tabular-nums text-[#EDF7F4]">
                  92.3%
                </div>
                <div className="mt-1 text-[14px] text-[#9CB8B0]">Validity</div>
              </div>
              <div className="lab-subsurface p-4 text-center">
                <Box className="mx-auto h-6 w-6 text-[#A78BFA]" />
                <div className="mt-2.5 font-mono text-2xl font-bold tabular-nums text-[#EDF7F4]">
                  84.7
                </div>
                <div className="mt-1 text-[14px] text-[#9CB8B0]">Scaffolds</div>
              </div>
              <div className="lab-subsurface p-4 text-center">
                <Star className="mx-auto h-6 w-6 text-[#E6B85C]" />
                <div className="mt-2.5 font-mono text-2xl font-bold tabular-nums text-[#EDF7F4]">
                  0.834
                </div>
                <div className="mt-1 text-[14px] text-[#9CB8B0]">Avg QED</div>
              </div>
            </div>

            <div className="lab-subsurface mt-4 flex items-center gap-2.5 px-4 py-3 text-[14px] text-[#EDF7F4]">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-[#2EE59D]" />
              <span>Model C · MOSES 100k 3-Seed Mean</span>
            </div>
          </div>

          {/* Quick Switch Molecules */}
          <div className="mt-5 border-t border-emerald-400/15 pt-4">
            <div className="mb-2.5 text-[14px] font-medium text-[#9CB8B0]">
              Quick Switch Active Conformer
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
                    className={`min-h-[40px] rounded-full px-4 py-1.5 text-[14px] font-medium transition ${
                      selected
                        ? "bg-emerald-500/20 text-[#2EE59D] ring-1 ring-emerald-400/50"
                        : "bg-[#0C1F1C] text-[#9CB8B0] ring-1 ring-emerald-400/15 hover:text-[#EDF7F4]"
                    }`}
                  >
                    {m.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          <VoxelMolecule3D
            smiles={activeMol.smiles}
            height={390}
            title={`3D Molecular Viewer — ${activeMol.name}`}
          />
        </div>
      </section>

      {/* 3. Get Started in 3 Simple Steps */}
      <section className="lab-surface gsap-reveal p-6 sm:p-8">
        <div className="mb-7 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-2xl font-bold tracking-tight text-[#EDF7F4] sm:text-3xl">
            Get Started in <span className="text-[#2EE59D]">3 Simple Steps</span>
          </h2>
          <p className="text-[15px] text-[#9CB8B0]">
            From idea to insight, in just a few clicks.
          </p>
        </div>

        <div className="grid items-center gap-4 lg:grid-cols-[1fr_auto_1fr_auto_1fr]">
          {STEPS.map((step, idx) => (
            <React.Fragment key={step.num}>
              <Link
                href={step.href}
                className="lab-subsurface group flex items-center gap-5 p-5 transition hover:border-emerald-400/40 hover:-translate-y-0.5"
              >
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#3df0a8] to-[#14b8a6] text-2xl font-bold text-[#031f16] shadow-[0_0_24px_rgba(46,229,157,0.35)]">
                  {step.num}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-semibold text-[#EDF7F4]">{step.title}</h3>
                  <p className="mt-1 text-[14px] leading-snug text-[#9CB8B0]">{step.desc}</p>
                </div>
                <ArrowRight className="h-5 w-5 shrink-0 text-[#2EE59D] transition group-hover:translate-x-1" />
              </Link>
              {idx < STEPS.length - 1 && (
                <ChevronRight
                  aria-hidden="true"
                  className="hidden h-7 w-7 text-emerald-400/45 lg:block"
                />
              )}
            </React.Fragment>
          ))}
        </div>
      </section>

      {/* 4. Dedicated Feature Showcase */}
      <section className="gsap-reveal grid items-center gap-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-[#0A1B19] px-3.5 py-1 text-[14px] font-medium text-[#2EE59D]">
            Powerful Features
          </span>
          <h2 className="text-3xl font-bold leading-tight tracking-tight text-[#EDF7F4] sm:text-4xl">
            Smarter Tools.
            <span className="block text-[#2EE59D]">Deeper Insights.</span>
          </h2>
          <p className="text-[16px] leading-relaxed text-[#9CB8B0]">
            From AI-driven generation to comprehensive ADMET analysis, MoleculePilot gives you the
            tools to innovate with confidence.
          </p>
          <div className="pt-1">
            <Link
              href="/benchmark"
              className="lab-btn-primary inline-flex items-center gap-2 px-6 py-3 text-[15px]"
            >
              Explore Benchmarks
              <ArrowRight className="h-5 w-5" />
            </Link>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3 lg:col-span-7">
          {FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <Link
                key={feat.title}
                href={feat.href}
                className="lab-surface group flex flex-col justify-between p-6 transition hover:border-emerald-400/45 hover:-translate-y-0.5"
              >
                <div>
                  <div className={`inline-flex h-12 w-12 items-center justify-center rounded-xl ${feat.accent}`}>
                    <Icon className="h-6 w-6" />
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-[#EDF7F4]">{feat.title}</h3>
                  <p className="mt-2 text-[14px] leading-relaxed text-[#9CB8B0]">{feat.desc}</p>
                </div>
                <div className="mt-5 inline-flex items-center gap-1.5 text-[14px] font-medium text-[#2EE59D]">
                  Open
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 5. Interactive Prompt-Guided Molecular Designer & Active Attributes */}
      <section id="prompt-designer" className="scroll-mt-24 space-y-6">
        <div className="lab-surface p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-[#2EE59D]">
                <Wand2 className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-[#EDF7F4]">
                  Prompt-Guided Molecular Designer
                </h2>
                <p className="text-[14px] text-[#9CB8B0]">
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
                  className="lab-btn-secondary px-4 py-2 text-[14px]"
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
              className="w-full resize-none bg-transparent p-2 font-mono text-[15px] text-[#EDF7F4] placeholder:text-[#9CB8B0]/60 focus:outline-none"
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
              className={`mt-4 rounded-xl px-4 py-2.5 text-[15px] ${
                feedback.type === "error"
                  ? "bg-rose-500/10 text-rose-400"
                  : "bg-[#0C1F1C] text-[#2EE59D]"
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {candidates.map((mol) => (
              <MoleculeCard
                key={mol.id}
                molecule={mol}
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
        </div>

        {/* Active Molecule Scientific Data Grid */}
        <div className="lab-surface p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-emerald-400/15 pb-4">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-6 w-6 text-[#2EE59D]" />
              <div>
                <h2 className="text-xl font-semibold text-[#EDF7F4]">
                  Active Molecule Attributes — {activeMol.name}
                </h2>
                <code className="font-mono text-[14px] text-[#43C6D9]">{activeMol.smiles}</code>
              </div>
            </div>
            <span className="rounded-full bg-[#0C1F1C] px-4 py-1.5 font-mono text-[14px] font-medium text-[#A78BFA] ring-1 ring-emerald-400/20">
              {activeMol.model}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {attributeTiles.map((item) => (
              <div key={item.label} className="lab-subsurface p-4">
                <div className="flex items-center gap-2 text-[14px] text-[#9CB8B0]">
                  <span className={`h-2 w-2 rounded-full ${item.dot}`} />
                  {item.label}
                </div>
                <div className={`mt-1.5 font-mono text-lg font-semibold tabular-nums ${item.cls}`}>
                  {item.val}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Accelerate Your Molecular Discovery CTA */}
      <section className="lab-surface lab-hex-bg gsap-reveal relative overflow-hidden px-6 py-12 text-center sm:px-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-16 top-1/2 h-56 w-56 -translate-y-1/2 rounded-full bg-emerald-500/15 blur-3xl"
        />
        <div className="relative mx-auto max-w-2xl space-y-4">
          <h2 className="text-3xl font-bold tracking-tight text-[#EDF7F4] sm:text-4xl">
            Accelerate Your <span className="text-[#2EE59D]">Molecular Discovery</span>
          </h2>
          <p className="text-[16px] text-[#9CB8B0]">
            Join a new era of AI-powered drug design, 3D conformer inspection, and molecular research.
          </p>
          <div className="pt-2">
            <Link
              href="/workspace"
              className="lab-btn-primary inline-flex items-center gap-2.5 px-8 py-3.5 text-[16px]"
            >
              Get Started Today
              <ArrowRight className="h-5 w-5" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
