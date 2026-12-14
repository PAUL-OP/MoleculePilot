"""Phase 3 tests: reward scoring and REINFORCE policy-gradient training."""

from pathlib import Path

import torch

from src.generation.model import load_checkpoint
from src.generation.train import TrainConfig, train_baseline_generator
from src.reinforcement_learning.reinforce import RLConfig, train_reinforce
from src.reinforcement_learning.reward import RewardConfig, compute_batch_rewards


def test_reward_qed_and_diversity_scoring():
    # Two near-identical ethanol/propanol vs distinct aspirin-like molecule + 1 invalid
    smiles = ["CCO", "CCO", "CC(=O)Oc1ccccc1C(=O)O", "INVALID("]
    cfg = RewardConfig(alpha=0.7, beta=0.3, invalid_penalty=-0.2)
    res = compute_batch_rewards(smiles, config=cfg)

    assert res.valid_mask == [True, True, True, False]
    assert res.rewards[3] == -0.2
    # Aspirin has higher QED and higher diversity than duplicated ethanol
    assert res.rewards[2] > res.rewards[0]
    assert res.metrics["validity"] == 0.75
    assert abs(res.metrics["uniqueness"] - (2 / 3)) < 1e-3


def test_reward_qed_only_mode():
    smiles = ["CC(=O)Oc1ccccc1C(=O)O", "CCO"]
    cfg = RewardConfig(alpha=1.0, beta=0.0, invalid_penalty=0.0)
    res = compute_batch_rewards(smiles, config=cfg)
    assert abs(res.rewards[0] - res.qeds[0]) < 1e-6
    assert abs(res.rewards[1] - res.qeds[1]) < 1e-6


def test_reinforce_training_updates_weights(tmp_path: Path):
    train_smiles = ["CCO", "CC(=O)O", "c1ccccc1", "CCN", "COc1ccccc1", "c1ccncc1"] * 4
    prior_ckpt = tmp_path / "prior.pt"
    train_baseline_generator(
        train_smiles=train_smiles,
        val_smiles=["CCO", "c1ccccc1"],
        checkpoint_path=prior_ckpt,
        history_path=None,
        config=TrainConfig(
            epochs=3,
            batch_size=8,
            embed_dim=16,
            hidden_dim=32,
            num_layers=1,
            dropout=0.0,
            sample_eval_count=0,
            device="cpu",
        ),
    )

    prior_model, _, _ = load_checkpoint(prior_ckpt, device="cpu")
    before_params = [p.clone() for p in prior_model.parameters()]

    out_ckpt = tmp_path / "rl_qed_div.pt"
    hist_path = tmp_path / "rl_hist.json"
    agent, _, history = train_reinforce(
        prior_checkpoint=prior_ckpt,
        output_checkpoint=out_ckpt,
        history_path=hist_path,
        config=RLConfig(
            iterations=4,
            batch_size=8,
            lr=1e-3,
            max_len=25,
            alpha=0.7,
            beta=0.3,
            kl_coef=0.02,
            device="cpu",
            model_name="QED + Diversity RL (Model C)",
        ),
    )

    assert len(history) == 4
    assert out_ckpt.exists() and hist_path.exists()
    # Verify parameters changed during REINFORCE updates
    after_params = list(agent.parameters())
    assert any(not torch.equal(b, a) for b, a in zip(before_params, after_params))
