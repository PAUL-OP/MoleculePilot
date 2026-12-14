"""REINFORCE policy-gradient optimization with scaffold memory, MedChem terms, and Hill-Climb replay."""

from __future__ import annotations

import argparse
import copy
import json
import random
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Optional

import torch

from src.generation.model import SmilesGRU, load_checkpoint, save_checkpoint
from src.generation.tokenizer import SmilesTokenizer
from src.generation.train import resolve_device, set_seed

from .reward import DEFAULT_TOX_CHECKPOINT, RewardConfig, ScaffoldMemory, compute_batch_rewards


@dataclass
class RLConfig:
    """Hyperparameters for REINFORCE policy-gradient training."""

    iterations: int = 150
    batch_size: int = 64
    lr: float = 5e-4
    temperature: float = 1.0
    max_len: int = 100
    alpha: float = 0.7
    beta: float = 0.3
    invalid_penalty: float = -0.1
    duplicate_penalty: float = 0.0
    sa_weight: float = 0.0
    alert_penalty: float = 0.0
    tox_weight: float = 0.0
    tox_checkpoint: str = str(DEFAULT_TOX_CHECKPOINT)
    use_scaffold_memory: bool = False
    scaffold_max_count: int = 3
    scaffold_penalty_scale: float = 0.08
    replay_size: int = 0
    replay_batch_size: int = 16
    replay_weight: float = 0.2
    constrain_syntax: bool = False
    baseline_momentum: float = 0.9
    kl_coef: float = 0.02
    grad_clip: float = 5.0
    seed: int = 42
    device: str = "auto"
    model_name: str = "QED + Diversity RL (Model C)"


def train_reinforce(
    prior_checkpoint: str | Path = "checkpoints/baseline_gru.pt",
    output_checkpoint: str | Path = "checkpoints/rl_qed_diversity.pt",
    history_path: Optional[str | Path] = "checkpoints/rl_qed_diversity_history.json",
    config: Optional[RLConfig] = None,
) -> tuple[SmilesGRU, SmilesTokenizer, list[dict]]:
    """Fine-tune a baseline SmilesGRU using REINFORCE with optional replay and MedChem rewards."""
    cfg = config or RLConfig()
    set_seed(cfg.seed)
    rng = random.Random(cfg.seed)
    device = resolve_device(cfg.device)

    agent, tokenizer, _ = load_checkpoint(prior_checkpoint, device=device)
    prior_model: Optional[SmilesGRU] = None
    if cfg.kl_coef > 0.0:
        prior_model = copy.deepcopy(agent).to(device)
        prior_model.eval()
        for param in prior_model.parameters():
            param.requires_grad_(False)

    syntax_spec = tokenizer.get_syntax_spec() if cfg.constrain_syntax else None
    optimizer = torch.optim.Adam(agent.parameters(), lr=cfg.lr)
    reward_cfg = RewardConfig(
        alpha=cfg.alpha,
        beta=cfg.beta,
        invalid_penalty=cfg.invalid_penalty,
        duplicate_penalty=cfg.duplicate_penalty,
        sa_weight=cfg.sa_weight,
        alert_penalty=cfg.alert_penalty,
        tox_weight=cfg.tox_weight,
        tox_checkpoint=cfg.tox_checkpoint,
    )
    scaffold_memory = (
        ScaffoldMemory(
            max_allowed_count=cfg.scaffold_max_count,
            penalty_scale=cfg.scaffold_penalty_scale,
        )
        if cfg.use_scaffold_memory
        else None
    )

    replay_buffer: dict[str, float] = {}
    running_baseline: Optional[float] = None
    history: list[dict] = []

    for step in range(1, cfg.iterations + 1):
        agent.train()
        seqs, token_log_probs, action_mask = agent.sample_with_log_probs(
            batch_size=cfg.batch_size,
            start_id=tokenizer.start_id,
            end_id=tokenizer.end_id,
            pad_id=tokenizer.pad_id,
            unk_id=tokenizer.unk_id,
            max_len=cfg.max_len,
            temperature=cfg.temperature,
            device=device,
            syntax_spec=syntax_spec,
        )

        decoded_smiles = [tokenizer.decode(row.tolist(), strip_special_tokens=True) for row in seqs]
        reward_res = compute_batch_rewards(decoded_smiles, config=reward_cfg, scaffold_memory=scaffold_memory)
        rewards_tensor = torch.tensor(reward_res.rewards, dtype=torch.float32, device=device)

        batch_mean_r = float(rewards_tensor.mean().item())
        if running_baseline is None:
            running_baseline = batch_mean_r
        else:
            running_baseline = (
                cfg.baseline_momentum * running_baseline + (1.0 - cfg.baseline_momentum) * batch_mean_r
            )

        advantages = rewards_tensor - running_baseline
        seq_log_probs = (token_log_probs * action_mask).sum(dim=1)
        pg_loss = -(advantages.detach() * seq_log_probs).mean()

        kl_loss_val = 0.0
        total_loss = pg_loss
        if prior_model is not None and cfg.kl_coef > 0.0:
            with torch.no_grad():
                prior_lps = prior_model.compute_sequence_log_probs(
                    seqs,
                    action_mask,
                    start_id=tokenizer.start_id,
                    pad_id=tokenizer.pad_id,
                    unk_id=tokenizer.unk_id,
                    temperature=cfg.temperature,
                )
            kl_penalty = (seq_log_probs - prior_lps).pow(2).mean()
            kl_loss_val = float(kl_penalty.item())
            total_loss = total_loss + cfg.kl_coef * kl_penalty

        # Hill-Climb replay on top valid molecules discovered so far
        if cfg.replay_size > 0:
            for is_ok, canon, r_val in zip(reward_res.valid_mask, reward_res.canonical_smiles, reward_res.rewards):
                if is_ok and canon is not None and r_val > 0.0:
                    if canon not in replay_buffer or r_val > replay_buffer[canon]:
                        replay_buffer[canon] = float(r_val)
            if len(replay_buffer) > cfg.replay_size:
                top_items = sorted(replay_buffer.items(), key=lambda kv: kv[1], reverse=True)[: cfg.replay_size]
                replay_buffer = dict(top_items)

            if cfg.replay_weight > 0.0 and len(replay_buffer) >= 4:
                rep_k = min(cfg.replay_batch_size, len(replay_buffer))
                rep_smiles = rng.sample(list(replay_buffer.keys()), rep_k)
                rep_ids, _ = tokenizer.batch_encode(rep_smiles, add_special_tokens=True, max_len=cfg.max_len + 2)
                rep_ids = rep_ids.to(device)
                if rep_ids.size(1) >= 2:
                    replay_loss = agent.compute_nll_loss(rep_ids[:, :-1], rep_ids[:, 1:])
                    total_loss = total_loss + cfg.replay_weight * replay_loss

        optimizer.zero_grad()
        total_loss.backward()
        torch.nn.utils.clip_grad_norm_(agent.parameters(), cfg.grad_clip)
        optimizer.step()

        record = {
            "iteration": step,
            "loss": round(float(total_loss.item()), 5),
            "pg_loss": round(float(pg_loss.item()), 5),
            "kl_penalty": round(kl_loss_val, 5),
            "baseline": round(running_baseline, 4),
            **reward_res.metrics,
        }
        history.append(record)

    save_checkpoint(
        path=output_checkpoint,
        model=agent,
        tokenizer=tokenizer,
        extra_metadata={
            "model_name": cfg.model_name,
            "rl_config": asdict(cfg),
            "final_metrics": history[-1] if history else {},
        },
    )

    if history_path is not None:
        hp = Path(history_path)
        hp.parent.mkdir(parents=True, exist_ok=True)
        with hp.open("w", encoding="utf-8") as f:
            json.dump(history, f, indent=2)

    return agent, tokenizer, history


