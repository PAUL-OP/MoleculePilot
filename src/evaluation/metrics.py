"""Evaluation KPIs, nearest-neighbor novelty, and multi-seed benchmarking for MoleculePilot."""

from __future__ import annotations

import argparse
import random
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Optional, Sequence

import pandas as pd
from rdkit import DataStructs

from src.chemistry.fingerprints import (
    compute_internal_diversity,
    compute_morgan_fingerprint,
    compute_pairwise_diversity,
    get_murcko_scaffold,
)
from src.chemistry.properties import calculate_properties_batch
from src.chemistry.validate import canonicalize_smiles
from src.data.preprocess import load_processed_splits
from src.generation.generate import generate_molecules

EXPORT_COLUMNS = [
    "SMILES",
    "Canonical_SMILES",
    "Validity",
    "Molecular_Weight",
    "LogP",
    "HBD",
    "HBA",
    "QED",
    "Diversity",
    "Model_Name",
]


@dataclass
class ModelMetrics:
    """Evaluation KPIs for a single generator run."""

    model_name: str
    num_generated: int
    num_valid: int
    num_unique: int
    validity: float
    uniqueness: float
    novelty: Optional[float]
    avg_qed: float
    internal_diversity: float
    unique_scaffolds: int
    scaffold_diversity: float
    mean_nn_train_sim: Optional[float] = None
    avg_sa_score: Optional[float] = None
    clean_alert_rate: Optional[float] = None
    avg_non_tox: Optional[float] = None


def _compute_mean_nn_similarity(
    unique_canon: Sequence[str],
    train_smiles: Sequence[str],
    sample_limit: int = 2000,
    seed: int = 42,
) -> float:
    """Compute average max Tanimoto similarity of generated molecules to a training sample."""
    if not unique_canon or not train_smiles:
        return 0.0
    train_list = list(train_smiles)
    if len(train_list) > sample_limit:
        rng = random.Random(seed)
        train_list = rng.sample(train_list, sample_limit)
    train_fps = [fp for fp in (compute_morgan_fingerprint(s) for s in train_list) if fp is not None]
    if not train_fps:
        return 0.0

    max_sims: list[float] = []
    for smi in unique_canon:
        fp = compute_morgan_fingerprint(smi)
        if fp is None:
            continue
        sims = DataStructs.BulkTanimotoSimilarity(fp, train_fps)
        max_sims.append(max(sims))
    return sum(max_sims) / len(max_sims) if max_sims else 0.0


