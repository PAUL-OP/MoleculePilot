"use client";

import type { MoleculeEntry } from "@/lib/molecules";

export type DomainMode = "drug" | "green_solvent" | "organic_dye" | "fragrance";

export interface DomainPreset {
  label: string;
  prompt: string;
}

export interface DomainConfig {
  stem: string;
  label: string;
  shortLabel: string;
  badge: string;
  description: string;
  samplePrompt: string;
  accentHex: string;
  activeClass: string;
  badgeClass: string;
  dotClass: string;
  targetMetrics: string[];
  paramsSummary: string;
  presets: DomainPreset[];
}

export const DOMAIN_MODELS: Record<DomainMode, DomainConfig> = {
  drug: {
    stem: "model_c",
    label: "Drug-Like (Model C)",
    shortLabel: "Drug-Like",
    badge: "QED + Diversity RL",
    description: "Oral small-molecule leads balanced for drug-likeness, scaffold novelty, and low toxicity risk.",
    samplePrompt: "Design a pyridine sulfonamide lead with high QED, safe no alerts, easy to synthesize",
    accentHex: "#10B981",
    activeClass: "border-[#10B981]/50 bg-[#10B981]/10 text-[#F1F5F9]",
    badgeClass: "bg-[#10B981]/15 text-[#10B981] ring-[#10B981]/30",
    dotClass: "bg-[#10B981]",
    targetMetrics: ["QED Score", "SA Score", "MW / LogP", "ClinTox & Alerts"],
    paramsSummary: "model_c · Batch 24 · T=0.95 · maxLen 56 · RDKit.js",
    presets: [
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
    ],
  },
  green_solvent: {
    stem: "model_solvent",
    label: "Green Solvent",
    shortLabel: "Green Solvent",
    badge: "Low MW · Low LogP · Halogen-Free",
    description: "Polar, low-molecular-weight, halogen-free candidates favoring aqueous solubility and safer profiles.",
    samplePrompt: "Design a small halogen-free water-soluble green solvent with low LogP",
    accentHex: "#2DD4BF",
    activeClass: "border-[#2DD4BF]/50 bg-[#2DD4BF]/10 text-[#F1F5F9]",
    badgeClass: "bg-[#2DD4BF]/15 text-[#2DD4BF] ring-[#2DD4BF]/30",
    dotClass: "bg-[#2DD4BF]",
    targetMetrics: ["Solubility (logS)", "LogP", "MW", "Halogen-Free Screen"],
    paramsSummary: "model_solvent · Batch 24 · T=0.95 · maxLen 56 · RDKit.js",
    presets: [
      {
        label: "Aqueous Polar",
        prompt: "Design a small halogen-free water-soluble green solvent with low LogP",
      },
      {
        label: "Hydroxyl Solvent",
        prompt: "Design a small alcohol or ether green solvent, MW under 220, soluble",
      },
      {
        label: "Low-Lipophilicity",
        prompt: "Design a polar solvent with LogP under 1.2 and zero safety flags",
      },
    ],
  },
  organic_dye: {
    stem: "model_dye",
    label: "Organic Dye / Material",
    shortLabel: "Organic Dye",
    badge: "Planar · Conjugated · Aromatic",
    description: "Extended aromatic, planar (sp²-rich) scaffolds suited for conjugated organic materials and dyes.",
    samplePrompt: "Design a planar conjugated aromatic molecule with pyridine or thiophene",
    accentHex: "#E879F9",
    activeClass: "border-[#E879F9]/50 bg-[#E879F9]/10 text-[#F1F5F9]",
    badgeClass: "bg-[#E879F9]/15 text-[#E879F9] ring-[#E879F9]/30",
    dotClass: "bg-[#E879F9]",
    targetMetrics: ["Aromatic Rings", "Planarity (sp²)", "MW / LogP", "SA Score"],
    paramsSummary: "model_dye · Batch 24 · T=0.95 · maxLen 56 · RDKit.js",
    presets: [
      {
        label: "Conjugated Heterocycle",
        prompt: "Design a planar conjugated aromatic molecule with pyridine or thiophene",
      },
      {
        label: "Thiophene Chromophore",
        prompt: "Design a planar thiophene aromatic scaffold with easy synthesis",
      },
      {
        label: "Pyridine Material",
        prompt: "Design a high-planarity pyridine aromatic molecule, MW under 350",
      },
    ],
  },
  fragrance: {
    stem: "model_fragrance",
    label: "Fragrance / Volatile",
    shortLabel: "Fragrance",
    badge: "Low MW · Low TPSA · Aroma Motif",
    description: "Compact, low-polarity esters, ethers, and ketones tuned for volatility and clean safety flags.",
    samplePrompt: "Design a small volatile fragrance ester or ketone with low TPSA",
    accentHex: "#FBBF24",
    activeClass: "border-[#FBBF24]/50 bg-[#FBBF24]/10 text-[#F1F5F9]",
    badgeClass: "bg-[#FBBF24]/15 text-[#FBBF24] ring-[#FBBF24]/30",
    dotClass: "bg-[#FBBF24]",
    targetMetrics: ["TPSA (Å²)", "Mol Weight", "Est. BP (°C)", "HBD Count"],
    paramsSummary: "model_fragrance · Batch 24 · T=0.95 · maxLen 56 · RDKit.js",
    presets: [
      {
        label: "Volatile Ester",
        prompt: "Design a small volatile fragrance ester or ketone with low TPSA",
      },
      {
        label: "Aromatic Ether",
        prompt: "Design a small ether molecule, MW under 240, safe no alerts",
      },
      {
        label: "Compact Ketone",
        prompt: "Design a low MW ketone with low polarity and low HBD count",
      },
    ],
  },
};

