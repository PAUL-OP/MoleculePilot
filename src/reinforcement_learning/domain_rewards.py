"""Domain-specific RL reward functions and defensive safety screening for MoleculePilot."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Optional, Sequence

from rdkit import Chem
from rdkit.Chem import Descriptors, rdMolDescriptors

from src.chemistry.fingerprints import (
    compute_morgan_fingerprint,
    compute_pairwise_diversity,
    get_murcko_scaffold,
)
from src.chemistry.properties import _get_alert_catalogs, _get_sascorer
from src.chemistry.validate import validate_smiles

from .reward import ScaffoldMemory

# Defensive-only alerts: used strictly to FLAG and REJECT risky/reactive substructures
_DEFENSIVE_SMARTS = {
    "acyl_halide": "[CX3](=[OX1])[F,Cl,Br,I]",
    "peroxide": "[OX2][OX2]",
    "azide": "[NX1]~[NX2]~[NX2-]",
    "nitro": "[$([NX3](=O)=O),$([NX3+](=O)[O-])]",
    "michael_acceptor": "[CX3]=[CX3][CX3]=[OX1]",
}

_FRAGRANCE_MOTIFS = (
    "[CX3](=O)[OX2][#6]",  # ester
    "[#6][CX3](=O)[#6]",   # ketone
    "[#6][OX2][#6]",       # ether
    "[CX3H1](=O)[#6]",     # aldehyde
)


@dataclass(frozen=True)
class DomainSpec:
    name: str
    label: str
    alpha_domain: float = 0.72
    beta_diversity: float = 0.28
    invalid_penalty: float = -0.15


DOMAIN_SPECS: dict[str, DomainSpec] = {
    "green_solvent": DomainSpec(name="green_solvent", label="Green Solvent"),
    "organic_dye": DomainSpec(name="organic_dye", label="Organic Dye / Material"),
    "fragrance": DomainSpec(name="fragrance", label="Fragrance / Volatile"),
}


def _compiled_smarts(patterns: dict[str, str]) -> dict[str, Chem.Mol]:
    out: dict[str, Chem.Mol] = {}
    for k, pat in patterns.items():
        m = Chem.MolFromSmarts(pat)
        if m is not None:
            out[k] = m
    return out


_COMPILED_DEFENSIVE = _compiled_smarts(_DEFENSIVE_SMARTS)
_COMPILED_FRAGRANCE = [Chem.MolFromSmarts(p) for p in _FRAGRANCE_MOTIFS]


def safety_screen_mol(mol: Chem.Mol) -> dict[str, object]:
    """Defensive-only screening for persistence, bioaccumulation, and reactive functional groups."""
    halogens = sum(1 for a in mol.GetAtoms() if a.GetAtomicNum() in (9, 17, 35, 53))
    logp = float(Descriptors.MolLogP(mol))
    pains_cat, brenk_cat = _get_alert_catalogs()
    medchem_alerts = len(pains_cat.GetMatches(mol)) + len(brenk_cat.GetMatches(mol))

    flags: list[str] = []
    for name, qmol in _COMPILED_DEFENSIVE.items():
        if mol.HasSubstructMatch(qmol):
            flags.append(name)
    if halogens >= 3:
        flags.append("high_halogen_persistence")
    if logp > 4.0:
        flags.append("high_logp_bioaccumulation")
    if medchem_alerts > 0:
        flags.append(f"medchem_alerts:{medchem_alerts}")

    return {
        "flags": flags,
        "halogen_count": halogens,
        "medchem_alerts": medchem_alerts,
        "is_clean": len(flags) == 0,
    }


def _range_score(val: float, lo: float, hi: float, scale: float) -> float:
    penalty = 0.0
    if val < lo:
        penalty += (lo - val) / scale
    elif val > hi:
        penalty += (val - hi) / scale
    return max(0.0, 1.0 - min(1.0, penalty))


def _score_green_solvent(mol: Chem.Mol) -> tuple[float, dict[str, float]]:
    mw = float(Descriptors.MolWt(mol))
    logp = float(Descriptors.MolLogP(mol))
    sa = float(_get_sascorer().calculateScore(mol))
    screen = safety_screen_mol(mol)
    halogens = int(screen["halogen_count"])

    mw_s = _range_score(mw, 45.0, 185.0, 120.0)
    lp_s = _range_score(logp, -2.5, 1.0, 2.0)
    sa_s = max(0.0, min(1.0, (5.5 - sa) / 3.5))
    halogen_s = 1.0 if halogens == 0 else max(0.0, 1.0 - 0.5 * halogens)
    clean_s = 1.0 if screen["is_clean"] else 0.35

    score = 0.32 * mw_s + 0.30 * lp_s + 0.12 * sa_s + 0.18 * halogen_s + 0.08 * clean_s
    return score, {
        "mw": mw,
        "logp": logp,
        "sa_score": sa,
        "halogen_free": 1.0 if halogens == 0 else 0.0,
        "clean": 1.0 if screen["is_clean"] else 0.0,
    }


def _score_organic_dye(mol: Chem.Mol) -> tuple[float, dict[str, float]]:
    mw = float(Descriptors.MolWt(mol))
    arom_rings = float(rdMolDescriptors.CalcNumAromaticRings(mol))
    fsp3 = float(rdMolDescriptors.CalcFractionCSP3(mol))
    hetero = float(sum(1 for a in mol.GetAtoms() if a.GetAtomicNum() in (7, 8, 16)))
    screen = safety_screen_mol(mol)

    ring_s = max(0.0, min(1.0, arom_rings / 3.0))
    planar_s = max(0.0, min(1.0, 1.0 - fsp3))
    mw_s = _range_score(mw, 180.0, 460.0, 140.0)
    da_s = max(0.0, min(1.0, hetero / 4.0))
    clean_s = 1.0 if len(screen["flags"]) == 0 else 0.55

    score = 0.35 * ring_s + 0.30 * planar_s + 0.15 * mw_s + 0.10 * da_s + 0.10 * clean_s
    return score, {
        "mw": mw,
        "aromatic_rings": arom_rings,
        "fraction_csp3": fsp3,
        "clean": 1.0 if screen["is_clean"] else 0.0,
    }


def _score_fragrance(mol: Chem.Mol) -> tuple[float, dict[str, float]]:
    mw = float(Descriptors.MolWt(mol))
    tpsa = float(rdMolDescriptors.CalcTPSA(mol))
    hbd = float(rdMolDescriptors.CalcNumHBD(mol))
    sa = float(_get_sascorer().calculateScore(mol))
    screen = safety_screen_mol(mol)

    has_motif = any(q is not None and mol.HasSubstructMatch(q) for q in _COMPILED_FRAGRANCE)
    mw_s = _range_score(mw, 95.0, 205.0, 100.0)
    tpsa_s = _range_score(tpsa, 0.0, 44.0, 42.0)
    hbd_s = 1.0 if hbd <= 1 else max(0.0, 1.0 - 0.5 * (hbd - 1))
    motif_s = 1.0 if has_motif else 0.3
    sa_s = max(0.0, min(1.0, (5.0 - sa) / 3.0))
    clean_s = 1.0 if screen["is_clean"] else 0.4

    score = 0.32 * mw_s + 0.22 * tpsa_s + 0.12 * hbd_s + 0.18 * motif_s + 0.08 * sa_s + 0.08 * clean_s
    return score, {
        "mw": mw,
        "tpsa": tpsa,
        "hbd": hbd,
        "has_aroma_motif": 1.0 if has_motif else 0.0,
        "clean": 1.0 if screen["is_clean"] else 0.0,
    }


_SCORERS: dict[str, Callable[[Chem.Mol], tuple[float, dict[str, float]]]] = {
    "green_solvent": _score_green_solvent,
    "organic_dye": _score_organic_dye,
    "fragrance": _score_fragrance,
}


def compute_domain_batch_rewards(
    smiles_list: Sequence[str],
    domain: str,
    scaffold_memory: Optional[ScaffoldMemory] = None,
) -> tuple[list[float], list[bool], list[Optional[str]], dict[str, float]]:
    """Compute validity, diversity, scaffold-memory penalty, and domain-specific rewards."""
    if domain not in DOMAIN_SPECS:
        raise ValueError(f"Unknown domain '{domain}'. Choose from: {list(DOMAIN_SPECS)}")

    spec = DOMAIN_SPECS[domain]
    scorer = _SCORERS[domain]
    n = len(smiles_list)

    rewards = [spec.invalid_penalty] * n
    valid_mask = [False] * n
    canon_list: list[Optional[str]] = [None] * n
    valid_indices: list[int] = []
    valid_mols: list[Chem.Mol] = []
    valid_canons: list[str] = []
    fps = []

    for i, smi in enumerate(smiles_list):
        v = validate_smiles(smi)
        if v.is_valid and v.mol is not None and v.canonical_smiles is not None:
            valid_mask[i] = True
            canon_list[i] = v.canonical_smiles
            valid_indices.append(i)
            valid_mols.append(v.mol)
            valid_canons.append(v.canonical_smiles)
            fps.append(compute_morgan_fingerprint(v.mol, radius=2, n_bits=2048))

    diag_sums: dict[str, float] = {}
    domain_scores: list[float] = []
    scaffold_stats: dict[str, float] = {"unique_scaffolds": 0.0}

    if valid_indices:
        divs = compute_pairwise_diversity(fps)
        if scaffold_memory is not None:
            scaff_pen, scaffold_stats = scaffold_memory.score_and_update(valid_mols, valid_canons)
        else:
            scaff_pen = [0.0] * len(valid_indices)
            unique_scaffs = {get_murcko_scaffold(m) or c for m, c in zip(valid_mols, valid_canons)}
            scaffold_stats = {"unique_scaffolds": float(len(unique_scaffs))}

        for pos, idx in enumerate(valid_indices):
            d_score, d_info = scorer(valid_mols[pos])
            domain_scores.append(d_score)
            for k, v in d_info.items():
                diag_sums[k] = diag_sums.get(k, 0.0) + v
            r = spec.alpha_domain * d_score + spec.beta_diversity * divs[pos] - scaff_pen[pos]
            rewards[idx] = float(r)

    num_valid = len(valid_indices)
    unique_count = len(set(valid_canons))
    metrics: dict[str, float] = {
        "validity": round(num_valid / n, 4) if n else 0.0,
        "uniqueness": round(unique_count / num_valid, 4) if num_valid else 0.0,
        "mean_domain_score": round(sum(domain_scores) / num_valid, 4) if num_valid else 0.0,
        "mean_reward": round(sum(rewards) / n, 4) if n else 0.0,
        **scaffold_stats,
    }
    if num_valid:
        for k, total in diag_sums.items():
            metrics[f"mean_{k}"] = round(total / num_valid, 4)

    return rewards, valid_mask, canon_list, metrics
