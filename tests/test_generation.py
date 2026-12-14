"""Phase 2 tests: SMILES tokenizer, GRU model, supervised training, and generation."""

from pathlib import Path

import torch

from src.generation.generate import generate_from_model, generate_molecules
from src.generation.model import ModelConfig, SmilesGRU, load_checkpoint, save_checkpoint
from src.generation.tokenizer import SmilesTokenizer
from src.generation.train import TrainConfig, train_baseline_generator


def test_tokenizer_preserves_multichar_and_brackets():
    smiles_list = [
        "CCO",
        "Clc1ccc(Br)cc1",
        "O=[N+]([O-])c1ccccc1",
        "c1ccc2[nH]ccc2c1",
        "C[C@@H](O)C(=O)O",
    ]
    tok = SmilesTokenizer.build_vocab(smiles_list)

    tokens_halide = tok.tokenize("Clc1ccc(Br)cc1")
    assert "Cl" in tokens_halide
    assert "Br" in tokens_halide

    tokens_bracket = tok.tokenize("c1ccc2[nH]ccc2c1")
    assert "[nH]" in tokens_bracket

    for smi in smiles_list:
        ids = tok.encode(smi, add_special_tokens=True)
        assert ids[0] == tok.start_id
        assert ids[-1] == tok.end_id
        assert tok.decode(ids, strip_special_tokens=True) == smi


def test_gru_forward_sample_and_checkpoint(tmp_path: Path):
    tok = SmilesTokenizer.build_vocab(["CCO", "CCN", "c1ccccc1", "CC(=O)O"])
    cfg = ModelConfig(vocab_size=tok.vocab_size, embed_dim=16, hidden_dim=32, num_layers=1, dropout=0.0, pad_id=tok.pad_id)
    model = SmilesGRU(cfg)

    padded, _ = tok.batch_encode(["CCO", "c1ccccc1"])
    logits, _ = model(padded[:, :-1])
    assert logits.shape == (2, padded.size(1) - 1, tok.vocab_size)

    seqs, lps, mask = model.sample_with_log_probs(
        batch_size=4,
        start_id=tok.start_id,
        end_id=tok.end_id,
        pad_id=tok.pad_id,
        unk_id=tok.unk_id,
        max_len=20,
        temperature=1.0,
    )
    assert seqs.shape == lps.shape == mask.shape
    assert seqs.size(0) == 4

    eval_lps = model.compute_sequence_log_probs(
        seqs, mask, start_id=tok.start_id, pad_id=tok.pad_id, unk_id=tok.unk_id
    )
    assert torch.allclose(eval_lps, lps.sum(dim=1), atol=1e-4)

    ckpt_path = tmp_path / "test_gru.pt"
    save_checkpoint(ckpt_path, model, tok, extra_metadata={"model_name": "test"})
    loaded_model, loaded_tok, meta = load_checkpoint(ckpt_path)
    assert meta["model_name"] == "test"
    assert loaded_tok.vocab_size == tok.vocab_size
    samples = generate_from_model(loaded_model, loaded_tok, num_samples=5, max_len=20, seed=7)
    assert len(samples) == 5


def test_train_baseline_and_generate(tmp_path: Path):
    train_smiles = ["CCO", "CC(=O)O", "c1ccccc1", "CCN", "CCC", "CCCC", "c1ccncc1", "COc1ccccc1"] * 4
    val_smiles = ["CCO", "c1ccccc1", "CC(=O)O"]

    ckpt_path = tmp_path / "baseline.pt"
    hist_path = tmp_path / "history.json"
    cfg = TrainConfig(
        epochs=5,
        batch_size=8,
        lr=3e-3,
        embed_dim=16,
        hidden_dim=32,
        num_layers=1,
        dropout=0.0,
        max_seq_len=40,
        sample_eval_count=8,
        seed=42,
        device="cpu",
    )
    _, _, history = train_baseline_generator(
        train_smiles=train_smiles,
        val_smiles=val_smiles,
        checkpoint_path=ckpt_path,
        history_path=hist_path,
        config=cfg,
    )
    assert len(history) == 5
    assert history[-1]["train_loss"] < history[0]["train_loss"]
    assert ckpt_path.exists() and hist_path.exists()

    generated = generate_molecules(ckpt_path, num_samples=10, max_len=30, seed=123, device="cpu")
    assert len(generated) == 10
    assert all(isinstance(s, str) for s in generated)
