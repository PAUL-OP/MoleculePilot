import { NextRequest, NextResponse } from "next/server";
import { CURATED_MOLECULES, type MoleculeEntry } from "@/lib/molecules";

function scorePromptFit(mol: MoleculeEntry, prompt: string): number {
  const lower = prompt.toLowerCase();
  const wantsLowQed =
    /\blow\s+qed\b/.test(lower) || /\bqed\s*(?:under|below|<|<=)\s*([0-9.]+)/.test(lower);
  const qedMaxMatch = lower.match(/\bqed\s*(?:under|below|<|<=)\s*([0-9.]+)/);
  const qedMinMatch = lower.match(/\bqed\s*(?:above|over|>|>=)\s*([0-9.]+)/);

  let raw = (mol.painsAlerts === 0 ? 0.15 : 0) + (1 - mol.saScore / 10) * 0.1;

  // QED preference (respect explicit low-QED or threshold requests)
  if (wantsLowQed) {
    raw += (1 - mol.qed) * 0.7;
    if (qedMaxMatch) {
      const maxQ = parseFloat(qedMaxMatch[1]);
      raw += mol.qed <= maxQ ? 0.35 : -0.35;
    }
  } else {
    raw += mol.qed * 0.35;
    if (qedMinMatch) {
      const minQ = parseFloat(qedMinMatch[1]);
      raw += mol.qed >= minQ ? 0.25 : -0.3;
    }
  }

  // Molecular weight constraints
  const mwMinMatch = lower.match(/\bmw\s*(?:above|over|greater than|>=|>)\s*([0-9.]+)/);
  const mwMaxMatch = lower.match(/\bmw\s*(?:under|below|less than|<=|<)\s*([0-9.]+)/);
  if (mwMinMatch) {
    const minMw = parseFloat(mwMinMatch[1]);
    raw += mol.mw >= minMw ? 0.35 + Math.min(0.15, (mol.mw - minMw) / 200) : -0.45;
  } else if (/\bhigh\s+mw\b|\blarge\b/.test(lower)) {
    raw += Math.min(0.4, mol.mw / 500);
  }

  if (mwMaxMatch) {
    const maxMw = parseFloat(mwMaxMatch[1]);
    raw += mol.mw <= maxMw ? 0.35 + Math.min(0.15, (maxMw - mol.mw) / 200) : -0.45;
  } else if (/\blow\s+mw\b|\bsmall\b/.test(lower)) {
    raw += Math.max(0, 0.35 - mol.mw / 600);
  }

  // LogP constraints
  const logpMinMatch = lower.match(/\blogp\s*(?:above|over|greater than|>=|>)\s*(-?[0-9.]+)/);
  const logpMaxMatch = lower.match(/\blogp\s*(?:under|below|less than|<=|<)\s*(-?[0-9.]+)/);
  if (logpMinMatch) {
    const minL = parseFloat(logpMinMatch[1]);
    raw += mol.logp >= minL ? 0.25 : -0.3;
  } else if (/\bhigh\s+logp\b|\blipophilic\b/.test(lower)) {
    raw += Math.min(0.3, Math.max(0, mol.logp) / 5);
  }

  if (logpMaxMatch) {
    const maxL = parseFloat(logpMaxMatch[1]);
    raw += mol.logp <= maxL ? 0.25 : -0.3;
  } else if (/\blow\s+logp\b|\bsoluble\b/.test(lower)) {
    raw += mol.logp <= 2.0 ? 0.25 : -0.15;
  }

  // Tag & domain matches
  for (const tag of mol.tags) {
    if (lower.includes(tag)) raw += 0.16;
  }
  if (lower.includes("cns") && mol.tpsa <= 90 && mol.mw <= 400) raw += 0.12;
  if ((lower.includes("safe") || lower.includes("no alert")) && mol.painsAlerts === 0) raw += 0.1;

  return raw;
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const prompt = String(body.prompt || "");
  const model = String(body.model || "All");

  const pool =
    model === "All"
      ? CURATED_MOLECULES
      : CURATED_MOLECULES.filter((m) => m.model === model || model.includes("Model C"));

  const base = pool.length > 0 ? pool : CURATED_MOLECULES;
  const scored = base
    .map((m) => ({ mol: m, raw: scorePromptFit(m, prompt) }))
    .sort((a, b) => b.raw - a.raw);

  const maxRaw = scored[0]?.raw ?? 1;
  const minRaw = scored[scored.length - 1]?.raw ?? 0;
  const span = Math.max(0.01, maxRaw - minRaw);

  const ranked = scored.map(({ mol, raw }) => ({
    ...mol,
    promptFit: Number((0.45 + ((raw - minRaw) / span) * 0.54).toFixed(4)),
  }));

  return NextResponse.json({ prompt, candidates: ranked });
}
