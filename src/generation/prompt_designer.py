"""Prompt-guided molecular design: NL constraint parsing, scaffold seeding, scoring, and micro-RL adaptation."""

from __future__ import annotations

import copy
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional, Sequence

import pandas as pd
import torch
from rdkit import Chem

from src.chemistry.fingerprints import compute_morgan_fingerprint, compute_pairwise_diversity
from src.chemistry.properties import MoleculeProperties, calculate_properties
from src.chemistry.validate import parse_smiles

from .generate import generate_from_model
from .model import SmilesGRU, load_checkpoint
from .tokenizer import SmilesTokenizer
from .train import resolve_device, set_seed

# Maps common chemical motif words to (SMARTS, optional seed SMILES prefix)
MOTIF_LIBRARY: dict[str, tuple[str, Optional[str]]] = {
    "benzene": ("c1ccccc1", "c1ccccc1"),
    "phenyl": ("c1ccccc1", "c1ccccc1"),
    "pyridine": ("c1ccncc1", "c1ccncc1"),
    "pyrimidine": ("c1cncnc1", "c1cncnc1"),
    "indole": ("c1ccc2[nH]ccc2c1", "c1ccc2[nH]ccc2c1"),
    "thiophene": ("c1ccsc1", "c1ccsc1"),
    "furan": ("c1ccoc1", "c1ccoc1"),
    "morpholine": ("C1COCCN1", None),
    "piperazine": ("C1CNCCN1", None),
    "piperidine": ("C1CCNCC1", None),
    "sulfonamide": ("S(=O)(=O)N", None),
    "amide": ("C(=O)N", None),
    "ester": ("C(=O)O[C,c]", None),
    "carboxylic acid": ("C(=O)[OX2H1]", None),
    "carboxyl": ("C(=O)[OX2H1]", None),
    "hydroxyl": ("[OX2H]", None),
    "hydroxy": ("[OX2H]", None),
    "oh group": ("[OX2H]", None),
    "alcohol": ("[OX2H]", None),
    "phenol": ("c[OX2H]", None),
    "ketone": ("[CX3](=[OX1])([#6])[#6]", None),
    "amine": ("[NX3;H2,H1;!$(NC=O)]", None),
    "fluorine": ("F", None),
    "fluorinated": ("F", None),
    "fluoro": ("F", None),
    "chlorine": ("Cl", None),
    "chloro": ("Cl", None),
    "nitrile": ("C#N", None),
    "cyano": ("C#N", None),
    "trifluoromethyl": ("C(F)(F)F", None),
    "cf3": ("C(F)(F)F", None),
    "aspirin": ("O=C(O)c1ccccc1OC(C)=O", "O=C(O)c1ccccc1"),
    "ibuprofen": ("CC(C)Cc1ccc(C(C)C(=O)O)cc1", "CC(C)Cc1ccccc1"),
    "caffeine": ("Cn1cnc2c1c(=O)n(C)c(=O)n2C", None),
}


@dataclass
class DesignSpec:
    """Structured molecular design goals parsed from a user prompt."""

    raw_prompt: str
    mw_min: Optional[float] = None
    mw_max: Optional[float] = None
    logp_min: Optional[float] = None
    logp_max: Optional[float] = None
    tpsa_max: Optional[float] = None
    hbd_max: Optional[int] = None
    hba_max: Optional[int] = None
    target_qed: float = 0.70
    prefer_low_qed: bool = False
    prefer_easy_synthesis: bool = False
    require_clean_alerts: bool = False
    require_lipinski: bool = False
    required_motifs: list[tuple[str, str]] = field(default_factory=list)
    seed_smiles: Optional[str] = None
    notes: list[str] = field(default_factory=list)


@dataclass
class DesignedCandidate:
    """Ranked candidate molecule annotated with prompt-fit diagnostics."""

    canonical_smiles: str
    prompt_fit: float
    qed: float
    sa_score: Optional[float]
    molecular_weight: float
    logp: float
    hbd: int
    hba: int
    tpsa: float
    pains_alerts: int
    brenk_alerts: int
    lipinski_violations: int
    diversity: float
    matched_checks: list[str]
    missed_checks: list[str]


