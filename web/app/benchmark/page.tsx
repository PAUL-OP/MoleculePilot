import React from "react";
import { BarChart3 } from "lucide-react";
import { BENCHMARK_SUMMARY } from "@/lib/molecules";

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
              Evaluated across seeds 42, 43, and 44 (100 molecules/seed). Model C retains nearly 2× Model B&apos;s unique scaffolds while maintaining high QED and validity.
            </p>
          </div>
        </div>
      </div>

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

      <div className="lab-surface overflow-x-auto p-6">
        <table className="w-full text-left text-[15px] tabular-nums">
          <thead>
            <tr className="border-b border-slate-400/15 text-[13px] font-mono uppercase tracking-wider text-[#94A3B8]">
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
    </div>
  );
}
