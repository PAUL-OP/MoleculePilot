"""Export MoleculePilot SmilesGRU checkpoint to ONNX + tokenizer JSON for browser inference."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import torch
import torch.nn as nn

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.generation.model import load_checkpoint


class GruStepWrapper(nn.Module):
    """Single-step autoregressive wrapper with clean inputs/outputs for ONNX Runtime Web."""

    def __init__(self, model: nn.Module) -> None:
        super().__init__()
        self.embedding = model.embedding
        self.gru = model.gru
        self.fc_out = model.fc_out

    def forward(self, input_ids: torch.Tensor, hidden: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
        emb = self.embedding(input_ids)
        out, next_hidden = self.gru(emb, hidden)
        logits = self.fc_out(out)
        return logits, next_hidden


def export_model(
    checkpoint_path: Path,
    out_dir: Path,
    model_stem: str = "model_c",
) -> None:
    if not checkpoint_path.exists():
        raise FileNotFoundError(f"Checkpoint not found: {checkpoint_path}")

    out_dir.mkdir(parents=True, exist_ok=True)
    model, tokenizer, _ = load_checkpoint(checkpoint_path, device=torch.device("cpu"))
    model.eval()

    wrapper = GruStepWrapper(model).eval()
    cfg = model.config

    dummy_input = torch.full((1, 1), tokenizer.start_id, dtype=torch.long)
    dummy_hidden = torch.zeros((cfg.num_layers, 1, cfg.hidden_dim), dtype=torch.float32)

    onnx_path = out_dir / f"{model_stem}.onnx"
    meta_path = out_dir / f"{model_stem}_meta.json"

    torch.onnx.export(
        wrapper,
        (dummy_input, dummy_hidden),
        str(onnx_path),
        input_names=["input_ids", "hidden"],
        output_names=["logits", "next_hidden"],
        dynamic_axes={
            "input_ids": {0: "batch"},
            "hidden": {1: "batch"},
            "logits": {0: "batch"},
            "next_hidden": {1: "batch"},
        },
        opset_version=17,
        do_constant_folding=True,
        dynamo=False,
    )

    meta = {
        "model_stem": model_stem,
        "vocab_size": tokenizer.vocab_size,
        "num_layers": cfg.num_layers,
        "hidden_dim": cfg.hidden_dim,
        "start_id": tokenizer.start_id,
        "end_id": tokenizer.end_id,
        "pad_id": tokenizer.pad_id,
        "unk_id": tokenizer.unk_id,
        "token_to_id": tokenizer.token_to_id,
        "id_to_token": {str(k): v for k, v in tokenizer.id_to_token.items()},
    }
    meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")

    print(f"Exported ONNX model: {onnx_path} ({onnx_path.stat().st_size / (1024 * 1024):.2f} MB)")
    print(f"Exported metadata:   {meta_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Export SmilesGRU checkpoint to ONNX for onnxruntime-web")
    parser.add_argument("--checkpoint", type=Path, default=PROJECT_ROOT / "checkpoints" / "rl_qed_diversity.pt")
    parser.add_argument("--out-dir", type=Path, default=PROJECT_ROOT / "web" / "public" / "models")
    parser.add_argument("--stem", type=str, default="model_c")
    args = parser.parse_args()
    export_model(args.checkpoint, args.out_dir, args.stem)


if __name__ == "__main__":
    main()