def evaluate_generated_molecules(
    generated_smiles: Sequence[str],
    train_smiles: Optional[Sequence[str]] = None,
    model_name: str = "Model",
    nn_sample_limit: int = 500,
) -> ModelMetrics:
    """Compute Validity, Uniqueness, Novelty, Avg QED, Internal/Scaffold Diversity, and NN train similarity."""
    total = len(generated_smiles)
    if total == 0:
        return ModelMetrics(
            model_name=model_name,
            num_generated=0,
            num_valid=0,
            num_unique=0,
            validity=0.0,
            uniqueness=0.0,
            novelty=0.0 if train_smiles is not None else None,
            avg_qed=0.0,
            internal_diversity=0.0,
            unique_scaffolds=0,
            scaffold_diversity=0.0,
            mean_nn_train_sim=0.0 if train_smiles is not None else None,
        )

    props = calculate_properties_batch(generated_smiles)
    valid_props = [p for p in props if p.is_valid and p.canonical_smiles is not None]
    num_valid = len(valid_props)
    validity = num_valid / total

    unique_canon = list(dict.fromkeys(p.canonical_smiles for p in valid_props if p.canonical_smiles is not None))
    num_unique = len(unique_canon)
    uniqueness = num_unique / num_valid if num_valid > 0 else 0.0

    novelty: Optional[float] = None
    mean_nn_sim: Optional[float] = None
    if train_smiles is not None:
        train_set = {c for c in (canonicalize_smiles(s) for s in train_smiles) if c is not None}
        if num_unique > 0:
            novel_count = sum(1 for s in unique_canon if s not in train_set)
            novelty = novel_count / num_unique
            mean_nn_sim = _compute_mean_nn_similarity(unique_canon, list(train_set), sample_limit=nn_sample_limit)
        else:
            novelty = 0.0
            mean_nn_sim = 0.0

    avg_qed = sum(p.qed for p in valid_props if p.qed is not None) / num_valid if num_valid > 0 else 0.0
    sa_vals = [p.sa_score for p in valid_props if p.sa_score is not None]
    avg_sa = sum(sa_vals) / len(sa_vals) if sa_vals else None
    alert_vals = [
        1.0 if ((p.pains_alerts or 0) + (p.brenk_alerts or 0)) == 0 else 0.0 for p in valid_props
    ]
    clean_rate = sum(alert_vals) / len(alert_vals) if alert_vals else None
    tox_vals = [1.0 - p.predicted_toxicity for p in valid_props if p.predicted_toxicity is not None]
    avg_non_tox = sum(tox_vals) / len(tox_vals) if tox_vals else None
    internal_div = compute_internal_diversity(unique_canon) if num_unique >= 2 else 0.0

    scaffolds = {
        scaff
        for scaf_src in unique_canon
        for scaff in [get_murcko_scaffold(scaf_src)]
        if scaff is not None and scaff != ""
    }
    unique_scaffolds = len(scaffolds)
    scaffold_diversity = unique_scaffolds / num_valid if num_valid > 0 else 0.0

    return ModelMetrics(
        model_name=model_name,
        num_generated=total,
        num_valid=num_valid,
        num_unique=num_unique,
        validity=round(validity, 4),
        uniqueness=round(uniqueness, 4),
        novelty=round(novelty, 4) if novelty is not None else None,
        avg_qed=round(avg_qed, 4),
        internal_diversity=round(internal_div, 4),
        unique_scaffolds=unique_scaffolds,
        scaffold_diversity=round(scaffold_diversity, 4),
        mean_nn_train_sim=round(mean_nn_sim, 4) if mean_nn_sim is not None else None,
        avg_sa_score=round(avg_sa, 4) if avg_sa is not None else None,
        clean_alert_rate=round(clean_rate, 4) if clean_rate is not None else None,
        avg_non_tox=round(avg_non_tox, 4) if avg_non_tox is not None else None,
    )


def compare_models(
    model_outputs: dict[str, Sequence[str]],
    train_smiles: Optional[Sequence[str]] = None,
) -> pd.DataFrame:
    """Evaluate and tabulate multiple models side by side."""
    rows = [
        asdict(evaluate_generated_molecules(smiles_list, train_smiles=train_smiles, model_name=name))
        for name, smiles_list in model_outputs.items()
    ]
    return pd.DataFrame(rows)