def _extract_range_or_bound(text: str, keyword_pattern: str) -> tuple[Optional[float], Optional[float]]:
    """Parse numeric bounds like 'MW < 350', 'MW between 200 and 350', 'LogP around 2'."""
    num = r"(-?\d+(?:\.\d+)?)"
    m_between = re.search(rf"{keyword_pattern}\s*(?:between|from)?\s*{num}\s*(?:and|to|-)\s*{num}", text)
    if m_between:
        lo, hi = float(m_between.group(1)), float(m_between.group(2))
        return min(lo, hi), max(lo, hi)

    m_lt = re.search(rf"{keyword_pattern}\s*(?:<=|<|under|below|less than|max)\s*{num}", text)
    if m_lt:
        return None, float(m_lt.group(1))

    m_gt = re.search(rf"{keyword_pattern}\s*(?:>=|>|above|over|greater than|min)\s*{num}", text)
    if m_gt:
        return float(m_gt.group(1)), None

    m_around = re.search(rf"{keyword_pattern}\s*(?:around|near|~|=|of)?\s*{num}", text)
    if m_around:
        center = float(m_around.group(1))
        span = max(0.75, abs(center) * 0.25)
        return center - span, center + span

    return None, None


def parse_design_prompt(prompt: str) -> DesignSpec:
    """Parse a natural-language molecule request into RDKit-verifiable constraints."""
    text = prompt.strip()
    lower = text.lower()
    spec = DesignSpec(raw_prompt=text)

    mw_lo, mw_hi = _extract_range_or_bound(lower, r"(?:mw|molecular weight|mass)")
    spec.mw_min, spec.mw_max = mw_lo, mw_hi

    lp_lo, lp_hi = _extract_range_or_bound(lower, r"(?:log\s*p|clogp|lipophilicity)")
    spec.logp_min, spec.logp_max = lp_lo, lp_hi

    _, tpsa_hi = _extract_range_or_bound(lower, r"(?:tpsa|polar surface area)")
    spec.tpsa_max = tpsa_hi

    _, hbd_hi = _extract_range_or_bound(lower, r"(?:hbd|h-bond donors?|hydrogen bond donors?)")
    if hbd_hi is not None:
        spec.hbd_max = int(hbd_hi)

    _, hba_hi = _extract_range_or_bound(lower, r"(?:hba|h-bond acceptors?|hydrogen bond acceptors?)")
    if hba_hi is not None:
        spec.hba_max = int(hba_hi)

    _, qed_val = _extract_range_or_bound(lower, r"qed")
    if qed_val is not None:
        spec.target_qed = min(0.95, max(0.3, qed_val))

    if any(k in lower for k in ("low qed", "qed low")):
        spec.prefer_low_qed = True
        spec.target_qed = min(spec.target_qed, 0.55)
        spec.notes.append(f"Low QED target (QED <= {spec.target_qed:.2f})")

    if any(k in lower for k in ("small", "compact", "fragment", "lightweight", "low mw", "mw low")):
        if spec.mw_max is None:
            spec.mw_max = 300.0
        spec.notes.append("Small/compact molecule (MW <= 300)")

    if any(k in lower for k in ("large", "high mw", "mw high")):
        if spec.mw_min is None:
            spec.mw_min = 300.0
        spec.notes.append(f"Larger molecule (MW >= {spec.mw_min:.0f})")

    if any(k in lower for k in ("drug-like", "druglike", "high qed", "lead-like", "potent")):
        spec.target_qed = max(spec.target_qed, 0.78)
        spec.require_lipinski = True
        spec.notes.append(f"Drug-like objective (target QED >= {spec.target_qed:.2f}, Lipinski)")

    if any(k in lower for k in ("oral", "bioavailable")):
        spec.require_lipinski = True
        if spec.tpsa_max is None:
            spec.tpsa_max = 140.0
        spec.notes.append("Oral bioavailability (Lipinski Ro5, TPSA <= 140)")

    if any(k in lower for k in ("cns", "brain", "bbb", "blood-brain")):
        spec.tpsa_max = min(spec.tpsa_max, 90.0) if spec.tpsa_max is not None else 90.0
        spec.mw_max = min(spec.mw_max, 400.0) if spec.mw_max is not None else 400.0
        spec.hbd_max = min(spec.hbd_max, 3) if spec.hbd_max is not None else 3
        spec.notes.append("CNS/BBB profile (MW <= 400, TPSA <= 90, HBD <= 3)")

    if any(k in lower for k in ("soluble", "hydrophilic", "polar", "water-soluble", "low logp", "logp low", "low log p", "log p low")):
        cap = 1.5 if any(k in lower for k in ("low logp", "logp low", "low log p", "log p low")) else 2.5
        spec.logp_max = min(spec.logp_max, cap) if spec.logp_max is not None else cap
        spec.notes.append(f"Soluble / low-LogP profile (LogP <= {spec.logp_max:.1f})")

    if any(k in lower for k in ("lipophilic", "hydrophobic", "membrane")):
        spec.logp_min = max(spec.logp_min, 2.0) if spec.logp_min is not None else 2.0
        spec.notes.append(f"Lipophilic profile (LogP >= {spec.logp_min:.1f})")

    if any(k in lower for k in ("safe", "non-toxic", "nontoxic", "low toxicity", "clean", "no pains", "no alerts")):
        spec.require_clean_alerts = True
        spec.notes.append("MedChem safety filter (0 PAINS & 0 Brenk alerts)")

    if any(k in lower for k in ("easy to synthesize", "synthesizable", "synthetic", "low sa", "simple")):
        spec.prefer_easy_synthesis = True
        spec.notes.append("Synthetic accessibility (SA score <= 4.0)")

    # Detect explicit SMILES seed like `seed c1ccncc1` or `from `c1ccccc1``
    m_seed = re.search(r"(?:starting from|from|seed|scaffold|core)\s+`?([A-Za-z0-9@+\-\[\]\(\)=#$\\/%]+)`?", text)
    if m_seed:
        candidate_smi = m_seed.group(1)
        if any(c in candidate_smi for c in ("1", "=", "(", "c", "C", "N", "O")) and parse_smiles(candidate_smi) is not None:
            spec.seed_smiles = candidate_smi
            spec.notes.append(f"Scaffold seed: `{candidate_smi}`")

    # Match chemical motifs in text
    seen_smarts: set[str] = set()
    for motif_name, (smarts, default_seed) in sorted(MOTIF_LIBRARY.items(), key=lambda kv: -len(kv[0])):
        if re.search(rf"\b{re.escape(motif_name)}\b", lower):
            if smarts not in seen_smarts:
                spec.required_motifs.append((motif_name, smarts))
                seen_smarts.add(smarts)
                spec.notes.append(f"Contains motif: {motif_name}")
            if spec.seed_smiles is None and default_seed is not None:
                spec.seed_smiles = default_seed

    if not spec.notes:
        spec.notes.append("General high-QED drug-like optimization")
    return spec


