"""Morgan fingerprints, Tanimoto similarity, diversity, and Murcko scaffolds."""

from __future__ import annotations

from typing import Optional, Sequence, Union

from rdkit import Chem, DataStructs
from rdkit.Chem import AllChem
from rdkit.Chem.Scaffolds import MurckoScaffold

try:
    from rdkit.Chem import rdFingerprintGenerator

    _HAS_FP_GEN = True
except ImportError:
    _HAS_FP_GEN = False

from .validate import parse_smiles


def _to_mol(smiles_or_mol: Union[str, Chem.Mol]) -> Optional[Chem.Mol]:
    if isinstance(smiles_or_mol, Chem.Mol):
        return smiles_or_mol
    return parse_smiles(smiles_or_mol)


def compute_morgan_fingerprint(
    smiles_or_mol: Union[str, Chem.Mol],
    radius: int = 2,
    n_bits: int = 2048,
):
    """Compute an RDKit Morgan bit-vector fingerprint (ECFP-like)."""
    mol = _to_mol(smiles_or_mol)
    if mol is None:
        return None
    if _HAS_FP_GEN:
        gen = rdFingerprintGenerator.GetMorganGenerator(radius=radius, fpSize=n_bits)
        return gen.GetFingerprint(mol)
    return AllChem.GetMorganFingerprintAsBitVect(mol, radius, nBits=n_bits)


def tanimoto_similarity(fp_a, fp_b) -> float:
    """Compute Tanimoto similarity between two RDKit bit-vector fingerprints."""
    if fp_a is None or fp_b is None:
        return 0.0
    return float(DataStructs.TanimotoSimilarity(fp_a, fp_b))


def compute_pairwise_diversity(
    fps: Sequence,
    reference_fps: Optional[Sequence] = None,
) -> list[float]:
    """Compute D_i = 1 - avg_similarity_i for each fingerprint in `fps`.

    If `reference_fps` is None, each candidate `i` is compared against all other
    candidates `j != i` in `fps`. If `len(fps) <= 1` without an external pool,
    returns `[1.0]` for a single item (or `[]` for empty).
    """
    n = len(fps)
    if n == 0:
        return []

    if reference_fps is not None:
        ref_list = list(reference_fps)
        if not ref_list:
            return [1.0] * n
        diversities: list[float] = []
        for fp in fps:
            if fp is None:
                diversities.append(0.0)
                continue
            sims = DataStructs.BulkTanimotoSimilarity(fp, ref_list)
            avg_sim = sum(sims) / len(sims)
            diversities.append(1.0 - float(avg_sim))
        return diversities

    if n == 1:
        return [1.0 if fps[0] is not None else 0.0]

    diversities = []
    for i, fp in enumerate(fps):
        if fp is None:
            diversities.append(0.0)
            continue
        sims = DataStructs.BulkTanimotoSimilarity(fp, list(fps))
        # Exclude self-similarity (which is 1.0)
        avg_sim = (sum(sims) - sims[i]) / (n - 1)
        diversities.append(1.0 - float(avg_sim))
    return diversities


def compute_internal_diversity(
    smiles_or_mols: Sequence[Union[str, Chem.Mol]],
    radius: int = 2,
    n_bits: int = 2048,
) -> float:
    """Compute internal diversity: 1 - mean_{i != j} Tanimoto(fp_i, fp_j)."""
    fps = [compute_morgan_fingerprint(item, radius=radius, n_bits=n_bits) for item in smiles_or_mols]
    valid_fps = [fp for fp in fps if fp is not None]
    n = len(valid_fps)
    if n < 2:
        return 0.0

    total_sim = 0.0
    for i in range(n):
        sims = DataStructs.BulkTanimotoSimilarity(valid_fps[i], valid_fps[i + 1 :])
        total_sim += sum(sims)
    num_pairs = n * (n - 1) / 2
    mean_sim = total_sim / num_pairs
    return 1.0 - float(mean_sim)


def get_murcko_scaffold(smiles_or_mol: Union[str, Chem.Mol]) -> Optional[str]:
    """Return the Bemis-Murcko scaffold SMILES for a molecule, or None if invalid."""
    mol = _to_mol(smiles_or_mol)
    if mol is None:
        return None
    scaffold = MurckoScaffold.MurckoScaffoldSmiles(mol=mol)
    return scaffold if scaffold else ""