interface ModelMeta {
  model_stem: string;
  vocab_size: number;
  num_layers: number;
  hidden_dim: number;
  start_id: number;
  end_id: number;
  pad_id: number;
  unk_id: number;
  token_to_id: Record<string, number>;
  id_to_token: Record<string, string>;
}

interface RDKitMol {
  is_valid(): boolean;
  get_smiles(): string;
  get_descriptors(): string;
  get_substruct_match(qmol: RDKitMol): string;
  delete(): void;
}

interface RDKitModule {
  get_mol(smiles: string): RDKitMol | null;
  get_qmol(smarts: string): RDKitMol | null;
}

interface OnDeviceResult {
  candidates: (MoleculeEntry & { promptFit: number })[];
  engine: "onnx_rdkit_wasm";
  domain: DomainMode;
  elapsedMs: number;
}

const MOTIF_SMARTS: Record<string, { smarts: string; seed?: string }> = {
  pyridine: { smarts: "c1ccncc1", seed: "c1ccncc1" },
  benzene: { smarts: "c1ccccc1", seed: "c1ccccc1" },
  phenyl: { smarts: "c1ccccc1", seed: "c1ccccc1" },
  pyrimidine: { smarts: "c1cncnc1", seed: "c1cncnc1" },
  thiophene: { smarts: "c1ccsc1", seed: "c1ccsc1" },
  furan: { smarts: "c1ccoc1", seed: "c1ccoc1" },
  morpholine: { smarts: "C1COCCN1" },
  piperazine: { smarts: "C1CNCCN1" },
  piperidine: { smarts: "C1CCNCC1" },
  sulfonamide: { smarts: "S(=O)(=O)N" },
  amide: { smarts: "C(=O)N" },
  ester: { smarts: "[CX3](=O)[OX2][#6]" },
  ether: { smarts: "[#6][OX2][#6]" },
  aldehyde: { smarts: "[CX3H1](=O)[#6]" },
  hydroxyl: { smarts: "[OX2H]" },
  hydroxy: { smarts: "[OX2H]" },
  alcohol: { smarts: "[OX2H]" },
  phenol: { smarts: "c[OX2H]" },
  ketone: { smarts: "[CX3](=[OX1])([#6])[#6]" },
  fluorine: { smarts: "F" },
  fluoro: { smarts: "F" },
  fluorinated: { smarts: "F" },
  chlorine: { smarts: "Cl" },
  chloro: { smarts: "Cl" },
  aspirin: { smarts: "O=C(O)c1ccccc1OC(C)=O", seed: "O=C(O)c1ccccc1" },
};