def _bound_score(val: float, lo: Optional[float], hi: Optional[float], scale: float) -> float:
    """Return 1.0 inside [lo, hi], smoothly decaying outside."""
    penalty = 0.0
    if lo is not None and val < lo:
        penalty += (lo - val) / max(scale, 1e-6)
    if hi is not None and val > hi:
        penalty += (val - hi) / max(scale, 1e-6)
    return max(0.0, 1.0 - min(1.0, penalty))


def score_candidate_against_spec(
    props: MoleculeProperties,
    spec: DesignSpec,
) -> tuple[float, list[str], list[str]]:
    """Score a valid `MoleculeProperties` against `DesignSpec` in `[0.0, 1.0]`."""
    if not props.is_valid or props.canonical_smiles is None or props.qed is None:
        return 0.0, [], ["Invalid SMILES"]

    mol = Chem.MolFromSmiles(props.canonical_smiles)
    if mol is None:
        return 0.0, [], ["Invalid SMILES"]

    scores: list[tuple[float, float]] = []  # (score, weight)
    matched: list[str] = []
    missed: list[str] = []

    if spec.prefer_low_qed:
        qed_score = _bound_score(props.qed, None, spec.target_qed, scale=0.35)
        scores.append((qed_score, 2.0))
        if props.qed <= spec.target_qed:
            matched.append(f"QED={props.qed:.2f}")
        else:
            missed.append(f"QED={props.qed:.2f} (>{spec.target_qed:.2f})")
    else:
        qed_score = min(1.0, props.qed / max(spec.target_qed, 1e-6))
        scores.append((qed_score, 2.0))
        if props.qed >= spec.target_qed - 0.05:
            matched.append(f"QED={props.qed:.2f}")
        else:
            missed.append(f"QED={props.qed:.2f} (<{spec.target_qed:.2f})")

    if spec.mw_min is not None or spec.mw_max is not None:
        assert props.molecular_weight is not None
        s = _bound_score(props.molecular_weight, spec.mw_min, spec.mw_max, scale=120.0)
        scores.append((s, 1.5))
        if s >= 0.999:
            matched.append(f"MW={props.molecular_weight:.1f}")
        else:
            missed.append(f"MW={props.molecular_weight:.1f}")

    if spec.logp_min is not None or spec.logp_max is not None:
        assert props.logp is not None
        s = _bound_score(props.logp, spec.logp_min, spec.logp_max, scale=2.0)
        scores.append((s, 1.5))
        if s >= 0.999:
            matched.append(f"LogP={props.logp:.2f}")
        else:
            missed.append(f"LogP={props.logp:.2f}")

    if spec.tpsa_max is not None and props.tpsa is not None:
        s = _bound_score(props.tpsa, None, spec.tpsa_max, scale=40.0)
        scores.append((s, 1.2))
        if s >= 0.999:
            matched.append(f"TPSA={props.tpsa:.1f}")
        else:
            missed.append(f"TPSA={props.tpsa:.1f} (>{spec.tpsa_max:.0f})")

    if spec.hbd_max is not None and props.hbd is not None:
        s = _bound_score(float(props.hbd), None, float(spec.hbd_max), scale=2.0)
        scores.append((s, 1.0))
        (matched if s >= 0.999 else missed).append(f"HBD={props.hbd}")

    if spec.hba_max is not None and props.hba is not None:
        s = _bound_score(float(props.hba), None, float(spec.hba_max), scale=3.0)
        scores.append((s, 1.0))
        (matched if s >= 0.999 else missed).append(f"HBA={props.hba}")

    if spec.require_lipinski and props.lipinski_violations is not None:
        s = 1.0 if props.lipinski_violations == 0 else max(0.0, 1.0 - 0.35 * props.lipinski_violations)
        scores.append((s, 1.5))
        if props.lipinski_violations == 0:
            matched.append("Lipinski Ro5 OK")
        else:
            missed.append(f"Lipinski violations={props.lipinski_violations}")

    if spec.require_clean_alerts:
        pains = props.pains_alerts or 0
        brenk = props.brenk_alerts or 0
        total_alerts = pains + brenk
        s = 1.0 if total_alerts == 0 else 0.0
        scores.append((s, 2.0))
        if total_alerts == 0:
            matched.append("0 PAINS/Brenk alerts")
        else:
            missed.append(f"Alerts={total_alerts} (PAINS={pains}, Brenk={brenk})")

        if props.predicted_toxicity is not None:
            non_tox = 1.0 - props.predicted_toxicity
            scores.append((non_tox, 1.5))
            if props.predicted_toxicity <= 0.45:
                matched.append(f"P(tox)={props.predicted_toxicity:.2f}")
            else:
                missed.append(f"P(tox)={props.predicted_toxicity:.2f}")

    if spec.prefer_easy_synthesis and props.sa_score is not None:
        s = 1.0 if props.sa_score <= 3.5 else max(0.0, (7.0 - props.sa_score) / 3.5)
        scores.append((s, 1.2))
        if props.sa_score <= 4.0:
            matched.append(f"SA={props.sa_score:.2f}")
        else:
            missed.append(f"SA={props.sa_score:.2f} (>4.0)")

    for motif_name, smarts in spec.required_motifs:
        pattern = Chem.MolFromSmarts(smarts)
        has_match = pattern is not None and mol.HasSubstructMatch(pattern)
        scores.append((1.0 if has_match else 0.0, 2.5))
        if has_match:
            matched.append(f"Has {motif_name}")
        else:
            missed.append(f"Missing {motif_name}")

    total_w = sum(w for _, w in scores)
    fit = sum(s * w for s, w in scores) / max(total_w, 1e-6)
    return round(float(fit), 4), matched, missed


