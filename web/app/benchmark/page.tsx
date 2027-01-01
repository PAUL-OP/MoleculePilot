import React from "react";
import { AlertCircle, BarChart3, BookOpen, GitCompare } from "lucide-react";
import { BENCHMARK_SUMMARY } from "@/lib/molecules";

const MODEL_PROFILES = [
  {
    name: "Baseline GRU (Model A)",
    approach: "Supervised autoregressive SMILES GRU trained via cross-entropy on MOSES (90k training molecules, 26-token vocab).",
    strength: "Highest uniqueness (100%) and novelty (83.0%) with natural chemical distribution.",
    tradeoff: "Lower validity (84.7%) and modest QED (0.801) because it has no reward shaping.",
    accent: "border-slate-400/20",
    tag: "Reference Prior",
    tagCls: "bg-slate-400/15 text-[#94A3B8]",
  },
  {
    name: "QED-Only RL (Model B)",
    approach: "Model A fine-tuned with REINFORCE policy gradient optimizing only QED drug-likeness.",
    strength: "Highest validity (96.7%), highest QED (0.869), and lowest SA score (1.76).",
    tradeoff: "Mode collapse: unique scaffolds drop sharply to 43.0 and predicted Non-Tox drops to 49.1%.",
    accent: "border-[#F59E0B]/30",
    tag: "High QED · Low Diversity",
    tagCls: "bg-[#F59E0B]/15 text-[#F59E0B]",
  },
  {
    name: "QED + Diversity RL (Model C)",
    approach: "Model A fine-tuned with REINFORCE balancing QED, Tanimoto scaffold diversity, and EMA baseline variance reduction.",
    strength: "2× unique scaffolds vs. Model B (84.7 vs. 43.0), strong validity (92.3%), and best Non-Tox (61.1%).",
    tradeoff: "Slightly lower mean QED than Model B (0.834 vs. 0.869) in exchange for much broader chemical space.",
    accent: "border-[#10B981]/45",
    tag: "Recommended Balance",
    tagCls: "bg-[#10B981]/15 text-[#10B981]",
  },
];

const METRIC_GLOSSARY = [
  {
    metric: "Validity",
    measures: "Fraction of sampled SMILES that pass RDKit valence and sanitization checks.",
    range: "0–100%",
    direction: "Higher is better",
    origin: "Calculated (RDKit)",
  },
  {
    metric: "Uniqueness",
    measures: "Fraction of valid generated molecules that are canonicalized duplicates removed.",
    range: "0–100%",
    direction: "Higher is better",
    origin: "Calculated (RDKit)",
  },
  {
    metric: "Novelty",
    measures: "Fraction of valid unique molecules not present in the MOSES training split.",
    range: "0–100%",
    direction: "Higher is better",
    origin: "Calculated (Dataset diff)",
  },
  {
    metric: "Avg QED",
    measures: "Quantitative Estimate of Drug-likeness weighted across MW, LogP, HBD, HBA, PSA, rotatable bonds, aromatic rings, and alerts.",
    range: "0.0–1.0",
    direction: "Higher (Drug-Like only)",
    origin: "Calculated (RDKit)",
  },
  {
    metric: "Internal Diversity",
    measures: "1 − mean pairwise Tanimoto similarity on Morgan fingerprints (radius 2).",
    range: "0.0–1.0",
    direction: "Higher is better",
    origin: "Calculated (RDKit)",
  },
  {
    metric: "Unique Scaffolds",
    measures: "Count of distinct Bemis–Murcko core ring systems per 100 generated molecules.",
    range: "0–100",
    direction: "Higher is better",
    origin: "Calculated (RDKit)",
  },
  {
    metric: "SA Score",
    measures: "Heuristic synthetic accessibility estimate based on fragment frequency and ring/stereo complexity.",
    range: "1 (easy) – 10 (hard)",
    direction: "Lower is better",
    origin: "Calculated (Heuristic)",
  },
  {
    metric: "Non-Tox (%)",
    measures: "Calibrated ClinTox classifier probability that a molecule is non-toxic in clinical trial annotations.",
    range: "0–100%",
    direction: "Higher is better",
    origin: "Predicted (ML)",
  },
];

