"""End-to-end MoleculePilot pipeline runner (Steps 1-9): Data -> Model A -> Model B -> Model C -> Multi-Seed Eval."""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import Sequence

import pandas as pd

from src.data.preprocess import load_processed_splits, run_preprocessing
from src.evaluation.metrics import compare_models, evaluate_multi_seed
from src.generation.generate import generate_molecules
from src.generation.train import TrainConfig, train_baseline_generator
from src.reinforcement_learning.reinforce import RLConfig, train_reinforce


def run_full_pipeline(
    project_root: str | Path = ".",
    use_moses: bool = False,
    max_rows: int | None = None,
    epochs: int = 25,
    rl_iterations: int = 100,
    batch_size: int = 64,
    augment_factor: int = 2,
    num_eval_samples: int = 100,
    seed: int = 42,
    eval_seeds: Sequence[int] | None = None,
    use_scaffold_memory: bool = True,
) -> pd.DataFrame:
    """Execute data prep, baseline pretraining, RL fine-tuning (B & C), and single/multi-seed evaluation."""
    root = Path(project_root)
    data_dir = root / "data" / "processed"
    raw_dir = root / "data" / "raw"
    ckpt_dir = root / "checkpoints"
    ckpt_dir.mkdir(parents=True, exist_ok=True)

    print("[1/5] Preprocessing molecular SMILES dataset...")
    stats = run_preprocessing(
        output_dir=data_dir,
        use_moses=use_moses,
        raw_dir=raw_dir,
        max_rows=max_rows,
        seed=seed,
    )
    print(
        f"      Cleaned {stats.unique_count} unique valid SMILES "
        f"(train={stats.train_count}, val={stats.val_count}, test={stats.test_count})"
    )

    splits = load_processed_splits(data_dir)
    baseline_ckpt = ckpt_dir / "baseline_gru.pt"
    rl_qed_ckpt = ckpt_dir / "rl_qed.pt"
    rl_div_ckpt = ckpt_dir / "rl_qed_diversity.pt"

    print(f"[2/5] Training Model A (Baseline GRU, {epochs} epochs)...")
    train_baseline_generator(
        train_smiles=splits["train"],
        val_smiles=splits.get("val"),
        checkpoint_path=baseline_ckpt,
        history_path=ckpt_dir / "baseline_history.json",
        config=TrainConfig(
            epochs=epochs,
            batch_size=batch_size,
            augment_factor=augment_factor,
            seed=seed,
        ),
    )

    print(f"[3/5] Training Model B (QED-Only RL, {rl_iterations} iterations)...")
    train_reinforce(
        prior_checkpoint=baseline_ckpt,
        output_checkpoint=rl_qed_ckpt,
        history_path=ckpt_dir / "rl_qed_history.json",
        config=RLConfig(
            iterations=rl_iterations,
            batch_size=batch_size,
            alpha=1.0,
            beta=0.0,
            use_scaffold_memory=False,
            seed=seed,
            model_name="QED-Only RL (Model B)",
        ),
    )

    print(f"[4/5] Training Model C (QED + Diversity + Scaffold Memory RL, {rl_iterations} iterations)...")
    train_reinforce(
        prior_checkpoint=baseline_ckpt,
        output_checkpoint=rl_div_ckpt,
        history_path=ckpt_dir / "rl_qed_diversity_history.json",
        config=RLConfig(
            iterations=rl_iterations,
            batch_size=batch_size,
            alpha=0.7,
            beta=0.3,
            use_scaffold_memory=use_scaffold_memory,
            seed=seed,
            model_name="QED + Diversity RL (Model C)",
        ),
    )

    ckpt_map = {
        "Baseline GRU (Model A)": baseline_ckpt,
        "QED-Only RL (Model B)": rl_qed_ckpt,
        "QED + Diversity RL (Model C)": rl_div_ckpt,
    }

    if eval_seeds and len(eval_seeds) > 1:
        print(f"[5/5] Multi-seed evaluation across seeds {list(eval_seeds)} ({num_eval_samples} molecules/seed)...")
        per_seed_df, summary_df = evaluate_multi_seed(
            checkpoint_paths=ckpt_map,
            train_smiles=splits["train"],
            seeds=eval_seeds,
            num_samples=num_eval_samples,
        )
        per_seed_df.to_csv(ckpt_dir / "comparison.csv", index=False)
        summary_df.to_csv(ckpt_dir / "multi_seed_summary.csv", index=False)
        print(summary_df.to_string(index=False))
        return summary_df

    print(f"[5/5] Evaluating all 3 models ({num_eval_samples} molecules each)...")
    outputs = {
        name: generate_molecules(path, num_samples=num_eval_samples, seed=seed)
        for name, path in ckpt_map.items()
    }
    comparison_df = compare_models(outputs, train_smiles=splits["train"])
    comparison_df.to_csv(ckpt_dir / "comparison.csv", index=False)
    print(comparison_df.to_string(index=False))
    return comparison_df


def main() -> None:
    parser = argparse.ArgumentParser(description="Run end-to-end MoleculePilot training and evaluation")
    parser.add_argument("--project-root", type=str, default=".")
    parser.add_argument("--use-moses", action="store_true", help="Download and train on MOSES dataset")
    parser.add_argument("--max-rows", type=int, default=None)
    parser.add_argument("--quick", action="store_true", help="Fast CPU experiment using bundled starter molecules")
    parser.add_argument("--epochs", type=int, default=25)
    parser.add_argument("--rl-iterations", type=int, default=100)
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--augment-factor", type=int, default=2)
    parser.add_argument("--num-eval-samples", type=int, default=100)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--eval-seeds", type=int, nargs="*", default=None)
    args = parser.parse_args()

    if args.quick:
        epochs = 15
        rl_iterations = 25
        batch_size = 32
        num_eval = 50
    else:
        epochs = args.epochs
        rl_iterations = args.rl_iterations
        batch_size = args.batch_size
        num_eval = args.num_eval_samples

    run_full_pipeline(
        project_root=args.project_root,
        use_moses=args.use_moses,
        max_rows=args.max_rows,
        epochs=epochs,
        rl_iterations=rl_iterations,
        batch_size=batch_size,
        augment_factor=args.augment_factor,
        num_eval_samples=num_eval,
        seed=args.seed,
        eval_seeds=args.eval_seeds,
    )


if __name__ == "__main__":
    main()
