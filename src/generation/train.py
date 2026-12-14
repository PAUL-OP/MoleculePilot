"""Supervised next-token training for the baseline SMILES GRU generator (Model A)."""

from __future__ import annotations

import argparse
import json
import random
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Optional, Sequence

import numpy as np
import torch
from torch.utils.data import DataLoader, Dataset

from src.chemistry.validate import canonicalize_smiles
from src.data.preprocess import load_processed_splits

from .model import ModelConfig, SmilesGRU, load_checkpoint, save_checkpoint
from .tokenizer import SmilesTokenizer


@dataclass
class TrainConfig:
    """Hyperparameters for supervised GRU pretraining."""

    epochs: int = 30
    batch_size: int = 64
    lr: float = 1e-3
    embed_dim: int = 128
    hidden_dim: int = 256
    num_layers: int = 2
    dropout: float = 0.1
    grad_clip: float = 5.0
    max_seq_len: int = 120
    augment_factor: int = 1
    sample_eval_count: int = 64
    seed: int = 42
    device: str = "auto"
    resume_from: Optional[str | Path] = None


def enumerate_smiles_dataset(
    smiles_list: Sequence[str],
    augment_factor: int = 1,
    seed: int = 42,
) -> list[str]:
    """Expand SMILES with randomized equivalent forms (`doRandom=True`) when `augment_factor > 1`."""
    if augment_factor <= 1:
        return list(smiles_list)

    from rdkit import Chem

    rng = random.Random(seed)
    augmented: list[str] = []
    for smi in smiles_list:
        augmented.append(smi)
        mol = Chem.MolFromSmiles(smi)
        if mol is None:
            continue
        seen = {smi}
        for _ in range(augment_factor - 1):
            rand_smi = Chem.MolToSmiles(mol, doRandom=True)
            if rand_smi not in seen:
                seen.add(rand_smi)
                augmented.append(rand_smi)
    rng.shuffle(augmented)
    return augmented


class SmilesDataset(Dataset):
    """Dataset converting SMILES strings into `(input_ids, target_ids)` pairs."""

    def __init__(self, smiles_list: Sequence[str], tokenizer: SmilesTokenizer, max_seq_len: int = 120) -> None:
        self.encoded: list[list[int]] = []
        for smi in smiles_list:
            ids = tokenizer.encode(smi, add_special_tokens=True)
            if len(ids) <= max_seq_len:
                self.encoded.append(ids)
        if not self.encoded and smiles_list:
            # Keep truncated examples if all exceed max_seq_len
            self.encoded = [tokenizer.encode(s, add_special_tokens=True)[:max_seq_len] for s in smiles_list]
        self.pad_id = tokenizer.pad_id

    def __len__(self) -> int:
        return len(self.encoded)

    def __getitem__(self, idx: int) -> tuple[torch.Tensor, torch.Tensor]:
        seq = self.encoded[idx]
        x = torch.tensor(seq[:-1], dtype=torch.long)
        y = torch.tensor(seq[1:], dtype=torch.long)
        return x, y


def _collate_batch(batch: list[tuple[torch.Tensor, torch.Tensor]], pad_id: int) -> tuple[torch.Tensor, torch.Tensor]:
    max_len = max(x.size(0) for x, _ in batch)
    xs = torch.full((len(batch), max_len), pad_id, dtype=torch.long)
    ys = torch.full((len(batch), max_len), pad_id, dtype=torch.long)
    for i, (x, y) in enumerate(batch):
        xs[i, : x.size(0)] = x
        ys[i, : y.size(0)] = y
    return xs, ys


def resolve_device(device_spec: str = "auto") -> torch.device:
    if device_spec == "auto":
        return torch.device("cuda" if torch.cuda.is_available() else "cpu")
    return torch.device(device_spec)


def set_seed(seed: int) -> None:
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


@torch.no_grad()
def _evaluate_loss(model: SmilesGRU, loader: Optional[DataLoader], device: torch.device) -> Optional[float]:
    if loader is None or len(loader) == 0:
        return None
    model.eval()
    total_loss = 0.0
    total_batches = 0
    for x, y in loader:
        x, y = x.to(device), y.to(device)
        loss = model.compute_nll_loss(x, y)
        total_loss += float(loss.item())
        total_batches += 1
    return total_loss / max(1, total_batches)


@torch.no_grad()
def _quick_sample_metrics(
    model: SmilesGRU,
    tokenizer: SmilesTokenizer,
    num_samples: int,
    max_len: int,
    device: torch.device,
) -> tuple[float, float]:
    if num_samples <= 0:
        return 0.0, 0.0
    model.eval()
    seqs, _, _ = model.sample_with_log_probs(
        batch_size=num_samples,
        start_id=tokenizer.start_id,
        end_id=tokenizer.end_id,
        pad_id=tokenizer.pad_id,
        unk_id=tokenizer.unk_id,
        max_len=max_len,
        temperature=1.0,
        device=device,
    )
    decoded = [tokenizer.decode(row.tolist()) for row in seqs]
    valid = [c for c in (canonicalize_smiles(s) for s in decoded) if c is not None]
    validity = len(valid) / len(decoded) if decoded else 0.0
    uniqueness = len(set(valid)) / len(valid) if valid else 0.0
    return validity, uniqueness


