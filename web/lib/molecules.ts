export interface Atom3D {
  id: number;
  element: string;
  x: number;
  y: number;
  z: number;
}

export interface Bond3D {
  from: number;
  to: number;
  order: number;
}

export interface MoleculeEntry {
  id: string;
  name: string;
  smiles: string;
  model: string;
  qed: number;
  saScore: number;
  mw: number;
  logp: number;
  tpsa: number;
  hbd: number;
  hba: number;
  nonToxProb: number;
  painsAlerts: number;
  brenkAlerts: number;
  solubilityLogS: number;
  boilingPointC: number;
  meltingPointC: number;
  tags: string[];
  safetyFlags?: string[];
  domain?: string;
  aromaticRings?: number;
  fractionCsp3?: number;
}

export const BENCHMARK_SUMMARY = [
  {
    model: "Baseline GRU (Model A)",
    validity: 0.8467,
    uniqueness: 1.0,
    novelty: 0.8296,
    qed: 0.8007,
    internalDiv: 0.8556,
    scaffolds: 77.67,
    saScore: 2.2749,
    cleanAlerts: 0.8735,
    nonTox: 0.6011,
  },
  {
    model: "QED-Only RL (Model B)",
    validity: 0.9667,
    uniqueness: 0.9898,
    novelty: 0.7318,
    qed: 0.8686,
    internalDiv: 0.7955,
    scaffolds: 43.0,
    saScore: 1.7632,
    cleanAlerts: 0.9412,
    nonTox: 0.4907,
  },
  {
    model: "QED + Diversity RL (Model C)",
    validity: 0.9233,
    uniqueness: 0.9965,
    novelty: 0.805,
    qed: 0.8342,
    internalDiv: 0.8308,
    scaffolds: 84.67,
    saScore: 2.0005,
    cleanAlerts: 0.9393,
    nonTox: 0.611,
  },
];

export const CURATED_MOLECULES: MoleculeEntry[] = [
  {
    id: "mp-001",
    name: "Pyridine Sulfonamide Lead",
    smiles: "Cc1c(Cl)cncc1S(=O)(=O)NCc1cccnc1",
    model: "QED + Diversity RL (Model C)",
    qed: 0.9356,
    saScore: 2.297,
    mw: 297.77,
    logp: 1.92,
    tpsa: 72.0,
    hbd: 1,
    hba: 4,
    nonToxProb: 0.74,
    painsAlerts: 0,
    brenkAlerts: 0,
    solubilityLogS: -2.84,
    boilingPointC: 412.5,
    meltingPointC: 148.2,
    tags: ["pyridine", "sulfonamide", "oral", "cns", "safe"],
  },
  {
    id: "mp-002",
    name: "Benzyl Pyridine Sulfonamide",
    smiles: "O=S(=O)(NCc1cccnc1)c1ccccc1",
    model: "QED + Diversity RL (Model C)",
    qed: 0.8929,
    saScore: 1.646,
    mw: 248.31,
    logp: 1.56,
    tpsa: 59.1,
    hbd: 1,
    hba: 3,
    nonToxProb: 0.78,
    painsAlerts: 0,
    brenkAlerts: 0,
    solubilityLogS: -2.18,
    boilingPointC: 389.0,
    meltingPointC: 121.4,
    tags: ["pyridine", "sulfonamide", "oral", "easy"],
  },
  {
    id: "mp-003",
    name: "Dimethoxy Pyridyloxy Amide",
    smiles: "COc1cccc(NC(=O)COc2cccnc2)c1OC",
    model: "QED + Diversity RL (Model C)",
    qed: 0.8813,
    saScore: 1.874,
    mw: 288.3,
    logp: 2.12,
    tpsa: 69.7,
    hbd: 1,
    hba: 5,
    nonToxProb: 0.71,
    painsAlerts: 0,
    brenkAlerts: 0,
    solubilityLogS: -2.65,
    boilingPointC: 405.3,
    meltingPointC: 112.8,
    tags: ["pyridine", "amide", "oral", "safe"],
  },
  {
    id: "mp-004",
    name: "Chloro-Nicotinamide",
    smiles: "O=C(Nc1ccc(Cl)cc1)c1cccnc1",
    model: "QED-Only RL (Model B)",
    qed: 0.865,
    saScore: 1.449,
    mw: 232.67,
    logp: 2.99,
    tpsa: 42.0,
    hbd: 1,
    hba: 2,
    nonToxProb: 0.69,
    painsAlerts: 0,
    brenkAlerts: 0,
    solubilityLogS: -3.21,
    boilingPointC: 364.8,
    meltingPointC: 162.5,
    tags: ["pyridine", "amide", "cns", "easy"],
  },
  {
    id: "mp-005",
    name: "Thiophene Nicotinamide",
    smiles: "O=C(NCc1cccs1)c1cccnc1",
    model: "QED + Diversity RL (Model C)",
    qed: 0.8565,
    saScore: 1.804,
    mw: 218.28,
    logp: 2.07,
    tpsa: 42.0,
    hbd: 1,
    hba: 3,
    nonToxProb: 0.72,
    painsAlerts: 0,
    brenkAlerts: 0,
    solubilityLogS: -2.41,
    boilingPointC: 352.1,
    meltingPointC: 109.0,
    tags: ["pyridine", "thiophene", "amide", "small"],
  },
  {
    id: "mp-006",
    name: "Aspirin Reference",
    smiles: "CC(=O)Oc1ccccc1C(=O)O",
    model: "Baseline GRU (Model A)",
    qed: 0.5501,
    saScore: 1.58,
    mw: 180.16,
    logp: 1.31,
    tpsa: 63.6,
    hbd: 1,
    hba: 3,
    nonToxProb: 0.84,
    painsAlerts: 0,
    brenkAlerts: 0,
    solubilityLogS: -1.68,
    boilingPointC: 321.4,
    meltingPointC: 135.0,
    tags: ["aspirin", "small", "oral", "soluble"],
  },
  {
    id: "mp-007",
    name: "Fluoro-Morpholine Benzamide",
    smiles: "Fc1ccc(C(=O)N2CCOCC2)cc1",
    model: "QED + Diversity RL (Model C)",
    qed: 0.794,
    saScore: 1.51,
    mw: 209.22,
    logp: 1.48,
    tpsa: 29.5,
    hbd: 0,
    hba: 2,
    nonToxProb: 0.79,
    painsAlerts: 0,
    brenkAlerts: 0,
    solubilityLogS: -1.89,
    boilingPointC: 318.0,
    meltingPointC: 94.6,
    tags: ["morpholine", "fluorine", "amide", "cns", "soluble"],
  },
  {
    id: "mp-008",
    name: "Caffeine Reference",
    smiles: "Cn1cnc2c1c(=O)n(C)c(=O)n2C",
    model: "Baseline GRU (Model A)",
    qed: 0.538,
    saScore: 2.02,
    mw: 194.19,
    logp: -1.03,
    tpsa: 61.8,
    hbd: 0,
    hba: 3,
    nonToxProb: 0.82,
    painsAlerts: 0,
    brenkAlerts: 0,
    solubilityLogS: -0.95,
    boilingPointC: 378.2,
    meltingPointC: 235.0,
    tags: ["caffeine", "cns", "soluble", "small"],
  },
];

