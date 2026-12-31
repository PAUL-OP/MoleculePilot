import React from "react";
import { BarChart3 } from "lucide-react";
import { BENCHMARK_SUMMARY } from "@/lib/molecules";

export default function BenchmarkPage() {
  return (
    <div className="space-y-6 pb-10">
      <div className="lab-surface p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#202F3B] text-[#4C9BE8]">
            <BarChart3 className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-[#E8EEF2] sm:text-[34px]">
              Controlled 3-Seed Benchmark (MOSES 100k)
            </h1>
            <p className="mt-1.5 text-[16px] text-[#A8B5C0]">
              Evaluated across seeds 42, 43, and 44 (100 molecules/seed). Model C retains nearly 2× Model B&apos;s unique scaffolds while maintaining high QED and validity.
            </p>
          </div>
        </div>
      </div>

      <div className="lab-surface overflow-x-auto p-6">
        <table className="w-full text-left text-[15px] tabular-nums">
          <thead>
            <tr className="border-b border-[#344451] text-[14px] text-[#A8B5C0]">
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
                  className={`border-b border-[#344451]/60 text-[#E8EEF2] last:border-b-0 ${
                    isModelC ? "bg-[#4C9BE8]/[0.06]" : ""
                  }`}
                >
                  <td className="py-3.5 pr-4 font-semibold">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{row.model}</span>
                      {isModelC && (
                        <span className="rounded bg-[#4C9BE8]/15 px-2 py-0.5 text-[12px] font-medium text-[#4C9BE8]">
                          Balanced Trade-off
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 pr-4 font-mono text-[#4C9BE8]">{(row.validity * 100).toFixed(1)}%</td>
                  <td className="py-3.5 pr-4 font-mono">{(row.uniqueness * 100).toFixed(1)}%</td>
                  <td className="py-3.5 pr-4 font-mono">{(row.novelty * 100).toFixed(1)}%</td>
                  <td className="py-3.5 pr-4 font-mono font-semibold text-[#A78BFA]">{row.qed.toFixed(4)}</td>
                  <td className="py-3.5 pr-4 font-mono text-[#43C6D9]">{row.internalDiv.toFixed(4)}</td>
                  <td className="py-3.5 pr-4 font-mono font-semibold text-[#4C9BE8]">{row.scaffolds}</td>
                  <td className="py-3.5 pr-4 font-mono text-[#E6B85C]">{row.saScore.toFixed(2)}</td>
                  <td className="py-3.5 font-mono text-[#35B88A]">{(row.nonTox * 100).toFixed(1)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        {BENCHMARK_SUMMARY.map((row) => (
          <div key={row.model} className="lab-surface p-6 text-[15px]">
            <h2 className="text-lg font-semibold text-[#E8EEF2]">{row.model}</h2>
            <div className="mt-4 space-y-3.5">
              <div>
                <div className="flex justify-between text-[14px] text-[#A8B5C0]">
                  <span>Validity</span>
                  <span className="font-mono font-semibold tabular-nums text-[#4C9BE8]">
                    {(row.validity * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[#202F3B]">
                  <div className="h-full bg-[#4C9BE8]" style={{ width: `${row.validity * 100}%` }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-[14px] text-[#A8B5C0]">
                  <span>Avg QED</span>
                  <span className="font-mono font-semibold tabular-nums text-[#A78BFA]">
                    {row.qed.toFixed(3)}
                  </span>
                </div>
                <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[#202F3B]">
                  <div className="h-full bg-[#A78BFA]" style={{ width: `${row.qed * 100}%` }} />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-[14px] text-[#A8B5C0]">
                  <span>Internal Diversity</span>
                  <span className="font-mono font-semibold tabular-nums text-[#43C6D9]">
                    {row.internalDiv.toFixed(3)}
                  </span>
                </div>
                <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[#202F3B]">
                  <div className="h-full bg-[#43C6D9]" style={{ width: `${row.internalDiv * 100}%` }} />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