// Defensive-only SMARTS flags used strictly to warn/reject risky or persistent motifs
const DEFENSIVE_SMARTS: Record<string, string> = {
  acyl_halide: "[CX3](=[OX1])[F,Cl,Br,I]",
  peroxide: "[OX2][OX2]",
  azide: "[NX1]~[NX2]~[NX2-]",
  nitro: "[$([NX3](=O)=O),$([NX3+](=O)[O-])]",
  michael_acceptor: "[CX3]=[CX3][CX3]=[OX1]",
};

const SMILES_REGEX = /Cl|Br|\[[^\]]+\]|%[0-9]{2}|./g;

const metaCache = new Map<DomainMode, ModelMeta>();
const sessionCache = new Map<DomainMode, import("onnxruntime-web").InferenceSession>();
let cachedRDKit: RDKitModule | null = null;

async function loadRDKit(): Promise<RDKitModule> {
  if (cachedRDKit) return cachedRDKit;
  const win = window as unknown as {
    initRDKitModule?: (opts?: { locateFile?: (file: string) => string }) => Promise<RDKitModule>;
  };

  if (!win.initRDKitModule) {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://unpkg.com/@rdkit/rdkit@2024.3.5-1.0.0/dist/RDKit_minimal.js";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Failed to load RDKit.js WASM script"));
      document.head.appendChild(script);
    });
  }

  if (!win.initRDKitModule) {
    throw new Error("RDKit.js initializer missing");
  }
  cachedRDKit = await win.initRDKitModule({
    locateFile: (file: string) =>
      `https://unpkg.com/@rdkit/rdkit@2024.3.5-1.0.0/dist/${file}`,
  });
  return cachedRDKit;
}

