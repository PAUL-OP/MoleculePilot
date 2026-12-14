"""Phase 7 tests: cross-batch scaffold memory, nearest-neighbor novelty, and multi-seed eval."""

from pathlib import Path

from src.evaluation.metrics import evaluate_generated_molecules, evaluate_multi_seed
from src.generation.train import TrainConfig, train_baseline_generator
from src.reinforcement_learning.reinforce import RLConfig, train_reinforce
from src.reinforcement_learning.reward import RewardConfig, ScaffoldMemory, compute_batch_rewards


def test_scaffold_memory_penalizes_repeated_scaffolds():
    memory = ScaffoldMemory(max_allowed_count=2, penalty_scale=0.1, max_penalty=0.3)
    cfg = RewardConfig(alpha=1.0, beta=0.0)

    # Batch 1 & 2: benzene scaffold repeated twice -> no penalty yet
    r1 = compute_batch_rewards(["c1ccccc1", "Cc1ccccc1"], config=cfg, scaffold_memory=memory)
    assert r1.metrics["cumulative_scaffolds"] == 1.0

    # Batch 3: same benzene scaffold (count >= 2) should get penalized compared to distinct pyridine
    r2 = compute_batch_rewards(["c1ccccc1", "c1ccncc1"], config=cfg, scaffold_memory=memory)
    # Without scaffold penalty, reward == QED; benzene reward must now be < its QED
    assert r2.rewards[0] < r2.qeds[0]
    assert abs(r2.rewards[1] - r2.qeds[1]) < 1e-6


def test_nearest_neighbor_train_similarity_and_multi_seed(tmp_path: Path):
    train = ["CCO", "c1ccccc1", "CC(=O)Oc1ccccc1C(=O)O"]
    m_same = evaluate_generated_molecules(["CCO", "c1ccccc1"], train_smiles=train, model_name="Same")
    m_novel = evaluate_generated_molecules(["Cn1cnc2c1c(=O)n(C)c(=O)n2C"], train_smiles=train, model_name="Novel")

    assert m_same.mean_nn_train_sim == 1.0
    assert m_novel.novelty == 1.0
    assert m_novel.mean_nn_train_sim is not None and m_novel.mean_nn_train_sim < 0.5

    ckpt = tmp_path / "base.pt"
    train_baseline_generator(
        train_smiles=train * 4,
        val_smiles=["CCO"],
        checkpoint_path=ckpt,
        history_path=None,
        config=TrainConfig(
            epochs=3,
            batch_size=4,
            embed_dim=16,
            hidden_dim=32,
            num_layers=1,
            dropout=0.0,
            sample_eval_count=0,
            device="cpu",
        ),
    )

    rl_ckpt = tmp_path / "rl_mem.pt"
    _, _, hist = train_reinforce(
        prior_checkpoint=ckpt,
        output_checkpoint=rl_ckpt,
        history_path=None,
        config=RLConfig(
            iterations=3,
            batch_size=6,
            use_scaffold_memory=True,
            scaffold_max_count=1,
            device="cpu",
        ),
    )
    assert "cumulative_scaffolds" in hist[-1]

    per_seed, summary = evaluate_multi_seed(
        checkpoint_paths={"Baseline": ckpt, "RL": rl_ckpt},
        train_smiles=train,
        seeds=[42, 43],
        num_samples=6,
    )
    assert len(per_seed) == 4
    assert len(summary) == 2
    assert "validity_mean" in summary.columns and "validity_std" in summary.columns
