"""Train and evaluate local domain-specialized SmilesGRU checkpoints (no GitHub push)."""

from __future__ import annotations

import argparse
import copy
import json
import sys
from pathlib import Path

import torch

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.generation.generate import generate_from_model
from src.generation.model import load_checkpoint, save_checkpoint
from src.generation.train import resolve_device, set_seed
from src.reinforcement_learning.domain_rewards import (
    DOMAIN_SPECS,
    compute_domain_batch_rewards,
)
from src.reinforcement_learning.reward import ScaffoldMemory


def evaluate_model(model, tokenizer, domain: str, device, num_samples: int = 80, seed: int = 123) -> dict[str, float]:
    smiles = generate_from_model(
        model=model,
        tokenizer=tokenizer,
        num_samples=num_samples,
        temperature=1.0,
        seed=seed,
        device=device,
    )
    _, _, _, metrics = compute_domain_batch_rewards(smiles, domain=domain, scaffold_memory=None)
    return metrics


def train_domain(
    domain: str,
    prior_path: Path,
    out_path: Path,
    iterations: int,
    batch_size: int,
    lr: float,
    kl_coef: float,
    seed: int,
) -> dict:
    set_seed(seed)
    device = resolve_device("auto")
    agent, tokenizer, _ = load_checkpoint(prior_path, device=device)

    prior = copy.deepcopy(agent).to(device)
    prior.eval()
    for p in prior.parameters():
        p.requires_grad_(False)

    print(f"\n=== [{domain}] Evaluating baseline prior ===")
    before = evaluate_model(agent, tokenizer, domain=domain, device=device)
    print(json.dumps(before, indent=2))

    optimizer = torch.optim.Adam(agent.parameters(), lr=lr)
    scaffold_memory = ScaffoldMemory(max_allowed_count=3, penalty_scale=0.08)
    baseline: float | None = None

    for step in range(1, iterations + 1):
        agent.train()
        seqs, token_log_probs, action_mask = agent.sample_with_log_probs(
            batch_size=batch_size,
            start_id=tokenizer.start_id,
            end_id=tokenizer.end_id,
            pad_id=tokenizer.pad_id,
            unk_id=tokenizer.unk_id,
            max_len=100,
            temperature=1.0,
            device=device,
        )
        decoded = [tokenizer.decode(row.tolist(), strip_special_tokens=True) for row in seqs]
        rewards_list, _, _, metrics = compute_domain_batch_rewards(
            decoded, domain=domain, scaffold_memory=scaffold_memory
        )
        rewards = torch.tensor(rewards_list, dtype=torch.float32, device=device)
        batch_mean = float(rewards.mean().item())
        baseline = batch_mean if baseline is None else 0.9 * baseline + 0.1 * batch_mean

        advantages = rewards - baseline
        seq_log_probs = (token_log_probs * action_mask).sum(dim=1)
        pg_loss = -(advantages.detach() * seq_log_probs).mean()

        with torch.no_grad():
            prior_lps = prior.compute_sequence_log_probs(
                seqs,
                action_mask,
                start_id=tokenizer.start_id,
                pad_id=tokenizer.pad_id,
                unk_id=tokenizer.unk_id,
                temperature=1.0,
            )
        kl_pen = (seq_log_probs - prior_lps).pow(2).mean()
        loss = pg_loss + kl_coef * kl_pen

        optimizer.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(agent.parameters(), 5.0)
        optimizer.step()

        if step == 1 or step % max(1, iterations // 5) == 0 or step == iterations:
            print(
                f"[{domain}] step {step:3d}/{iterations} | "
                f"valid={metrics['validity']:.2f} | "
                f"domain={metrics['mean_domain_score']:.3f} | "
                f"reward={metrics['mean_reward']:.3f} | "
                f"scaff={int(metrics['unique_scaffolds'])}"
            )

    save_checkpoint(
        out_path,
        agent,
        tokenizer,
        extra_metadata={"domain": domain, "iterations": iterations},
    )
    after = evaluate_model(agent, tokenizer, domain=domain, device=device)
    print(f"=== [{domain}] After RL ===")
    print(json.dumps(after, indent=2))
    return {"domain": domain, "checkpoint": str(out_path), "before": before, "after": after}


def main() -> None:
    parser = argparse.ArgumentParser(description="Train domain-specialized MoleculePilot RL checkpoints locally")
    parser.add_argument(
        "--domain",
        choices=["all", *DOMAIN_SPECS.keys()],
        default="all",
    )
    parser.add_argument("--prior", type=Path, default=PROJECT_ROOT / "checkpoints" / "baseline_gru.pt")
    parser.add_argument("--iterations", type=int, default=80)
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--lr", type=float, default=4e-4)
    parser.add_argument("--kl-coef", type=float, default=0.03)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    domains = list(DOMAIN_SPECS.keys()) if args.domain == "all" else [args.domain]
    summary = []
    for d in domains:
        out_ckpt = PROJECT_ROOT / "checkpoints" / f"domain_{d}.pt"
        summary.append(
            train_domain(
                domain=d,
                prior_path=args.prior,
                out_path=out_ckpt,
                iterations=args.iterations,
                batch_size=args.batch_size,
                lr=args.lr,
                kl_coef=args.kl_coef,
                seed=args.seed,
            )
        )

    out_json = PROJECT_ROOT / "checkpoints" / "domain_summary.json"
    out_json.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"\nSaved local evaluation summary to: {out_json}")


if __name__ == "__main__":
    main()
