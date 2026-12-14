"""Phase 4 tests: evaluation KPIs, standardized export, and end-to-end pipeline."""

from pathlib import Path

from src.evaluation.metrics import (
    EXPORT_COLUMNS,
    build_candidate_export_df,
    compare_models,
    evaluate_generated_molecules,
)
from src.run_pipeline import run_full_pipeline


def test_evaluation_kpis_and_export():
    train = ["CCO", "c1ccccc1"]
    gen_a = ["CCO", "OCC", "CC(=O)Oc1ccccc1C(=O)O", "INVALID"]
    gen_b = ["CC(=O)Oc1ccccc1C(=O)O", "CC(=O)Oc1ccccc1C(=O)O"]

    metrics_a = evaluate_generated_molecules(gen_a, train_smiles=train, model_name="Model A")
    assert metrics_a.num_generated == 4
    assert metrics_a.num_valid == 3
    assert metrics_a.num_unique == 2  # CCO/OCC collapse
    assert metrics_a.validity == 0.75
    assert abs(metrics_a.uniqueness - round(2 / 3, 4)) < 1e-4
    assert metrics_a.novelty == 0.5  # aspirin is novel, CCO is in train
    assert metrics_a.unique_scaffolds >= 1

    comp_df = compare_models({"Model A": gen_a, "Model B": gen_b}, train_smiles=train)
    assert list(comp_df["model_name"]) == ["Model A", "Model B"]

    export_df = build_candidate_export_df(gen_a, model_name="Model A")
    assert list(export_df.columns) == EXPORT_COLUMNS
    assert len(export_df) == 4
    assert export_df.loc[3, "Validity"] == False  # noqa: E712


def test_end_to_end_pipeline_smoke(tmp_path: Path):
    df = run_full_pipeline(
        project_root=tmp_path,
        use_moses=False,
        max_rows=40,
        epochs=3,
        rl_iterations=3,
        batch_size=16,
        num_eval_samples=12,
        seed=42,
    )
    assert len(df) == 3
    assert (tmp_path / "checkpoints" / "baseline_gru.pt").exists()
    assert (tmp_path / "checkpoints" / "rl_qed.pt").exists()
    assert (tmp_path / "checkpoints" / "rl_qed_diversity.pt").exists()
    assert (tmp_path / "checkpoints" / "comparison.csv").exists()
