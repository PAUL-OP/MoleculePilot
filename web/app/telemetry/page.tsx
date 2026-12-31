import React from "react";
import { Activity, CheckCircle2 } from "lucide-react";

const PHASES = [
  { code: "01", name: "Phase 0: Audit & Baseline Freeze", detail: "100k MOSES split (90k/10k/12.5k), 3-seed baselines frozen." },
  { code: "02", name: "Phase 1: Physicochemical Predictors", detail: "ESOL Solubility (R² 0.83), OPERA BP (R² 0.82), MP (R² 0.73), VP (Acc 87.3%)." },
  { code: "03", name: "Phase 2: Ensemble Uncertainty & OOD", detail: "5x40 RF ensembles, split-conformal 90% intervals, Tanimoto OOD warnings." },
  { code: "04", name: "Phase 3: Synthesizability & ClinTox", detail: "SA Score assessment + 5-member Platt-calibrated ClinTox (AUC 0.8041, ECE 0.0224)." },
  { code: "05", name: "Web Studio (MERN + 3D Conformer)", detail: "Next.js + Tailwind + Three.js 3D Ball-and-Stick Viewer + MongoDB Atlas ready for Vercel." },
];

export default function TelemetryPage() {
  return (
    <div className="space-y-6 pb-10">
      <div className="lab-surface p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#202F3B] text-[#4C9BE8]">
            <Activity className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-[#E8EEF2] sm:text-[34px]">
              Pipeline &amp; Model Telemetry
            </h1>
            <p className="mt-1.5 text-[16px] text-[#A8B5C0]">
              Training progression and predictor validation summary across MoleculePilot phases.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {PHASES.map((p) => (
          <div key={p.name} className="lab-surface p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-lg font-semibold text-[#E8EEF2]">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[#35B88A]" />
                {p.name}
              </div>
              <span className="rounded bg-[#202F3B] px-2.5 py-0.5 font-mono text-[13px] tabular-nums text-[#4C9BE8]">
                {p.code}
              </span>
            </div>
            <p className="mt-2.5 text-[15px] leading-relaxed text-[#A8B5C0]">{p.detail}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
