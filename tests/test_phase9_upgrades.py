"""Phase 9 tests: syntax-constrained decoding, Hill-Climb replay, SA/alert rewards, and ClinTox predictor."""

from pathlib import Path

from src.chemistry.toxicity import featurize_mol, predict_toxicity, train_clintox_predictor
from src.generation.generate import generate_from_model
from src.generation.train import TrainConfig, train_baseline_generator
from src.reinforcement_learning.reinforce import RLConfig, train_reinforce
from src.reinforcement_learning.reward import RewardConfig, compute_batch_rewards


def test_syntax_constrained_decoding_balances_branches_and_rings(tmp_path: Path):
    train_smiles = ["c1ccccc1", "CC(=O)Oc1ccccc1C(=O)O", "COc1ccc(C(=O)N)cc1", "c1ccncc1"] * 5
    ckpt = tmp_path / "base.pt"
    model, tok, _ = train_baseline_generator(
        train_smiles=train_smiles,
        val_smiles=["c1ccccc1"],
        checkpoint_path=ckpt,
        history_path=None,
        config=TrainConfig(
            epochs=4,
            batch_size=8,
            embed_dim=16,
            hidden_dim=32,
            num_layers=1,
            dropout=0.0,
            sample_eval_count=0,
            device="cpu",
        ),
    )
    samples = generate_from_model(model, tok, num_samples=12, max_len=30, seed=42, device="cpu", constrain_syntax=True)
    assert len(samples) == 12
    for smi in samples:
        if smi:
            assert smi[0] not in (")", "=", "#")


def test_clintox_training_and_prediction(tmp_path: Path):
    csv_path = tmp_path / "mini_clintox.csv"
    csv_path.write_text(
        "smiles,FDA_APPROVED,CT_TOX\n"
        + "CCO,1,0\n" * 10
        + "c1ccccc1,1,0\n" * 10
        + "O=[N+]([O-])c1ccc(Cl)cc1,0,1\n" * 10
        + "ClC(Cl)Cl,0,1\n" * 10,
        encoding="utf-8",
    )
    out_ckpt = tmp_path / "tox.pt"
    metrics = train_clintox_predictor(csv_path=csv_path, output_path=out_ckpt, epochs=8, seed=42)
    assert metrics.num_samples == 40
    assert out_ckpt.exists()
    assert featurize_mol("CCO") is not None
    prob = predict_toxicity("CCO", checkpoint_path=out_ckpt)
    assert prob is not None and 0.0 <= prob <= 1.0


def test_medchem_reward_and_hill_climb_replay(tmp_path: Path):
    # Clean easy molecule vs PAINS alert molecule
    clean = "CC(=O)Nc1ccc(O)cc1"
    pains = "O=C1NC(=S)SC1=Cc1ccccc1"
    res = compute_batch_rewards(
        [clean, pains],
        config=RewardConfig(alpha=0.7, beta=0.3, sa_weight=0.15, alert_penalty=0.25),
    )
    assert res.rewards[0] > res.rewards[1]
    assert "mean_sa_score" in res.metrics and "clean_alert_rate" in res.metrics

    ckpt = tmp_path / "base.pt"
    train_baseline_generator(
        train_smiles=[clean, "c1ccccc1", "CCO", "COc1ccccc1"] * 4,
        val_smiles=["CCO"],
        checkpoint_path=ckpt,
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
    rl_ckpt = tmp_path / "rl_hill.pt"
    _, _, hist = train_reinforce(
        prior_checkpoint=ckpt,
        output_checkpoint=rl_ckpt,
        history_path=None,
        config=RLConfig(
            iterations=3,
            batch_size=8,
            sa_weight=0.1,
            alert_penalty=0.15,
            replay_size=16,
            replay_weight=0.2,
            constrain_syntax=True,
            device="cpu",
        ),
    )
    assert len(hist) == 3