def main() -> None:
    parser = argparse.ArgumentParser(description="Fine-tune MoleculePilot GRU with REINFORCE")
    parser.add_argument("--prior", type=str, default="checkpoints/baseline_gru.pt")
    parser.add_argument("--output", type=str, default="checkpoints/rl_qed_diversity.pt")
    parser.add_argument("--history", type=str, default="checkpoints/rl_qed_diversity_history.json")
    parser.add_argument("--iterations", type=int, default=150)
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--lr", type=float, default=5e-4)
    parser.add_argument("--alpha", type=float, default=0.7)
    parser.add_argument("--beta", type=float, default=0.3)
    parser.add_argument("--invalid-penalty", type=float, default=-0.1)
    parser.add_argument("--kl-coef", type=float, default=0.02)
    parser.add_argument("--sa-weight", type=float, default=0.0)
    parser.add_argument("--alert-penalty", type=float, default=0.0)
    parser.add_argument("--tox-weight", type=float, default=0.0)
    parser.add_argument("--use-scaffold-memory", action="store_true")
    parser.add_argument("--scaffold-max-count", type=int, default=3)
    parser.add_argument("--scaffold-penalty-scale", type=float, default=0.08)
    parser.add_argument("--replay-size", type=int, default=0)
    parser.add_argument("--replay-weight", type=float, default=0.2)
    parser.add_argument("--constrain-syntax", action="store_true")
    parser.add_argument("--model-name", type=str, default="QED + Diversity RL (Model C)")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    cfg = RLConfig(
        iterations=args.iterations,
        batch_size=args.batch_size,
        lr=args.lr,
        alpha=args.alpha,
        beta=args.beta,
        invalid_penalty=args.invalid_penalty,
        kl_coef=args.kl_coef,
        sa_weight=args.sa_weight,
        alert_penalty=args.alert_penalty,
        tox_weight=args.tox_weight,
        use_scaffold_memory=args.use_scaffold_memory,
        scaffold_max_count=args.scaffold_max_count,
        scaffold_penalty_scale=args.scaffold_penalty_scale,
        replay_size=args.replay_size,
        replay_weight=args.replay_weight,
        constrain_syntax=args.constrain_syntax,
        model_name=args.model_name,
        seed=args.seed,
    )
    _, _, history = train_reinforce(
        prior_checkpoint=args.prior,
        output_checkpoint=args.output,
        history_path=args.history,
        config=cfg,
    )
    print(json.dumps(history[-1] if history else {}, indent=2))


if __name__ == "__main__":
    main()