def train_baseline_generator(
    train_smiles: Sequence[str],
    val_smiles: Optional[Sequence[str]] = None,
    checkpoint_path: str | Path = "checkpoints/baseline_gru.pt",
    history_path: Optional[str | Path] = "checkpoints/baseline_history.json",
    config: Optional[TrainConfig] = None,
) -> tuple[SmilesGRU, SmilesTokenizer, list[dict]]:
    """Train the baseline SMILES GRU via supervised next-token prediction."""
    cfg = config or TrainConfig()
    set_seed(cfg.seed)
    device = resolve_device(cfg.device)

    all_for_vocab = list(train_smiles) + (list(val_smiles) if val_smiles else [])
    expanded_train = enumerate_smiles_dataset(train_smiles, augment_factor=cfg.augment_factor, seed=cfg.seed)

    if cfg.resume_from is not None and Path(cfg.resume_from).exists():
        model, tokenizer, prev_meta = load_checkpoint(cfg.resume_from, device=device)
        best_score = float(prev_meta.get("best_loss", float("inf")))
    else:
        tokenizer = SmilesTokenizer.build_vocab(all_for_vocab + expanded_train)
        model_cfg = ModelConfig(
            vocab_size=tokenizer.vocab_size,
            embed_dim=cfg.embed_dim,
            hidden_dim=cfg.hidden_dim,
            num_layers=cfg.num_layers,
            dropout=cfg.dropout,
            pad_id=tokenizer.pad_id,
        )
        model = SmilesGRU(model_cfg).to(device)
        best_score = float("inf")

    train_ds = SmilesDataset(expanded_train, tokenizer, max_seq_len=cfg.max_seq_len)
    train_loader = DataLoader(
        train_ds,
        batch_size=min(cfg.batch_size, max(1, len(train_ds))),
        shuffle=True,
        collate_fn=lambda b: _collate_batch(b, tokenizer.pad_id),
    )

    val_loader = None
    if val_smiles:
        val_ds = SmilesDataset(val_smiles, tokenizer, max_seq_len=cfg.max_seq_len)
        if len(val_ds) > 0:
            val_loader = DataLoader(
                val_ds,
                batch_size=min(cfg.batch_size, len(val_ds)),
                shuffle=False,
                collate_fn=lambda b: _collate_batch(b, tokenizer.pad_id),
            )

    optimizer = torch.optim.Adam(model.parameters(), lr=cfg.lr)
    history: list[dict] = []

    for epoch in range(1, cfg.epochs + 1):
        model.train()
        running_loss = 0.0
        batches = 0
        for x, y in train_loader:
            x, y = x.to(device), y.to(device)
            optimizer.zero_grad()
            loss = model.compute_nll_loss(x, y)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), cfg.grad_clip)
            optimizer.step()
            running_loss += float(loss.item())
            batches += 1

        train_loss = running_loss / max(1, batches)
        val_loss = _evaluate_loss(model, val_loader, device)
        monitor_loss = val_loss if val_loss is not None else train_loss

        record = {
            "epoch": epoch,
            "train_loss": round(train_loss, 5),
            "val_loss": round(val_loss, 5) if val_loss is not None else None,
        }
        history.append(record)

        if monitor_loss <= best_score:
            best_score = monitor_loss
            save_checkpoint(
                path=checkpoint_path,
                model=model,
                tokenizer=tokenizer,
                extra_metadata={
                    "model_name": "Baseline GRU (Model A)",
                    "train_config": asdict(cfg),
                    "best_epoch": epoch,
                    "best_loss": round(best_score, 5),
                },
            )

    # Reload best weights to evaluate final sample validity
    ckpt = torch.load(Path(checkpoint_path), map_location=device, weights_only=False)
    model.load_state_dict(ckpt["model_state_dict"])
    validity, uniqueness = _quick_sample_metrics(
        model, tokenizer, num_samples=cfg.sample_eval_count, max_len=cfg.max_seq_len, device=device
    )
    if history:
        history[-1]["sample_validity"] = round(validity, 4)
        history[-1]["sample_uniqueness"] = round(uniqueness, 4)

    if history_path is not None:
        hp = Path(history_path)
        hp.parent.mkdir(parents=True, exist_ok=True)
        with hp.open("w", encoding="utf-8") as f:
            json.dump(history, f, indent=2)

    return model, tokenizer, history


def main() -> None:
    parser = argparse.ArgumentParser(description="Train baseline SMILES GRU generator")
    parser.add_argument("--data-dir", type=str, default="data/processed", help="Directory containing train.csv & val.csv")
    parser.add_argument("--checkpoint", type=str, default="checkpoints/baseline_gru.pt", help="Output checkpoint path")
    parser.add_argument("--history", type=str, default="checkpoints/baseline_history.json", help="Training history JSON")
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--embed-dim", type=int, default=128)
    parser.add_argument("--hidden-dim", type=int, default=256)
    parser.add_argument("--num-layers", type=int, default=2)
    parser.add_argument("--augment-factor", type=int, default=1, help="Randomized SMILES multiplier per molecule")
    parser.add_argument("--resume", type=str, default=None, help="Optional checkpoint path to warm-start from")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    splits = load_processed_splits(args.data_dir)
    if not splits["train"]:
        raise FileNotFoundError(f"No training SMILES found in {args.data_dir}/train.csv. Run preprocess first.")

    cfg = TrainConfig(
        epochs=args.epochs,
        batch_size=args.batch_size,
        lr=args.lr,
        embed_dim=args.embed_dim,
        hidden_dim=args.hidden_dim,
        num_layers=args.num_layers,
        augment_factor=args.augment_factor,
        resume_from=args.resume,
        seed=args.seed,
    )
    _, _, history = train_baseline_generator(
        train_smiles=splits["train"],
        val_smiles=splits.get("val"),
        checkpoint_path=args.checkpoint,
        history_path=args.history,
        config=cfg,
    )
    print(json.dumps(history[-1] if history else {}, indent=2))


if __name__ == "__main__":
    main()
