import { smilesTo3DGraph, type Atom3D, type Bond3D } from "@/lib/molecules";

export interface Graph3DResult {
  atoms: Atom3D[];
  bonds: Bond3D[];
  computeMs: number;
  usedWorker: boolean;
}

const WORKER_SOURCE = `
self.onmessage = function(e) {
  var smiles = e.data.smiles || "CCO";
  var t0 = performance.now();
  var tokens = smiles.match(/Cl|Br|\\[[^\\]]+\\]|./g) || [];
  var atoms = [];
  var bonds = [];
  var branchStack = [];
  var ringMap = new Map();
  var prevAtomIdx = null;
  var nextBondOrder = 1;

  for (var i = 0; i < tokens.length; i++) {
    var tok = tokens[i];
    if (tok === "(") {
      if (prevAtomIdx !== null) branchStack.push(prevAtomIdx);
      continue;
    }
    if (tok === ")") {
      prevAtomIdx = branchStack.length ? branchStack.pop() : prevAtomIdx;
      continue;
    }
    if (tok === "=") { nextBondOrder = 2; continue; }
    if (tok === "#") { nextBondOrder = 3; continue; }
    if (tok === "-") { nextBondOrder = 1; continue; }
    if (/^[0-9]$/.test(tok)) {
      if (prevAtomIdx !== null) {
        if (ringMap.has(tok)) {
          var openIdx = ringMap.get(tok);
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

    var cleanEl = tok.replace(/[\\[\\]@+\\-H0-9]/g, "").replace(/^./, function(c) { return c.toUpperCase(); }) || "C";
    var idx = atoms.length;
    var parent = prevAtomIdx !== null ? atoms[prevAtomIdx] : { x: 0, y: 0, z: 0 };
    var phi = i * 2.39996;
    atoms.push({
      id: idx,
      element: cleanEl,
      x: parent.x + Math.cos(phi) * 1.45,
      y: parent.y + Math.sin(phi) * 1.45,
      z: parent.z + Math.sin(i * 1.7) * 0.55
    });
    if (prevAtomIdx !== null) {
      bonds.push({ from: prevAtomIdx, to: idx, order: nextBondOrder });
    }
    prevAtomIdx = idx;
    nextBondOrder = 1;
  }

  if (atoms.length === 0) {
    self.postMessage({
      atoms: [{ id: 0, element: "C", x: 0, y: 0, z: 0 }],
      bonds: [],
      computeMs: performance.now() - t0
    });
    return;
  }

  var n = atoms.length;
  var adj = [];
  for (var a = 0; a < n; a++) adj.push([]);
  var bondedPairs = new Set();
  for (var bi = 0; bi < bonds.length; bi++) {
    var b = bonds[bi];
    adj[b.from].push(b.to);
    adj[b.to].push(b.from);
    bondedPairs.add(Math.min(b.from, b.to) + "-" + Math.max(b.from, b.to));
  }

  var targetBondLen = 1.48;
  var target13Dist = 2.52;
  var steps = 260;

  for (var step = 0; step < steps; step++) {
    var fx = new Float64Array(n);
    var fy = new Float64Array(n);
    var fz = new Float64Array(n);

    for (var k = 0; k < bonds.length; k++) {
      var bd = bonds[k];
      var a1 = atoms[bd.from];
      var a2 = atoms[bd.to];
      var dx = a2.x - a1.x;
      var dy = a2.y - a1.y;
      var dz = a2.z - a1.z;
      var dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
      var ideal = bd.order >= 2 ? 1.34 : targetBondLen;
      var force = 0.35 * (dist - ideal) / dist;
      fx[bd.from] += dx * force; fy[bd.from] += dy * force; fz[bd.from] += dz * force;
      fx[bd.to] -= dx * force; fy[bd.to] -= dy * force; fz[bd.to] -= dz * force;
    }

    for (var center = 0; center < n; center++) {
      var nbrs = adj[center];
      for (var ii = 0; ii < nbrs.length; ii++) {
        for (var jj = ii + 1; jj < nbrs.length; jj++) {
          var u = nbrs[ii], v = nbrs[jj];
          var dx13 = atoms[v].x - atoms[u].x;
          var dy13 = atoms[v].y - atoms[u].y;
          var dz13 = atoms[v].z - atoms[u].z;
          var d13 = Math.sqrt(dx13 * dx13 + dy13 * dy13 + dz13 * dz13) || 1e-4;
          if (d13 < target13Dist) {
            var push = 0.16 * (target13Dist - d13) / d13;
            fx[u] -= dx13 * push; fy[u] -= dy13 * push; fz[u] -= dz13 * push;
            fx[v] += dx13 * push; fy[v] += dy13 * push; fz[v] += dz13 * push;
          }
        }
      }
    }

    for (var p = 0; p < n; p++) {
      for (var q = p + 1; q < n; q++) {
        if (bondedPairs.has(p + "-" + q)) continue;
        var dxr = atoms[q].x - atoms[p].x;
        var dyr = atoms[q].y - atoms[p].y;
        var dzr = atoms[q].z - atoms[p].z;
        var d2 = dxr * dxr + dyr * dyr + dzr * dzr + 0.05;
        if (d2 < 9.0) {
          var rep = 0.22 / (d2 * Math.sqrt(d2));
          fx[p] -= dxr * rep; fy[p] -= dyr * rep; fz[p] -= dzr * rep;
          fx[q] += dxr * rep; fy[q] += dyr * rep; fz[q] += dzr * rep;
        }
      }
    }

    var damping = 0.45 * (1 - step / (steps * 1.4));
    for (var m = 0; m < n; m++) {
      atoms[m].x += Math.max(-0.4, Math.min(0.4, fx[m] * damping));
      atoms[m].y += Math.max(-0.4, Math.min(0.4, fy[m] * damping));
      atoms[m].z += Math.max(-0.4, Math.min(0.4, fz[m] * damping));
    }
  }

  var cx = 0, cy = 0, cz = 0;
  for (var s = 0; s < n; s++) { cx += atoms[s].x; cy += atoms[s].y; cz += atoms[s].z; }
  cx /= n; cy /= n; cz /= n;
  for (var u2 = 0; u2 < n; u2++) { atoms[u2].x -= cx; atoms[u2].y -= cy; atoms[u2].z -= cz; }

  self.postMessage({ atoms: atoms, bonds: bonds, computeMs: performance.now() - t0 });
};
`;