/**
 * Realistic 3D molecular conformer builder from any SMILES string:
 * parses atoms/rings/branches, initializes 3D coordinates, and runs
 * spring-bond + VSEPR angle + steric repulsion relaxation so rings
 * close cleanly into symmetric hexagons/pentagons and branches spread in 3D.
 */
export function smilesTo3DGraph(smiles: string): { atoms: Atom3D[]; bonds: Bond3D[] } {
  const tokens =
    smiles.match(/(\[[^\]]+]|Br?|Cl?|N|O|S|P|F|I|b|c|n|o|s|p|\(|\)|=|-|#|[0-9])/g) ?? [];
  const atoms: Atom3D[] = [];
  const bonds: Bond3D[] = [];
  const branchStack: number[] = [];
  const ringMap = new Map<string, number>();

  let prevAtomIdx: number | null = null;
  let nextBondOrder = 1;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === "(") {
      if (prevAtomIdx !== null) branchStack.push(prevAtomIdx);
      continue;
    }
    if (tok === ")") {
      prevAtomIdx = branchStack.pop() ?? prevAtomIdx;
      continue;
    }
    if (tok === "=") {
      nextBondOrder = 2;
      continue;
    }
    if (tok === "#") {
      nextBondOrder = 3;
      continue;
    }
    if (tok === "-") {
      nextBondOrder = 1;
      continue;
    }
    if (/^[0-9]$/.test(tok)) {
      if (prevAtomIdx !== null) {
        if (ringMap.has(tok)) {
          const openIdx = ringMap.get(tok)!;
          if (openIdx !== prevAtomIdx) {
            bonds.push({ from: openIdx, to: prevAtomIdx, order: nextBondOrder });
          }
          ringMap.delete(tok);
          nextBondOrder = 1;
        } else {
          ringMap.set(tok, prevAtomIdx);
        }
      }
      continue;
    }

    const cleanEl = tok.replace(/[\[\]@+\-H0-9]/g, "").replace(/^./, (c) => c.toUpperCase()) || "C";
    const idx = atoms.length;
    // Deterministic 3D seed around parent to break planar symmetry cleanly
    const parent = prevAtomIdx !== null ? atoms[prevAtomIdx] : { x: 0, y: 0, z: 0 };
    const phi = i * 2.39996; // golden angle
    atoms.push({
      id: idx,
      element: cleanEl,
      x: parent.x + Math.cos(phi) * 1.45,
      y: parent.y + Math.sin(phi) * 1.45,
      z: parent.z + Math.sin(i * 1.7) * 0.55,
    });

    if (prevAtomIdx !== null) {
      bonds.push({ from: prevAtomIdx, to: idx, order: nextBondOrder });
    }
    prevAtomIdx = idx;
    nextBondOrder = 1;
  }

  if (atoms.length === 0) {
    return { atoms: [{ id: 0, element: "C", x: 0, y: 0, z: 0 }], bonds: [] };
  }

  // Build adjacency list for 1-3 angle repulsion
  const n = atoms.length;
  const adj: number[][] = Array.from({ length: n }, () => []);
  const bondedPairs = new Set<string>();
  for (const b of bonds) {
    adj[b.from].push(b.to);
    adj[b.to].push(b.from);
    bondedPairs.add(`${Math.min(b.from, b.to)}-${Math.max(b.from, b.to)}`);
  }

  // 3D Force-Field Relaxation (bond lengths + 1-3 angles + non-bonded steric repulsion)
  const targetBondLen = 1.48;
  const target13Dist = 2.52;
  const steps = 260;

  for (let step = 0; step < steps; step++) {
    const fx = new Float64Array(n);
    const fy = new Float64Array(n);
    const fz = new Float64Array(n);

    // 1. Bond length spring
    for (const b of bonds) {
      const a1 = atoms[b.from];
      const a2 = atoms[b.to];
      const dx = a2.x - a1.x;
      const dy = a2.y - a1.y;
      const dz = a2.z - a1.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
      const ideal = b.order >= 2 ? 1.34 : targetBondLen;
      const force = 0.35 * (dist - ideal) / dist;
      fx[b.from] += dx * force;
      fy[b.from] += dy * force;
      fz[b.from] += dz * force;
      fx[b.to] -= dx * force;
      fy[b.to] -= dy * force;
      fz[b.to] -= dz * force;
    }

    // 2. 1-3 VSEPR angle spacing (keeps rings ~120° and tetrahedral branches apart)
    for (let center = 0; center < n; center++) {
      const nbrs = adj[center];
      for (let i = 0; i < nbrs.length; i++) {
        for (let j = i + 1; j < nbrs.length; j++) {
          const u = nbrs[i];
          const v = nbrs[j];
          const dx = atoms[v].x - atoms[u].x;
          const dy = atoms[v].y - atoms[u].y;
          const dz = atoms[v].z - atoms[u].z;
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
          if (dist < target13Dist) {
            const push = 0.16 * (target13Dist - dist) / dist;
            fx[u] -= dx * push;
            fy[u] -= dy * push;
            fz[u] -= dz * push;
            fx[v] += dx * push;
            fy[v] += dy * push;
            fz[v] += dz * push;
          }
        }
      }
    }

    // 3. Global steric repulsion between non-bonded atoms
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (bondedPairs.has(`${i}-${j}`)) continue;
        const dx = atoms[j].x - atoms[i].x;
        const dy = atoms[j].y - atoms[i].y;
        const dz = atoms[j].z - atoms[i].z;
        const d2 = dx * dx + dy * dy + dz * dz + 0.05;
        if (d2 < 9.0) {
          const rep = 0.22 / (d2 * Math.sqrt(d2));
          fx[i] -= dx * rep;
          fy[i] -= dy * rep;
          fz[i] -= dz * rep;
          fx[j] += dx * rep;
          fy[j] += dy * rep;
          fz[j] += dz * rep;
        }
      }
    }

    const damping = 0.45 * (1 - step / (steps * 1.4));
    for (let i = 0; i < n; i++) {
      atoms[i].x += Math.max(-0.4, Math.min(0.4, fx[i] * damping));
      atoms[i].y += Math.max(-0.4, Math.min(0.4, fy[i] * damping));
      atoms[i].z += Math.max(-0.4, Math.min(0.4, fz[i] * damping));
    }
  }

  // Center around origin
  const cx = atoms.reduce((s, a) => s + a.x, 0) / n;
  const cy = atoms.reduce((s, a) => s + a.y, 0) / n;
  const cz = atoms.reduce((s, a) => s + a.z, 0) / n;
  return {
    atoms: atoms.map((a) => ({ ...a, x: a.x - cx, y: a.y - cy, z: a.z - cz })),
    bonds,
  };
}