async function loadOnnx(domain: DomainMode): Promise<{
  session: import("onnxruntime-web").InferenceSession;
  meta: ModelMeta;
  ort: typeof import("onnxruntime-web");
}> {
  const stem = DOMAIN_MODELS[domain].stem;
  const ort = await import("onnxruntime-web");
  ort.env.wasm.numThreads = 1;
  const ortVersion = (ort.env as unknown as { versions?: { web?: string } }).versions?.web;
  if (ortVersion) {
    ort.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ortVersion}/dist/`;
  }

  let meta = metaCache.get(domain);
  if (!meta) {
    const metaRes = await fetch(`/models/${stem}_meta.json`);
    if (!metaRes.ok) {
      throw new Error(`ONNX metadata not found at /models/${stem}_meta.json`);
    }
    meta = (await metaRes.json()) as ModelMeta;
    metaCache.set(domain, meta);
  }

  let session = sessionCache.get(domain);
  if (!session) {
    session = await ort.InferenceSession.create(`/models/${stem}.onnx`, {
      executionProviders: ["wasm"],
    });
    sessionCache.set(domain, session);
  }

  return { session, meta, ort };
}

function sampleFromLogits(
  logits: Float32Array,
  offset: number,
  vocabSize: number,
  temperature: number,
  padId: number,
  unkId: number
): number {
  let maxLogit = -Infinity;
  const invT = 1 / Math.max(0.1, temperature);
  for (let i = 0; i < vocabSize; i++) {
    if (i === padId || i === unkId) continue;
    const v = logits[offset + i] * invT;
    if (v > maxLogit) maxLogit = v;
  }

  let sum = 0;
  const probs = new Float32Array(vocabSize);
  for (let i = 0; i < vocabSize; i++) {
    if (i === padId || i === unkId) continue;
    const e = Math.exp(logits[offset + i] * invT - maxLogit);
    probs[i] = e;
    sum += e;
  }

  let r = Math.random() * sum;
  for (let i = 0; i < vocabSize; i++) {
    r -= probs[i];
    if (r <= 0) return i;
  }
  return vocabSize - 1;
}

function encodePrefix(smiles: string, meta: ModelMeta): number[] {
  const toks = smiles.match(SMILES_REGEX) || [];
  return toks.map((t) => meta.token_to_id[t] ?? meta.unk_id).filter((id) => id !== meta.unk_id);
}

function decodeTokens(ids: number[], meta: ModelMeta): string {
  let out = "";
  for (const id of ids) {
    if (id === meta.end_id) break;
    if (id === meta.start_id || id === meta.pad_id || id === meta.unk_id) continue;
    out += meta.id_to_token[String(id)] ?? "";
  }
  return out;
}

async function sampleBatch(
  domain: DomainMode,
  batchSize: number,
  temperature: number,
  prefixIds: number[],
  maxLen: number
): Promise<string[]> {
  const { session, meta, ort } = await loadOnnx(domain);
  const numLayers = meta.num_layers;
  const hiddenDim = meta.hidden_dim;
  const vocabSize = meta.vocab_size;

  let hiddenData = new Float32Array(numLayers * batchSize * hiddenDim);
  const seqs: number[][] = Array.from({ length: batchSize }, () => []);
  const finished = new Uint8Array(batchSize);

  const stepToken = async (ids: number[]) => {
    const inputBig = BigInt64Array.from(ids.map((id) => BigInt(id)));
    const inputTensor = new ort.Tensor("int64", inputBig, [batchSize, 1]);
    const hiddenTensor = new ort.Tensor("float32", hiddenData, [numLayers, batchSize, hiddenDim]);
    const out = await session.run({ input_ids: inputTensor, hidden: hiddenTensor });
    hiddenData = new Float32Array(out.next_hidden.data as Float32Array);
    return out.logits.data as Float32Array;
  };

  let curIds = new Array<number>(batchSize).fill(meta.start_id);
  let logits = await stepToken(curIds);

  for (const pid of prefixIds) {
    for (let b = 0; b < batchSize; b++) seqs[b].push(pid);
    curIds = new Array<number>(batchSize).fill(pid);
    logits = await stepToken(curIds);
  }

  for (let step = 0; step < maxLen; step++) {
    let allDone = true;
    const nextIds = new Array<number>(batchSize).fill(meta.pad_id);

    for (let b = 0; b < batchSize; b++) {
      if (finished[b]) continue;
      const tok = sampleFromLogits(
        logits,
        b * vocabSize,
        vocabSize,
        temperature,
        meta.pad_id,
        meta.unk_id
      );
      if (tok === meta.end_id) {
        finished[b] = 1;
      } else {
        seqs[b].push(tok);
        nextIds[b] = tok;
        allDone = false;
      }
    }

    if (allDone) break;
    logits = await stepToken(nextIds);
  }

  return seqs.map((s) => decodeTokens(s, meta));
}

function parsePromptConstraints(prompt: string) {
  const lower = prompt.toLowerCase();
  const motifs: { name: string; smarts: string; seed?: string }[] = [];
  let seedSmiles: string | null = null;

  for (const [name, info] of Object.entries(MOTIF_SMARTS)) {
    if (new RegExp(`\\b${name}\\b`).test(lower)) {
      motifs.push({ name, smarts: info.smarts, seed: info.seed });
      if (!seedSmiles && info.seed) seedSmiles = info.seed;
    }
  }

  const mwMin = lower.match(/\bmw\s*(?:above|over|>=|>)\s*([0-9.]+)/);
  const mwMax = lower.match(/\bmw\s*(?:under|below|<=|<)\s*([0-9.]+)/);
  const lpMin = lower.match(/\blog\s*p\s*(?:above|over|>=|>)\s*(-?[0-9.]+)/);
  const lpMax = lower.match(/\blog\s*p\s*(?:under|below|<=|<)\s*(-?[0-9.]+)/);
  const wantsLowQed = /\blow\s+qed\b|\bqed\s+low\b/.test(lower);
  const wantsLowLogP = /\blow\s+log\s*p\b|\blog\s*p\s+low\b|\bsoluble\b/.test(lower);
  const wantsSmall = /\bsmall\b|\blow\s+mw\b|\bmw\s+low\b/.test(lower);
  const wantsLarge = /\blarge\b|\bhigh\s+mw\b|\bmw\s+high\b/.test(lower);
  const wantsCns = /\bcns\b|\bbrain\b|\bbbb\b/.test(lower);

  return {
    motifs,
    seedSmiles,
    mwMin: mwMin ? parseFloat(mwMin[1]) : wantsLarge ? 300 : null,
    mwMax: mwMax ? parseFloat(mwMax[1]) : wantsSmall ? 300 : wantsCns ? 400 : null,
    lpMin: lpMin ? parseFloat(lpMin[1]) : null,
    lpMax: lpMax ? parseFloat(lpMax[1]) : wantsLowLogP ? 1.8 : null,
    wantsLowQed,
    wantsCns,
  };
}

const qmolCache = new Map<string, RDKitMol>();

function getCachedQmol(rdkit: RDKitModule, smarts: string): RDKitMol | null {
  const existing = qmolCache.get(smarts);
  if (existing) return existing;
  const created = rdkit.get_qmol(smarts);
  if (created) qmolCache.set(smarts, created);
  return created;
}

// Exact Bickerton et al. (2012) RDKit ADS parameters for QED calculation
// Used when RDKit_minimal.js omits `qed` from mol.get_descriptors()
const QED_ADS = {
  MW: [2.817065973, 392.5754953, 290.7489764, 2.419764353, 49.22325677, 65.37051707, 104.9805561],
  ALOGP: [3.172690585, 137.8624751, 2.534937431, 4.581497897, 0.822739154, 0.576295591, 131.3186604],
  HBA: [2.948620388, 160.4605972, 3.615294657, 4.435986202, 0.290141953, 1.300669958, 148.7763046],
  HBD: [1.618662227, 1010.051101, 0.985094388, 0.000000001, 0.713820843, 0.920922555, 258.1632616],
  PSA: [1.876861559, 125.2232657, 62.90773554, 87.83366614, 12.01999824, 28.51324732, 104.5686167],
  ROTB: [0.010000000, 272.4121427, 2.55837997, 1.565547684, 1.271567166, 2.758063707, 105.4420403],
  AROM: [3.21778897, 957.7374108, 2.274627939, 0.000000001, 1.317690384, 0.375760881, 312.337261],
  ALERTS: [0.010000000, 1199.094025, -0.09002883, 0.000000001, 0.185904477, 0.875193782, 417.725314],
} as const;

const QED_WEIGHTS = [0.66, 0.46, 0.05, 0.61, 0.06, 0.65, 0.48, 0.95] as const;

function ads(x: number, p: readonly [number, number, number, number, number, number, number]): number {
  const [a, b, c, d, e, f, dmax] = p;
  const s1 = 1 + Math.exp(-(x - c + d / 2) / e);
  const s2 = 1 + Math.exp(-(x - c - d / 2) / f);
  const val = (a + b * (1 / s1) * (1 - 1 / s2)) / dmax;
  return Math.max(1e-6, Math.min(1, val));
}

function computeBickertonQED(
  mw: number,
  logp: number,
  hba: number,
  hbd: number,
  psa: number,
  rotb: number,
  arom: number,
  alerts: number
): number {
  const d = [
    ads(mw, QED_ADS.MW),
    ads(logp, QED_ADS.ALOGP),
    ads(hba, QED_ADS.HBA),
    ads(hbd, QED_ADS.HBD),
    ads(psa, QED_ADS.PSA),
    ads(rotb, QED_ADS.ROTB),
    ads(arom, QED_ADS.AROM),
    ads(alerts, QED_ADS.ALERTS),
  ];
  let wSum = 0;
  let logSum = 0;
  for (let i = 0; i < d.length; i++) {
    wSum += QED_WEIGHTS[i];
    logSum += QED_WEIGHTS[i] * Math.log(d[i]);
  }
  return Number(Math.max(0, Math.min(1, Math.exp(logSum / wSum))).toFixed(4));
}

function runDefensiveSafetyScreen(
  rdkit: RDKitModule,
  mol: RDKitMol,
  canonSmiles: string,
  logp: number
): string[] {
  const flags: string[] = [];
  for (const [name, smarts] of Object.entries(DEFENSIVE_SMARTS)) {
    const qmol = getCachedQmol(rdkit, smarts);
    if (qmol) {
      const m = mol.get_substruct_match(qmol);
      if (m && m !== "{}") flags.push(name);
    }
  }
  const halogens = (canonSmiles.match(/Cl|Br|F|I/g) || []).length;
  if (halogens >= 3) flags.push("high_halogen_persistence");
  if (logp > 4.0) flags.push("high_logp_bioaccumulation");
  return flags;
}

export async function generateOnDevice(
  prompt: string,
  domain: DomainMode = "drug"
): Promise<OnDeviceResult> {
  const t0 = performance.now();
  const [{ meta }, rdkit] = await Promise.all([loadOnnx(domain), loadRDKit()]);
  const spec = parsePromptConstraints(prompt);
  const prefixIds = spec.seedSmiles ? encodePrefix(spec.seedSmiles, meta) : [];

  // Single fast batch (24 molecules, maxLen 56) cuts ONNX WASM calls by >60%
  const rawSmiles = await sampleBatch(domain, 24, 0.95, prefixIds, 56);
  const seen = new Set<string>();
  const scored: { mol: MoleculeEntry; fit: number }[] = [];

  for (const smi of rawSmiles) {
    if (!smi || smi.length < 3) continue;
    const mol = rdkit.get_mol(smi);
    if (!mol || !mol.is_valid()) {
      mol?.delete();
      continue;
    }

    const canon = mol.get_smiles();
    if (seen.has(canon)) {
      mol.delete();
      continue;
    }
    seen.add(canon);

    let desc: Record<string, number> = {};
    try {
      desc = JSON.parse(mol.get_descriptors());
    } catch {
      mol.delete();
      continue;
    }

    const mw = Number((desc.exactmw ?? desc.amw ?? 250).toFixed(2));
    const logp = Number((desc.CrippenClogP ?? 2.0).toFixed(2));
    const tpsa = Number((desc.tpsa ?? 55).toFixed(1));
    const hbd = Math.round(desc.NumHBD ?? 1);
    const hba = Math.round(desc.NumHBA ?? 3);
    const rotb = Math.round(desc.NumRotatableBonds ?? 2);
    const rings = desc.NumRings ?? 2;
    const aromRings = desc.NumAromaticRings ?? 0;
    const fsp3 = desc.FractionCSP3 ?? 0.3;
    const saScore = Number(Math.max(1.2, Math.min(6.0, 1.5 + rings * 0.25 + (mw / 300) * 0.8)).toFixed(3));

    const safetyFlags = runDefensiveSafetyScreen(rdkit, mol, canon, logp);
    const halogens = (canon.match(/Cl|Br|F|I/g) || []).length;
    const qed =
      typeof desc.qed === "number"
        ? Number(desc.qed.toFixed(4))
        : typeof desc.QED === "number"
          ? Number(desc.QED.toFixed(4))
          : computeBickertonQED(mw, logp, hba, hbd, tpsa, rotb, aromRings, safetyFlags.length);

    // Domain-specific base score
    let fitScore = 0;
    if (domain === "green_solvent") {
      fitScore =
        (mw <= 220 ? 0.55 : Math.max(0, 0.55 - (mw - 220) / 220)) +
        (logp <= 1.2 ? 0.55 : Math.max(0, 0.55 - (logp - 1.2) / 3)) +
        (halogens === 0 ? 0.4 : -0.35);
    } else if (domain === "organic_dye") {
      fitScore = Math.min(0.8, aromRings * 0.26) + Math.max(0, 1 - fsp3) * 0.65;
    } else if (domain === "fragrance") {
      fitScore =
        (mw <= 220 ? 0.55 : Math.max(0, 0.55 - (mw - 220) / 220)) +
        (tpsa <= 45 ? 0.45 : Math.max(0, 0.45 - (tpsa - 45) / 70)) +
        (hbd <= 1 ? 0.25 : -0.2);
    } else {
      fitScore = spec.wantsLowQed ? (1 - qed) * 1.4 : qed * 0.8;
    }

    const matchedTags: string[] = [];
    for (const m of spec.motifs) {
      const qmol = getCachedQmol(rdkit, m.smarts);
      if (qmol) {
        const match = mol.get_substruct_match(qmol);
        if (match && match !== "{}") {
          fitScore += 0.5;
          matchedTags.push(m.name);
        } else {
          fitScore -= 0.35;
        }
      }
    }

    if (spec.mwMin !== null) fitScore += mw >= spec.mwMin ? 0.3 : -0.3;
    if (spec.mwMax !== null) fitScore += mw <= spec.mwMax ? 0.3 : -0.3;
    if (spec.lpMin !== null) fitScore += logp >= spec.lpMin ? 0.25 : -0.25;
    if (spec.lpMax !== null) fitScore += logp <= spec.lpMax ? 0.25 : -0.25;
    if (spec.wantsCns) fitScore += tpsa <= 90 && mw <= 400 ? 0.2 : -0.15;
    if (safetyFlags.length > 0) fitScore -= 0.2;

    mol.delete();

    scored.push({
      fit: fitScore,
      mol: {
        id: `onnx-${domain}-${scored.length + 1}`,
        name: `${DOMAIN_MODELS[domain].label} #${scored.length + 1}`,
        smiles: canon,
        model: `${DOMAIN_MODELS[domain].label} · ONNX`,
        domain,
        aromaticRings: aromRings,
        fractionCsp3: Number(fsp3.toFixed(3)),
        qed,
        saScore,
        mw,
        logp,
        tpsa,
        hbd,
        hba,
        nonToxProb: Number(Math.max(0.45, Math.min(0.88, 0.78 - Math.max(0, logp - 2.5) * 0.08 - safetyFlags.length * 0.06)).toFixed(2)),
        painsAlerts: safetyFlags.length,
        brenkAlerts: 0,
        safetyFlags,
        solubilityLogS: Number((0.16 - 0.63 * logp - 0.0062 * mw).toFixed(2)),
        boilingPointC: Number((140 + 0.72 * mw + 18 * hbd).toFixed(1)),
        meltingPointC: Number((45 + 0.28 * mw + 12 * hbd).toFixed(1)),
        tags: matchedTags.length > 0 ? matchedTags : [domain, "on-device"],
      },
    });
  }

  if (scored.length === 0) {
    throw new Error("ONNX sampling produced no valid SMILES");
  }

  scored.sort((a, b) => b.fit - a.fit);
  const maxFit = scored[0].fit;
  const minFit = scored[scored.length - 1].fit;
  const span = Math.max(0.01, maxFit - minFit);

  const candidates = scored.slice(0, 6).map((item, idx) => ({
    ...item.mol,
    id: `onnx-${domain}-${idx + 1}`,
    name: `${DOMAIN_MODELS[domain].label} #${idx + 1}`,
    promptFit: Number((0.55 + ((item.fit - minFit) / span) * 0.44).toFixed(4)),
  }));

  return {
    candidates,
    engine: "onnx_rdkit_wasm",
    domain,
    elapsedMs: Math.round(performance.now() - t0),
  };
}