const graphCache = new Map<string, { atoms: Atom3D[]; bonds: Bond3D[] }>();

export function compute3DGraphInWorker(smiles: string): Promise<Graph3DResult> {
  const cached = graphCache.get(smiles);
  if (cached) {
    return Promise.resolve({ ...cached, computeMs: 0, usedWorker: false });
  }

  if (typeof window === "undefined" || typeof Worker === "undefined") {
    const t0 = performance.now();
    const res = smilesTo3DGraph(smiles);
    graphCache.set(smiles, res);
    return Promise.resolve({ ...res, computeMs: performance.now() - t0, usedWorker: false });
  }

  return new Promise((resolve) => {
    try {
      const blob = new Blob([WORKER_SOURCE], { type: "application/javascript" });
      const url = URL.createObjectURL(blob);
      const worker = new Worker(url);
      worker.onmessage = (e: MessageEvent<{ atoms: Atom3D[]; bonds: Bond3D[]; computeMs: number }>) => {
        graphCache.set(smiles, { atoms: e.data.atoms, bonds: e.data.bonds });
        worker.terminate();
        URL.revokeObjectURL(url);
        resolve({ ...e.data, usedWorker: true });
      };
      worker.onerror = () => {
        worker.terminate();
        URL.revokeObjectURL(url);
        const t0 = performance.now();
        const res = smilesTo3DGraph(smiles);
        graphCache.set(smiles, res);
        resolve({ ...res, computeMs: performance.now() - t0, usedWorker: false });
      };
      worker.postMessage({ smiles });
    } catch {
      const t0 = performance.now();
      const res = smilesTo3DGraph(smiles);
      graphCache.set(smiles, res);
      resolve({ ...res, computeMs: performance.now() - t0, usedWorker: false });
    }
  });
}
