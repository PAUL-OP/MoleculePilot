"""Reward calculation combining QED, diversity, scaffold memory, SA score, PAINS/Brenk alerts, and toxicity."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional, Sequence

from rdkit import Chem
from rdkit.Chem import QED

from src.chemistry.fingerprints import (
    compute_morgan_fingerprint,
    compute_pairwise_diversity,
    get_murcko_scaffold,
)
from src.chemistry.properties import _get_alert_catalogs, _get_sascorer
from src.chemistry.toxicity import DEFAULT_TOX_CHECKPOINT, predict_toxicity_batch
from src.chemistry.validate import validate_smiles


class ScaffoldMemory:
    """Tracks Murcko scaffold frequencies across RL iterations to discourage mode collapse."""

    def __init__(self, max_allowed_count: int = 3, penalty_scale: float = 0.08, max_penalty: float = 0.35) -> None:
        self.max_allowed_count = max_allowed_count
        self.penalty_scale = penalty_scale
        self.max_penalty = max_penalty
        self.counts: dict[str, int] = {}

    def score_and_update(
        self,
        mols: Sequence[Chem.Mol],
        canonical_smiles: Sequence[str],
    ) -> tuple[list[float], dict[str, float]]:
        """Compute per-molecule scaffold repetition penalties and update memory counts."""
        penalties: list[float] = []
        batch_scaffolds: set[str] = set()

        for mol, canon in zip(mols, canonical_smiles):
            scaff = get_murcko_scaffold(mol)
            key = scaff if scaff else canon
            batch_scaffolds.add(key)
            prev_count = self.counts.get(key, 0)
            if prev_count >= self.max_allowed_count:
                excess = prev_count - self.max_allowed_count + 1
                penalty = min(self.max_penalty, self.penalty_scale * excess)
            else:
                penalty = 0.0
            penalties.append(float(penalty))

        for mol, canon in zip(mols, canonical_smiles):
            scaff = get_murcko_scaffold(mol)
            key = scaff if scaff else canon
            self.counts[key] = self.counts.get(key, 0) + 1

        stats = {
            "unique_scaffolds": float(len(batch_scaffolds)),
            "cumulative_scaffolds": float(len(self.counts)),
        }
        return penalties, stats


@dataclass
class RewardConfig:
    """Weights and penalties for RL molecular reward computation."""

    alpha: float = 0.7
    beta: float = 0.3
    invalid_penalty: float = 0.0
    duplicate_penalty: float = 0.0
    sa_weight: float = 0.0
    alert_penalty: float = 0.0
    tox_weight: float = 0.0
    tox_checkpoint: str = str(DEFAULT_TOX_CHECKPOINT)
    fp_radius: int = 2
    fp_bits: int = 2048


@dataclass
class RewardResult:
    """Per-candidate rewards, descriptors, and batch diagnostics."""

    rewards: list[float]
    valid_mask: list[bool]
    canonical_smiles: list[Optional[str]]
    qeds: list[float]
    diversities: list[float]
    metrics: dict[str, float]


def compute_batch_rewards(
    smiles_list: Sequence[str],
    config: Optional[RewardConfig] = None,
    reference_fps: Optional[Sequence] = None,
    scaffold_memory: Optional[ScaffoldMemory] = None,
) -> RewardResult:
    """Validate SMILES, score QED + diversity + optional SA/alerts/toxicity/scaffold memory."""
    cfg = config or RewardConfig()
    n = len(smiles_list)
    if n == 0:
        return RewardResult(
            rewards=[],
            valid_mask=[],
            canonical_smiles=[],
            qeds=[],
            diversities=[],
            metrics={
                "validity": 0.0,
                "uniqueness": 0.0,
                "mean_qed": 0.0,
                "mean_diversity": 0.0,
                "mean_reward": 0.0,
                "unique_scaffolds": 0.0,
            },
        )

    valid_mask: list[bool] = [False] * n
    canonical_smiles: list[Optional[str]] = [None] * n
    qeds: list[float] = [0.0] * n
    diversities: list[float] = [0.0] * n
    rewards: list[float] = [cfg.invalid_penalty] * n

    valid_indices: list[int] = []
    valid_mols: list[Chem.Mol] = []
    valid_canons: list[str] = []
    valid_fps = []
    seen_canonical: set[str] = set()
    is_duplicate: list[bool] = [False] * n

    for idx, smi in enumerate(smiles_list):
        val = validate_smiles(smi)
        if not val.is_valid or val.mol is None or val.canonical_smiles is None:
            continue
        valid_mask[idx] = True
        canonical_smiles[idx] = val.canonical_smiles
        qeds[idx] = float(QED.qed(val.mol))
        if val.canonical_smiles in seen_canonical:
            is_duplicate[idx] = True
        seen_canonical.add(val.canonical_smiles)
        valid_indices.append(idx)
        valid_mols.append(val.mol)
        valid_canons.append(val.canonical_smiles)
        valid_fps.append(compute_morgan_fingerprint(val.mol, radius=cfg.fp_radius, n_bits=cfg.fp_bits))

    scaffold_stats: dict[str, float] = {"unique_scaffolds": 0.0}
    if scaffold_memory is not None:
        scaffold_stats["cumulative_scaffolds"] = float(len(scaffold_memory.counts))

    sa_scores: list[float] = []
    non_tox_scores: list[float] = []
    clean_count = 0

    if valid_indices:
        valid_diversities = compute_pairwise_diversity(valid_fps, reference_fps=reference_fps)
        if scaffold_memory is not None:
            scaffold_penalties, scaffold_stats = scaffold_memory.score_and_update(valid_mols, valid_canons)
        else:
            batch_scaffs = {get_murcko_scaffold(m) or c for m, c in zip(valid_mols, valid_canons)}
            scaffold_stats = {"unique_scaffolds": float(len(batch_scaffs))}
            scaffold_penalties = [0.0] * len(valid_indices)

        tox_probs = None
        if cfg.tox_weight > 0.0:
            tox_probs = predict_toxicity_batch(valid_mols, checkpoint_path=cfg.tox_checkpoint)

        pains_cat, brenk_cat = _get_alert_catalogs() if cfg.alert_penalty > 0.0 else (None, None)
        sascorer = _get_sascorer() if cfg.sa_weight > 0.0 else None

        for pos, idx in enumerate(valid_indices):
            mol = valid_mols[pos]
            div_score = valid_diversities[pos]
            diversities[idx] = div_score
            reward = cfg.alpha * qeds[idx] + cfg.beta * div_score - scaffold_penalties[pos]

            if sascorer is not None:
                sa = float(sascorer.calculateScore(mol))
                sa_scores.append(sa)
                sa_norm = max(0.0, min(1.0, (6.0 - sa) / 4.0))
                reward += cfg.sa_weight * sa_norm

            if pains_cat is not None and brenk_cat is not None:
                alerts = len(pains_cat.GetMatches(mol)) + len(brenk_cat.GetMatches(mol))
                if alerts == 0:
                    clean_count += 1
                else:
                    reward -= cfg.alert_penalty

            if tox_probs is not None:
                non_tox = 1.0 - tox_probs[pos]
                non_tox_scores.append(non_tox)
                reward += cfg.tox_weight * non_tox

            if is_duplicate[idx] and cfg.duplicate_penalty > 0.0:
                reward -= cfg.duplicate_penalty
            rewards[idx] = float(reward)

    num_valid = len(valid_indices)
    validity = num_valid / n
    uniqueness = len(seen_canonical) / num_valid if num_valid > 0 else 0.0
    mean_qed = sum(qeds[i] for i in valid_indices) / num_valid if num_valid > 0 else 0.0
    mean_diversity = sum(diversities[i] for i in valid_indices) / num_valid if num_valid > 0 else 0.0
    mean_reward = sum(rewards) / n

    metrics = {
        "validity": round(validity, 4),
        "uniqueness": round(uniqueness, 4),
        "mean_qed": round(mean_qed, 4),
        "mean_diversity": round(mean_diversity, 4),
        "mean_reward": round(mean_reward, 4),
        **scaffold_stats,
    }
    if sa_scores:
        metrics["mean_sa_score"] = round(sum(sa_scores) / len(sa_scores), 4)
    if non_tox_scores:
        metrics["mean_non_tox"] = round(sum(non_tox_scores) / len(non_tox_scores), 4)
    if cfg.alert_penalty > 0.0 and num_valid > 0:
        metrics["clean_alert_rate"] = round(clean_count / num_valid, 4)

    return RewardResult(
        rewards=rewards,
        valid_mask=valid_mask,
        canonical_smiles=canonical_smiles,
        qeds=qeds,
        diversities=diversities,
        metrics=metrics,
    )
