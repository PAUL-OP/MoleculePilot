"""Autoregressive SMILES generation from a trained SmilesGRU checkpoint."""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import Optional

import pandas as pd
import torch

from .model import SmilesGRU, load_checkpoint
from .tokenizer import SmilesTokenizer
from .train import resolve_device, set_seed


@torch.no_grad()
def generate_from_model(
    model: SmilesGRU,
    tokenizer: SmilesTokenizer,
    num_samples: int = 100,
    temperature: float = 1.0,
    max_len: int = 100,
    batch_size: int = 64,
    seed: Optional[int] = None,
    device: str | torch.device = "auto",
    prefix_smiles: Optional[str] = None,
    constrain_syntax: bool = False,
) -> list[str]:
    """Generate `num_samples` SMILES strings from an in-memory `SmilesGRU` model."""
    if seed is not None:
        set_seed(seed)

    dev = resolve_device(device) if isinstance(device, str) else device
    model = model.to(dev)
    model.eval()

    prefix_ids = tokenizer.encode(prefix_smiles, add_special_tokens=False) if prefix_smiles else None
    syntax_spec = tokenizer.get_syntax_spec() if constrain_syntax else None

    generated: list[str] = []
    remaining = num_samples
    while remaining > 0:
        cur_batch = min(batch_size, remaining)
        seqs, _, _ = model.sample_with_log_probs(
            batch_size=cur_batch,
            start_id=tokenizer.start_id,
            end_id=tokenizer.end_id,
            pad_id=tokenizer.pad_id,
            unk_id=tokenizer.unk_id,
            max_len=max_len,
            temperature=temperature,
            device=dev,
            prefix_token_ids=prefix_ids,
            syntax_spec=syntax_spec,
        )
        for row in seqs:
            generated.append(tokenizer.decode(row.tolist(), strip_special_tokens=True))
        remaining -= cur_batch
    return generated


def generate_molecules(
    checkpoint_path: str | Path,
    num_samples: int = 100,
    temperature: float = 1.0,
    max_len: int = 100,
    batch_size: int = 64,
    seed: Optional[int] = None,
    device: str = "auto",
    constrain_syntax: bool = False,
) -> list[str]:
    """Load a checkpoint and generate `num_samples` SMILES strings."""
    dev = resolve_device(device)
    model, tokenizer, _ = load_checkpoint(checkpoint_path, device=dev)
    return generate_from_model(
        model=model,
        tokenizer=tokenizer,
        num_samples=num_samples,
        temperature=temperature,
        max_len=max_len,
        batch_size=batch_size,
        seed=seed,
        device=dev,
        constrain_syntax=constrain_syntax,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate SMILES strings from a trained MoleculePilot model")
    parser.add_argument("--checkpoint", type=str, default="checkpoints/baseline_gru.pt")
    parser.add_argument("--num-samples", type=int, default=100)
    parser.add_argument("--temperature", type=float, default=1.0)
    parser.add_argument("--max-len", type=int, default=100)
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--output-csv", type=str, default=None, help="Optional path to save generated SMILES")
    args = parser.parse_args()

    smiles = generate_molecules(
        checkpoint_path=args.checkpoint,
        num_samples=args.num_samples,
        temperature=args.temperature,
        max_len=args.max_len,
        batch_size=args.batch_size,
        seed=args.seed,
    )
    if args.output_csv:
        out_path = Path(args.output_csv)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        pd.DataFrame({"SMILES": smiles}).to_csv(out_path, index=False)
    else:
        for s in smiles[:20]:
            print(s)
        print(f"Generated {len(smiles)} SMILES total.")


if __name__ == "__main__":
    main()