def _adapt_model_to_prompt(
    agent: SmilesGRU,
    tokenizer: SmilesTokenizer,
    spec: DesignSpec,
    steps: int = 12,
    batch_size: int = 32,
    lr: float = 4e-4,
    max_len: int = 100,
    device: torch.device = torch.device("cpu"),
) -> SmilesGRU:
    """Run lightweight in-memory REINFORCE steps to steer generation toward `spec`."""
    adapted = copy.deepcopy(agent).to(device)
    optimizer = torch.optim.Adam(adapted.parameters(), lr=lr)
    prefix_ids = tokenizer.encode(spec.seed_smiles, add_special_tokens=False) if spec.seed_smiles else None
    running_baseline: Optional[float] = None

    for step_idx in range(steps):
        adapted.train()
        use_prefix = prefix_ids if (prefix_ids and step_idx % 2 == 0) else None
        seqs, token_lps, mask = adapted.sample_with_log_probs(
            batch_size=batch_size,
            start_id=tokenizer.start_id,
            end_id=tokenizer.end_id,
            pad_id=tokenizer.pad_id,
            unk_id=tokenizer.unk_id,
            max_len=max_len,
            temperature=1.0,
            device=device,
            prefix_token_ids=use_prefix,
        )
        decoded = [tokenizer.decode(row.tolist(), strip_special_tokens=True) for row in seqs]

        rewards: list[float] = []
        valid_fps = []
        valid_positions: list[int] = []
        fits: list[float] = []
        for i, smi in enumerate(decoded):
            props = calculate_properties(smi)
            if not props.is_valid or props.canonical_smiles is None:
                rewards.append(-0.1)
                fits.append(0.0)
                continue
            fit, _, _ = score_candidate_against_spec(props, spec)
            fits.append(fit)
            rewards.append(fit)
            valid_positions.append(i)
            valid_fps.append(compute_morgan_fingerprint(props.canonical_smiles))

        if valid_positions:
            divs = compute_pairwise_diversity(valid_fps)
            for pos, idx in enumerate(valid_positions):
                rewards[idx] = 0.8 * fits[idx] + 0.2 * divs[pos]

        r_tensor = torch.tensor(rewards, dtype=torch.float32, device=device)
        mean_r = float(r_tensor.mean().item())
        running_baseline = mean_r if running_baseline is None else 0.85 * running_baseline + 0.15 * mean_r
        adv = r_tensor - running_baseline
        seq_lps = (token_lps * mask).sum(dim=1)
        loss = -(adv.detach() * seq_lps).mean()

        optimizer.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(adapted.parameters(), 5.0)
        optimizer.step()

    adapted.eval()
    return adapted


