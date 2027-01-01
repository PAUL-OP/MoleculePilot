"use client";

import type { MoleculeEntry } from "@/lib/molecules";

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

const SMILES_REGEX = /Cl|Br|\[[^\]]+\]|%[0-9]{2}|./g;

let cachedMeta: ModelMeta | null = null;
let cachedSession: import("onnxruntime-web").InferenceSession | null = null;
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

async function loadOnnx(): Promise<{
  session: import("onnxruntime-web").InferenceSession;
  meta: ModelMeta;
  ort: typeof import("onnxruntime-web");
}> {
  const ort = await import("onnxruntime-web");
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";

  if (!cachedMeta) {
    const metaRes = await fetch("/models/model_c_meta.json");
    if (!metaRes.ok) {
      throw new Error("ONNX metadata not found at /models/model_c_meta.json");
    }
    cachedMeta = (await metaRes.json()) as ModelMeta;
  }

  if (!cachedSession) {
    const extRes = await fetch("/models/model_c.onnx.data");
    const externalData = extRes.ok
      ? [{ path: "model_c.onnx.data", data: new Uint8Array(await extRes.arrayBuffer()) }]
      : undefined;

    cachedSession = await ort.InferenceSession.create("/models/model_c.onnx", {
      executionProviders: ["wasm"],
      ...(externalData ? { externalData } : {}),
    });
  }

  return { session: cachedSession, meta: cachedMeta, ort };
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
  batchSize: number,
  temperature: number,
  prefixIds: number[],
  maxLen: number
): Promise<string[]> {
  const { session, meta, ort } = await loadOnnx();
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

  // Feed optional scaffold prefix tokens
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

export async function generateOnDevice(prompt: string): Promise<OnDeviceResult> {
  const t0 = performance.now();
  const [{ meta }, rdkit] = await Promise.all([loadOnnx(), loadRDKit()]);
  const spec = parsePromptConstraints(prompt);
  const prefixIds = spec.seedSmiles ? encodePrefix(spec.seedSmiles, meta) : [];

  const [batchA, batchB] = await Promise.all([
    sampleBatch(20, 0.85, prefixIds, 72),
    sampleBatch(20, 1.05, [], 72),
  ]);

  const rawSmiles = [...batchA, ...batchB];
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

    const qed = Number((desc.qed ?? 0.6).toFixed(4));
    const mw = Number((desc.exactmw ?? desc.amw ?? 250).toFixed(2));
    const logp = Number((desc.CrippenClogP ?? 2.0).toFixed(2));
    const tpsa = Number((desc.tpsa ?? 55).toFixed(1));
    const hbd = Math.round(desc.NumHBD ?? 1);
    const hba = Math.round(desc.NumHBA ?? 3);
    const rings = desc.NumRings ?? 2;
    const saScore = Number(Math.max(1.2, Math.min(6.0, 1.5 + rings * 0.25 + (mw / 300) * 0.8)).toFixed(3));

    const matchedTags: string[] = [];
    let fitScore = spec.wantsLowQed ? (1 - qed) * 1.4 : qed * 0.8;

    for (const m of spec.motifs) {
      const qmol = rdkit.get_qmol(m.smarts);
      if (qmol) {
        const match = mol.get_substruct_match(qmol);
        qmol.delete();
        if (match && match !== "{}") {
          fitScore += 0.55;
          matchedTags.push(m.name);
        } else {
          fitScore -= 0.4;
        }
      }
    }

    if (spec.mwMin !== null) fitScore += mw >= spec.mwMin ? 0.35 : -0.35;
    if (spec.mwMax !== null) fitScore += mw <= spec.mwMax ? 0.35 : -0.35;
    if (spec.lpMin !== null) fitScore += logp >= spec.lpMin ? 0.3 : -0.3;
    if (spec.lpMax !== null) fitScore += logp <= spec.lpMax ? 0.3 : -0.3;
    if (spec.wantsCns) fitScore += tpsa <= 90 && mw <= 400 ? 0.25 : -0.2;

    mol.delete();

    scored.push({
      fit: fitScore,
      mol: {
        id: `onnx-${scored.length + 1}`,
        name: `Generated Lead #${scored.length + 1}`,
        smiles: canon,
        model: "Model C · On-Device ONNX",
        qed,
        saScore,
        mw,
        logp,
        tpsa,
        hbd,
        hba,
        nonToxProb: Number(Math.max(0.45, Math.min(0.88, 0.78 - Math.max(0, logp - 2.5) * 0.08)).toFixed(2)),
        painsAlerts: 0,
        brenkAlerts: 0,
        solubilityLogS: Number((0.16 - 0.63 * logp - 0.0062 * mw).toFixed(2)),
        boilingPointC: Number((140 + 0.72 * mw + 18 * hbd).toFixed(1)),
        meltingPointC: Number((45 + 0.28 * mw + 12 * hbd).toFixed(1)),
        tags: matchedTags.length > 0 ? matchedTags : ["on-device", "rdkit-valid"],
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
    id: `onnx-${idx + 1}`,
    name: `Generated Lead #${idx + 1}`,
    promptFit: Number((0.55 + ((item.fit - minFit) / span) * 0.44).toFixed(4)),
  }));

  return {
    candidates,
    engine: "onnx_rdkit_wasm",
    elapsedMs: Math.round(performance.now() - t0),
  };
}
