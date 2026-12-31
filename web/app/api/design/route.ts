import { NextRequest, NextResponse } from "next/server";
import { CURATED_MOLECULES, type MoleculeEntry } from "@/lib/molecules";

function scorePromptFit(mol: MoleculeEntry, prompt: string): number {
  const lower = prompt.toLowerCase();
  let score = mol.qed * 0.5 + (mol.painsAlerts === 0 ? 0.2 : 0) + (1 - mol.saScore / 10) * 0.15;

  for (const tag of mol.tags) {
    if (lower.includes(tag)) score += 0.18;
  }
  if ((lower.includes("small") || lower.includes("350")) && mol.mw <= 350) score += 0.12;
  if (lower.includes("cns") && mol.tpsa <= 90 && mol.mw <= 400) score += 0.15;
  if ((lower.includes("safe") || lower.includes("no alert")) && mol.painsAlerts === 0) score += 0.12;
  if (lower.includes("soluble") && mol.logp <= 2.5) score += 0.12;
  return Number(Math.min(1.0, score).toFixed(4));
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const prompt = String(body.prompt || "");
  const model = String(body.model || "All");

  const pool =
    model === "All"
      ? CURATED_MOLECULES
      : CURATED_MOLECULES.filter((m) => m.model === model || model.includes("Model C"));

  const ranked = (pool.length > 0 ? pool : CURATED_MOLECULES)
    .map((m) => ({ ...m, promptFit: scorePromptFit(m, prompt) }))
    .sort((a, b) => b.promptFit - a.promptFit);

  return NextResponse.json({ prompt, candidates: ranked });
}