def design_molecules_from_prompt(
    prompt: str,
    checkpoint_path: str | Path,
    num_candidates: int = 12,
    sample_pool_size: int = 120,
    rl_adapt_steps: int = 0,
    seed: int = 42,
    device: str = "auto",
) -> tuple[DesignSpec, list[DesignedCandidate]]:
    """Parse a user prompt, sample/adapt molecules, and return top ranked candidates."""
    set_seed(seed)
    dev = resolve_device(device)
    spec = parse_design_prompt(prompt)

    model, tokenizer, _ = load_checkpoint(checkpoint_path, device=dev)
    if rl_adapt_steps > 0:
        model = _adapt_model_to_prompt(
            agent=model,
            tokenizer=tokenizer,
            spec=spec,
            steps=rl_adapt_steps,
            device=dev,
        )

    temperatures = (0.85, 1.0, 1.15)
    per_temp = max(8, sample_pool_size // len(temperatures))
    raw_pool: list[str] = []

    for idx, temp in enumerate(temperatures):
        if spec.seed_smiles:
            half = max(4, per_temp // 2)
            raw_pool.extend(
                generate_from_model(
                    model, tokenizer, num_samples=half, temperature=temp, seed=seed + idx * 10,
                    device=dev, prefix_smiles=spec.seed_smiles,
                )
            )
            raw_pool.extend(
                generate_from_model(
                    model, tokenizer, num_samples=per_temp - half, temperature=temp, seed=seed + idx * 10 + 1,
                    device=dev,
                )
            )
        else:
            raw_pool.extend(
                generate_from_model(
                    model, tokenizer, num_samples=per_temp, temperature=temp, seed=seed + idx * 10, device=dev
                )
            )

    unique_props: dict[str, MoleculeProperties] = {}
    for smi in raw_pool:
        props = calculate_properties(smi)
        if props.is_valid and props.canonical_smiles is not None:
            unique_props.setdefault(props.canonical_smiles, props)

    if not unique_props:
        return spec, []

    canon_list = list(unique_props.keys())
    fps = [compute_morgan_fingerprint(c) for c in canon_list]
    divs = compute_pairwise_diversity(fps)

    ranked: list[DesignedCandidate] = []
    for canon, div_score in zip(canon_list, divs):
        props = unique_props[canon]
        fit, matched, missed = score_candidate_against_spec(props, spec)
        ranked.append(
            DesignedCandidate(
                canonical_smiles=canon,
                prompt_fit=fit,
                qed=round(props.qed or 0.0, 4),
                sa_score=round(props.sa_score, 3) if props.sa_score is not None else None,
                molecular_weight=round(props.molecular_weight or 0.0, 2),
                logp=round(props.logp or 0.0, 2),
                hbd=props.hbd or 0,
                hba=props.hba or 0,
                tpsa=round(props.tpsa or 0.0, 2),
                pains_alerts=props.pains_alerts or 0,
                brenk_alerts=props.brenk_alerts or 0,
                lipinski_violations=props.lipinski_violations or 0,
                diversity=round(div_score, 4),
                matched_checks=matched,
                missed_checks=missed,
            )
        )

    ranked.sort(key=lambda c: (c.prompt_fit, c.qed, c.diversity), reverse=True)
    return spec, ranked[:num_candidates]


def designed_candidates_to_df(candidates: Sequence[DesignedCandidate], model_name: str = "Prompt Designer") -> pd.DataFrame:
    """Convert designed candidates into a DataFrame suitable for UI display and CSV export."""
    rows = [
        {
            "SMILES": c.canonical_smiles,
            "Canonical_SMILES": c.canonical_smiles,
            "Validity": True,
            "Prompt_Fit": c.prompt_fit,
            "Molecular_Weight": c.molecular_weight,
            "LogP": c.logp,
            "HBD": c.hbd,
            "HBA": c.hba,
            "TPSA": c.tpsa,
            "SA_Score": c.sa_score,
            "PAINS_Alerts": c.pains_alerts,
            "Brenk_Alerts": c.brenk_alerts,
            "QED": c.qed,
            "Diversity": c.diversity,
            "Matched": "; ".join(c.matched_checks),
            "Model_Name": model_name,
        }
        for c in candidates
    ]
    return pd.DataFrame(rows)