def evaluate_multi_seed(
    checkpoint_paths: dict[str, str | Path],
    train_smiles: Optional[Sequence[str]] = None,
    seeds: Sequence[int] = (42, 43, 44),
    num_samples: int = 100,
    temperature: float = 1.0,
    constrain_syntax: bool = False,
) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Evaluate checkpoints across multiple seeds and return `(per_seed_df, summary_mean_std_df)`."""
    per_seed_rows: list[dict] = []
    for seed in seeds:
        for model_name, ckpt_path in checkpoint_paths.items():
            samples = generate_molecules(
                checkpoint_path=ckpt_path,
                num_samples=num_samples,
                temperature=temperature,
                seed=int(seed),
                constrain_syntax=constrain_syntax,
            )
            metrics = evaluate_generated_molecules(samples, train_smiles=train_smiles, model_name=model_name)
            row = asdict(metrics)
            row["seed"] = int(seed)
            per_seed_rows.append(row)

    per_seed_df = pd.DataFrame(per_seed_rows)
    kpi_cols = [
        "validity",
        "uniqueness",
        "novelty",
        "avg_qed",
        "internal_diversity",
        "unique_scaffolds",
        "scaffold_diversity",
        "mean_nn_train_sim",
        "avg_sa_score",
        "clean_alert_rate",
        "avg_non_tox",
    ]
    present_cols = [c for c in kpi_cols if c in per_seed_df.columns and per_seed_df[c].notna().any()]

    summary_rows: list[dict] = []
    for model_name in checkpoint_paths:
        sub = per_seed_df[per_seed_df["model_name"] == model_name]
        entry: dict[str, object] = {"model_name": model_name, "num_seeds": len(seeds), "samples_per_seed": num_samples}
        for col in present_cols:
            vals = sub[col].dropna().astype(float)
            mean_val = float(vals.mean())
            std_val = float(vals.std(ddof=1)) if len(vals) > 1 else 0.0
            entry[f"{col}_mean"] = round(mean_val, 4)
            entry[f"{col}_std"] = round(std_val, 4)
        summary_rows.append(entry)

    return per_seed_df, pd.DataFrame(summary_rows)


def build_candidate_export_df(
    generated_smiles: Sequence[str],
    model_name: str,
) -> pd.DataFrame:
    """Create the standardized MoleculePilot candidate DataFrame for UI & CSV export."""
    props = calculate_properties_batch(generated_smiles)
    valid_indices = [i for i, p in enumerate(props) if p.is_valid and p.canonical_smiles is not None]
    valid_fps = [compute_morgan_fingerprint(props[i].canonical_smiles) for i in valid_indices]
    valid_divs = compute_pairwise_diversity(valid_fps)

    div_map = {idx: valid_divs[pos] for pos, idx in enumerate(valid_indices)}

    rows = []
    for idx, p in enumerate(props):
        rows.append(
            {
                "SMILES": p.smiles,
                "Canonical_SMILES": p.canonical_smiles if p.canonical_smiles is not None else "",
                "Validity": bool(p.is_valid),
                "Molecular_Weight": round(p.molecular_weight, 4) if p.molecular_weight is not None else None,
                "LogP": round(p.logp, 4) if p.logp is not None else None,
                "HBD": p.hbd,
                "HBA": p.hba,
                "QED": round(p.qed, 4) if p.qed is not None else None,
                "Diversity": round(div_map[idx], 4) if idx in div_map else None,
                "Model_Name": model_name,
            }
        )
    return pd.DataFrame(rows, columns=EXPORT_COLUMNS)


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate trained MoleculePilot checkpoints")
    parser.add_argument("--data-dir", type=str, default="data/processed")
    parser.add_argument("--checkpoints-dir", type=str, default="checkpoints")
    parser.add_argument("--num-samples", type=int, default=100)
    parser.add_argument("--temperature", type=float, default=1.0)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--seeds", type=int, nargs="*", default=None, help="Optional list of seeds for mean+-std eval")
    parser.add_argument("--output-csv", type=str, default="checkpoints/comparison.csv")
    parser.add_argument("--multi-seed-csv", type=str, default="checkpoints/multi_seed_summary.csv")
    args = parser.parse_args()

    splits = load_processed_splits(args.data_dir)
    train_smiles = splits.get("train") or None

    ckpt_dir = Path(args.checkpoints_dir)
    candidates = [
        ("Baseline GRU (Model A)", ckpt_dir / "baseline_gru.pt"),
        ("QED-Only RL (Model B)", ckpt_dir / "rl_qed.pt"),
        ("QED + Diversity RL (Model C)", ckpt_dir / "rl_qed_diversity.pt"),
    ]
    available = {label: path for label, path in candidates if path.exists()}
    if not available:
        raise FileNotFoundError(f"No trained checkpoints found in {ckpt_dir}.")

    if args.seeds and len(args.seeds) > 1:
        per_seed_df, summary_df = evaluate_multi_seed(
            checkpoint_paths=available,
            train_smiles=train_smiles,
            seeds=args.seeds,
            num_samples=args.num_samples,
            temperature=args.temperature,
        )
        out_path = Path(args.output_csv)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        per_seed_df.to_csv(out_path, index=False)
        ms_path = Path(args.multi_seed_csv)
        summary_df.to_csv(ms_path, index=False)
        print("=== Multi-Seed Summary (mean +- std) ===")
        print(summary_df.to_string(index=False))
    else:
        model_outputs = {
            label: generate_molecules(
                checkpoint_path=path,
                num_samples=args.num_samples,
                temperature=args.temperature,
                seed=args.seed,
            )
            for label, path in available.items()
        }
        df = compare_models(model_outputs, train_smiles=train_smiles)
        out_path = Path(args.output_csv)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        df.to_csv(out_path, index=False)
        print(df.to_string(index=False))


if __name__ == "__main__":
    main()