export default function BenchmarkPage() {
  return (
    <div className="space-y-8 pb-12">
      <div className="lab-surface p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#17202B] text-[#60A5FA]">
            <BarChart3 className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-[#F1F5F9] sm:text-[34px]">
              Controlled 3-Seed Benchmark (MOSES 100k)
            </h1>
            <p className="mt-1.5 text-[16px] text-[#94A3B8]">
              Evaluated across seeds 42, 43, and 44 (n = 100 molecules/seed). Model C retains nearly 2× Model B&apos;s unique scaffolds while maintaining high QED and validity.
            </p>
          </div>
        </div>
      </div>

      {/* Model A / B / C Comparison Cards */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <GitCompare className="h-5 w-5 text-[#10B981]" />
          <h2 className="font-display text-xl font-semibold text-[#F1F5F9]">
            Model Architecture &amp; Trade-Offs
          </h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {MODEL_PROFILES.map((m) => (
            <div key={m.name} className={`lab-surface flex flex-col justify-between border p-5 ${m.accent}`}>
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-semibold text-[#F1F5F9]">{m.name}</h3>
                  <span className={`rounded px-2 py-0.5 font-mono text-[10px] font-medium ${m.tagCls}`}>
                    {m.tag}
                  </span>
                </div>
                <p className="text-[13px] leading-relaxed text-[#94A3B8]">{m.approach}</p>
              </div>
              <div className="mt-4 space-y-2 border-t border-slate-400/15 pt-3 text-[12px]">
                <div>
                  <span className="font-semibold text-[#10B981]">Strength: </span>
                  <span className="text-[#F1F5F9]/90">{m.strength}</span>
                </div>
                <div>
                  <span className="font-semibold text-[#F59E0B]">Trade-off: </span>
                  <span className="text-[#94A3B8]">{m.tradeoff}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Visual Trade-off Chart: QED vs. Unique Scaffolds */}
      <div className="lab-surface p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#F1F5F9]">
              QED vs. Structural Diversity Trade-off
            </h2>
            <p className="text-[14px] text-[#94A3B8]">
              Direct comparison of drug-likeness (QED) and unique Murcko scaffolds across models.
            </p>
          </div>
          <div className="flex items-center gap-4 font-mono text-[13px] text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#A78BFA]" />
              Avg QED (0–1)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#22D3EE]" />
              Unique Scaffolds (/100)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#10B981]" />
              Non-Tox (%)
            </span>
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {BENCHMARK_SUMMARY.map((row) => (
            <div key={row.model} className="lab-subsurface p-5">
              <div className="font-display text-base font-semibold text-[#F1F5F9]">{row.model}</div>
              <div className="mt-4 flex h-40 items-end justify-around gap-4 border-b border-slate-400/15 pb-3">
                <div className="flex flex-col items-center gap-1.5">
                  <span className="font-mono text-[12px] text-[#A78BFA]">{row.qed.toFixed(3)}</span>
                  <div
                    className="w-9 rounded-t bg-[#A78BFA]/85"
                    style={{ height: `${Math.round(row.qed * 110)}px` }}
                  />
                  <span className="font-mono text-[11px] text-[#94A3B8]">QED</span>
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <span className="font-mono text-[12px] text-[#22D3EE]">{row.scaffolds}</span>
                  <div
                    className="w-9 rounded-t bg-[#22D3EE]/85"
                    style={{ height: `${Math.round((row.scaffolds / 100) * 110)}px` }}
                  />
                  <span className="font-mono text-[11px] text-[#94A3B8]">Scaff.</span>
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <span className="font-mono text-[12px] text-[#10B981]">
                    {(row.nonTox * 100).toFixed(0)}%
                  </span>
                  <div
                    className="w-9 rounded-t bg-[#10B981]/85"
                    style={{ height: `${Math.round(row.nonTox * 110)}px` }}
                  />
                  <span className="font-mono text-[11px] text-[#94A3B8]">Non-Tox</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Exact Evaluation Table */}
      <div className="lab-surface overflow-x-auto p-6">
        <table className="w-full text-left text-[15px] tabular-nums">
          <thead>
            <tr className="border-b border-slate-400/15 font-mono text-[13px] uppercase tracking-wider text-[#94A3B8]">
              <th className="py-3 pr-4 font-medium">Model</th>
              <th className="py-3 pr-4 font-medium">Validity</th>
              <th className="py-3 pr-4 font-medium">Uniqueness</th>
              <th className="py-3 pr-4 font-medium">Novelty</th>
              <th className="py-3 pr-4 font-medium">Avg QED</th>
              <th className="py-3 pr-4 font-medium">Internal Div</th>
              <th className="py-3 pr-4 font-medium">Unique Scaffolds</th>
              <th className="py-3 pr-4 font-medium">SA Score</th>
              <th className="py-3 font-medium">Non-Tox</th>
            </tr>
          </thead>
          <tbody>
            {BENCHMARK_SUMMARY.map((row) => {
              const isModelC = row.model.includes("Model C");
              return (
                <tr
                  key={row.model}
                  className={`border-b border-slate-400/10 text-[#F1F5F9] last:border-b-0 ${
                    isModelC ? "bg-[#10B981]/[0.05]" : ""
                  }`}
                >
                  <td className="py-3.5 pr-4 font-semibold">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{row.model}</span>
                      {isModelC && (
                        <span className="rounded bg-[#10B981]/15 px-2 py-0.5 font-mono text-[11px] font-medium text-[#10B981]">
                          Balanced
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 pr-4 font-mono text-[#60A5FA]">{(row.validity * 100).toFixed(1)}%</td>
                  <td className="py-3.5 pr-4 font-mono">{(row.uniqueness * 100).toFixed(1)}%</td>
                  <td className="py-3.5 pr-4 font-mono">{(row.novelty * 100).toFixed(1)}%</td>
                  <td className="py-3.5 pr-4 font-mono font-semibold text-[#A78BFA]">{row.qed.toFixed(4)}</td>
                  <td className="py-3.5 pr-4 font-mono text-[#22D3EE]">{row.internalDiv.toFixed(4)}</td>
                  <td className="py-3.5 pr-4 font-mono font-semibold text-[#22D3EE]">{row.scaffolds}</td>
                  <td className="py-3.5 pr-4 font-mono text-[#F59E0B]">{row.saScore.toFixed(2)}</td>
                  <td className="py-3.5 font-mono text-[#10B981]">{(row.nonTox * 100).toFixed(1)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Scientific Benchmark Transparency & Glossary */}
      <section className="lab-surface space-y-5 p-6">
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-[#22D3EE]" />
          <h2 className="font-display text-xl font-semibold text-[#F1F5F9]">
            Metric Definitions &amp; Evaluation Transparency
          </h2>
        </div>

        <div className="grid gap-3 text-[13px] sm:grid-cols-3">
          <div className="rounded-lg bg-[#0E151D] p-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[#94A3B8]">Training Split</div>
            <div className="mt-1 font-semibold text-[#F1F5F9]">90,000 MOSES molecules</div>
            <div className="mt-0.5 text-[#94A3B8]">3,320,938 SMILES tokens (vocab 26)</div>
          </div>
          <div className="rounded-lg bg-[#0E151D] p-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[#94A3B8]">Test Sampling</div>
            <div className="mt-1 font-semibold text-[#F1F5F9]">3 seeds (42, 43, 44)</div>
            <div className="mt-0.5 text-[#94A3B8]">n = 100 molecules per seed per model</div>
          </div>
          <div className="rounded-lg bg-[#0E151D] p-3.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[#94A3B8]">Validation Split</div>
            <div className="mt-1 font-semibold text-[#F1F5F9]">RDKit Sanitization &amp; Novelty</div>
            <div className="mt-0.5 text-[#94A3B8]">No wet-lab assays included</div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-slate-400/15 font-mono text-[11px] uppercase tracking-wider text-[#94A3B8]">
                <th className="py-2.5 pr-4 font-medium">Metric</th>
                <th className="py-2.5 pr-4 font-medium">What It Measures</th>
                <th className="py-2.5 pr-4 font-medium">Range</th>
                <th className="py-2.5 pr-4 font-medium">Direction</th>
                <th className="py-2.5 font-medium">Source</th>
              </tr>
            </thead>
            <tbody>
              {METRIC_GLOSSARY.map((g) => (
                <tr key={g.metric} className="border-b border-slate-400/10 last:border-b-0">
                  <td className="py-2.5 pr-4 font-semibold text-[#F1F5F9]">{g.metric}</td>
                  <td className="py-2.5 pr-4 text-[#94A3B8]">{g.measures}</td>
                  <td className="py-2.5 pr-4 font-mono text-[#F1F5F9]">{g.range}</td>
                  <td className="py-2.5 pr-4 font-mono text-[#22D3EE]">{g.direction}</td>
                  <td className="py-2.5">
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[10px] ${
                        g.origin.startsWith("Predicted")
                          ? "bg-[#F59E0B]/10 text-[#F59E0B]"
                          : "bg-[#22D3EE]/10 text-[#22D3EE]"
                      }`}
                    >
                      {g.origin}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-start gap-2.5 rounded-lg bg-[#0E151D] p-4 text-[13px] text-[#94A3B8]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
          <p>
            <strong className="text-[#F1F5F9]">Evaluation Limitations:</strong> Benchmark numbers measure statistical properties of sampled SMILES strings on MOSES-derived priors (n = 100 per seed). QED, SA Score, and ClinTox Non-Tox are computational proxies—they do <strong className="text-[#F1F5F9]">not</strong> establish clinical efficacy, biological activity, human safety, or experimental synthesizability.
          </p>
        </div>
      </section>
    </div>
  );
}
