"""GRU autoregressive SMILES sequence generator and checkpoint utilities."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Optional, Sequence

import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.distributions import Categorical

from .tokenizer import SmilesTokenizer


@dataclass
class ModelConfig:
    """Configuration for the SmilesGRU architecture."""

    vocab_size: int
    embed_dim: int = 128
    hidden_dim: int = 256
    num_layers: int = 2
    dropout: float = 0.1
    pad_id: int = 0


class SmilesGRU(nn.Module):
    """Multi-layer GRU sequence model for SMILES next-token prediction and RL sampling."""

    def __init__(self, config: ModelConfig) -> None:
        super().__init__()
        self.config = config
        self.embedding = nn.Embedding(
            num_embeddings=config.vocab_size,
            embedding_dim=config.embed_dim,
            padding_idx=config.pad_id,
        )
        gru_dropout = config.dropout if config.num_layers > 1 else 0.0
        self.gru = nn.GRU(
            input_size=config.embed_dim,
            hidden_size=config.hidden_dim,
            num_layers=config.num_layers,
            batch_first=True,
            dropout=gru_dropout,
        )
        self.dropout = nn.Dropout(config.dropout)
        self.fc_out = nn.Linear(config.hidden_dim, config.vocab_size)

    def forward(
        self,
        input_ids: torch.Tensor,
        hidden: Optional[torch.Tensor] = None,
    ) -> tuple[torch.Tensor, torch.Tensor]:
        """Run forward pass over token IDs `(B, T)` returning `(logits, hidden)`."""
        emb = self.dropout(self.embedding(input_ids))
        output, next_hidden = self.gru(emb, hidden)
        logits = self.fc_out(self.dropout(output))
        return logits, next_hidden

    def compute_nll_loss(self, input_ids: torch.Tensor, target_ids: torch.Tensor) -> torch.Tensor:
        """Compute cross-entropy next-token prediction loss ignoring `<PAD>` tokens."""
        logits, _ = self.forward(input_ids)
        loss = F.cross_entropy(
            logits.reshape(-1, self.config.vocab_size),
            target_ids.reshape(-1),
            ignore_index=self.config.pad_id,
        )
        return loss

    def sample_with_log_probs(
        self,
        batch_size: int,
        start_id: int,
        end_id: int,
        pad_id: int,
        unk_id: Optional[int] = None,
        max_len: int = 100,
        temperature: float = 1.0,
        device: Optional[torch.device] = None,
        prefix_token_ids: Optional[Sequence[int]] = None,
        syntax_spec: Optional[dict[str, Any]] = None,
    ) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        """Autoregressively sample sequences and collect per-step log-probs and action masks.

        If `prefix_token_ids` is provided, generation is seeded after those tokens,
        and the returned `sequences` include the prefix while `log_probs`/`action_mask`
        cover only the newly sampled tokens (with 0.0 over prefix positions).

        Returns:
            sequences: `(batch_size, T)` generated token IDs (excluding initial `<START>`).
            log_probs: `(batch_size, T)` log-probability of each sampled token.
            action_mask: `(batch_size, T)` float mask (`1.0` through `<END>`, `0.0` after).
        """
        if device is None:
            device = next(self.parameters()).device

        temp = max(float(temperature), 1e-6)
        prefix_list = list(prefix_token_ids) if prefix_token_ids else []
        init_seq = [start_id] + prefix_list
        curr_input = torch.tensor(init_seq, dtype=torch.long, device=device).unsqueeze(0).expand(batch_size, -1)
        hidden: Optional[torch.Tensor] = None
        finished = torch.zeros(batch_size, dtype=torch.bool, device=device)

        sampled_tokens: list[torch.Tensor] = []
        sampled_log_probs: list[torch.Tensor] = []
        step_masks: list[torch.Tensor] = []

        for pid in prefix_list:
            sampled_tokens.append(torch.full((batch_size,), pid, dtype=torch.long, device=device))
            sampled_log_probs.append(torch.zeros(batch_size, dtype=torch.float32, device=device))
            step_masks.append(torch.zeros(batch_size, dtype=torch.float32, device=device))

        forbidden_ids = [pad_id, start_id]
        if unk_id is not None:
            forbidden_ids.append(unk_id)

        paren_depth = torch.zeros(batch_size, dtype=torch.long, device=device)
        ring_map: dict[str, int] = syntax_spec.get("ring_ids", {}) if syntax_spec else {}
        open_rings = {d: torch.zeros(batch_size, dtype=torch.bool, device=device) for d in ring_map}
        open_paren_id = syntax_spec.get("open_paren_id") if syntax_spec else None
        close_paren_id = syntax_spec.get("close_paren_id") if syntax_spec else None
        bond_ids: list[int] = syntax_spec.get("bond_ids", []) if syntax_spec else []

        if syntax_spec is not None and prefix_list:
            for pid in prefix_list:
                if open_paren_id is not None and pid == open_paren_id:
                    paren_depth = paren_depth + 1
                elif close_paren_id is not None and pid == close_paren_id:
                    paren_depth = torch.clamp(paren_depth - 1, min=0)
                for d, rid in ring_map.items():
                    if pid == rid:
                        open_rings[d] = ~open_rings[d]

        remaining_steps = max(1, max_len - len(prefix_list))
        for step_idx in range(remaining_steps):
            logits, hidden = self.forward(curr_input, hidden)
            step_logits = logits[:, -1, :] / temp
            for fid in forbidden_ids:
                step_logits[:, fid] = -1e9

            if syntax_spec is not None:
                if step_idx == 0 and not prefix_list:
                    step_logits[:, end_id] = -1e9
                    if close_paren_id is not None:
                        step_logits[:, close_paren_id] = -1e9
                    for bid in bond_ids:
                        step_logits[:, bid] = -1e9
                    for rid in ring_map.values():
                        step_logits[:, rid] = -1e9
                if close_paren_id is not None:
                    no_open_paren = paren_depth == 0
                    step_logits[no_open_paren, close_paren_id] = -1e9
                if step_idx < remaining_steps - 1:
                    has_open_ring = torch.zeros(batch_size, dtype=torch.bool, device=device)
                    for r_tensor in open_rings.values():
                        has_open_ring = has_open_ring | r_tensor
                    unclosed = (paren_depth > 0) | has_open_ring
                    step_logits[unclosed, end_id] = -1e9

            dist = Categorical(logits=step_logits)
            next_token = dist.sample()
            step_lp = dist.log_prob(next_token)

            active = ~finished
            mask_t = active.float()

            if syntax_spec is not None:
                if open_paren_id is not None:
                    paren_depth = paren_depth + ((next_token == open_paren_id) & active).long()
                if close_paren_id is not None:
                    paren_depth = torch.clamp(paren_depth - ((next_token == close_paren_id) & active).long(), min=0)
                for d, rid in ring_map.items():
                    open_rings[d] = open_rings[d] ^ ((next_token == rid) & active)

            # Pad tokens for already-finished sequences to keep decoded SMILES clean
            masked_token = torch.where(active, next_token, torch.full_like(next_token, pad_id))
            sampled_tokens.append(masked_token)
            sampled_log_probs.append(step_lp * mask_t)
            step_masks.append(mask_t)

            finished = finished | (next_token == end_id)
            if finished.all():
                break
            curr_input = masked_token.unsqueeze(1)

        sequences = torch.stack(sampled_tokens, dim=1)
        log_probs = torch.stack(sampled_log_probs, dim=1)
        action_mask = torch.stack(step_masks, dim=1)
        return sequences, log_probs, action_mask

    def compute_sequence_log_probs(
        self,
        generated_sequences: torch.Tensor,
        action_mask: torch.Tensor,
        start_id: int,
        pad_id: Optional[int] = None,
        unk_id: Optional[int] = None,
        temperature: float = 1.0,
    ) -> torch.Tensor:
        """Evaluate exact summed log-probabilities of `generated_sequences` under this model."""
        batch_size = generated_sequences.size(0)
        start_col = torch.full(
            (batch_size, 1),
            start_id,
            dtype=torch.long,
            device=generated_sequences.device,
        )
        decoder_input = torch.cat([start_col, generated_sequences[:, :-1]], dim=1)
        logits, _ = self.forward(decoder_input)
        step_logits = logits / max(float(temperature), 1e-6)
        step_logits[:, :, start_id] = -1e9
        if pad_id is not None:
            step_logits[:, :, pad_id] = -1e9
        if unk_id is not None:
            step_logits[:, :, unk_id] = -1e9
        log_probs_all = F.log_softmax(step_logits, dim=-1)
        token_lps = log_probs_all.gather(dim=-1, index=generated_sequences.unsqueeze(-1)).squeeze(-1)
        return (token_lps * action_mask).sum(dim=1)


def save_checkpoint(
    path: str | Path,
    model: SmilesGRU,
    tokenizer: SmilesTokenizer,
    extra_metadata: Optional[dict[str, Any]] = None,
) -> None:
    """Save model state, config, tokenizer vocab, and metadata into a single `.pt` file."""
    out_path = Path(path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "model_state_dict": model.state_dict(),
        "model_config": asdict(model.config),
        "tokenizer_vocab": tokenizer.to_dict(),
        "metadata": extra_metadata or {},
    }
    torch.save(payload, out_path)


def load_checkpoint(
    path: str | Path,
    device: str | torch.device = "cpu",
) -> tuple[SmilesGRU, SmilesTokenizer, dict[str, Any]]:
    """Load a saved SmilesGRU checkpoint, returning `(model, tokenizer, metadata)`."""
    ckpt = torch.load(Path(path), map_location=device, weights_only=False)
    config = ModelConfig(**ckpt["model_config"])
    tokenizer = SmilesTokenizer.from_dict(ckpt["tokenizer_vocab"])
    model = SmilesGRU(config)
    model.load_state_dict(ckpt["model_state_dict"])
    model.to(device)
    return model, tokenizer, ckpt.get("metadata", {})
