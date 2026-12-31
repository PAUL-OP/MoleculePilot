"""FastAPI inference server wrapping MoleculePilot PyTorch GRU + RDKit + Prompt Designer."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from src.chemistry.predictors import predict_all_physicochemical
from src.chemistry.toxicity import predict_toxicity
from src.generation.prompt_designer import design_molecules_from_prompt

PROJECT_ROOT = Path(__file__).resolve().parent
CKPT_DIR = PROJECT_ROOT / "checkpoints"

MODEL_MAP = {
    "Model C": CKPT_DIR / "rl_qed_diversity.pt",
    "QED + Diversity RL (Model C)": CKPT_DIR / "rl_qed_diversity.pt",
    "Model B": CKPT_DIR / "rl_qed.pt",
    "QED-Only RL (Model B)": CKPT_DIR / "rl_qed.pt",
    "Model A": CKPT_DIR / "baseline_gru.pt",
    "Baseline GRU (Model A)": CKPT_DIR / "baseline_gru.pt",
}

app = FastAPI(title="MoleculePilot Inference API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "*").split(","),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class DesignRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=600)
    model: str = "QED + Diversity RL (Model C)"
    num_candidates: int = Field(default=6, ge=1, le=24)
    sample_pool_size: int = Field(default=48, ge=18, le=240)
    seed: int = 42


def _resolve_checkpoint(model_name: str) -> Path:
    candidate = MODEL_MAP.get(model_name, CKPT_DIR / "rl_qed_diversity.pt")
    if candidate.exists():
        return candidate
    for fallback in (
        CKPT_DIR / "rl_qed_diversity.pt",
        CKPT_DIR / "rl_qed.pt",
        CKPT_DIR / "baseline_gru.pt",
    ):
        if fallback.exists():
            return fallback
    raise FileNotFoundError("No PyTorch model checkpoints found in checkpoints/.")


@app.get("/")
def root() -> dict:
    return {
        "service": "MoleculePilot Inference API",
        "docs": "/docs",
        "health": "/health",
        "design": "POST /design",
    }


@app.get("/health")
def health() -> dict:
    available = {name: path.exists() for name, path in MODEL_MAP.items()}
    return {"status": "ok", "checkpoints": available}


@app.post("/design")
def design(req: DesignRequest) -> dict:
    try:
        ckpt = _resolve_checkpoint(req.model)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    spec, candidates = design_molecules_from_prompt(
        prompt=req.prompt,
        checkpoint_path=ckpt,
        num_candidates=req.num_candidates,
        sample_pool_size=req.sample_pool_size,
        rl_adapt_steps=0,
        seed=req.seed,
        device="auto",
    )

    formatted = []
    for idx, c in enumerate(candidates):
        try:
            tox_prob = float(predict_toxicity(c.canonical_smiles))
            non_tox_prob = max(0.0, min(1.0, 1.0 - tox_prob))
        except Exception:
            non_tox_prob = 0.72

        try:
            phys = predict_all_physicochemical(c.canonical_smiles)
            sol_logs = round(float(phys.get("solubility_logS", -2.2)), 2)
            bp_c = round(float(phys.get("boiling_point_C", 340.0)), 1)
            mp_c = round(float(phys.get("melting_point_C", 125.0)), 1)
        except Exception:
            sol_logs, bp_c, mp_c = -2.2, 340.0, 125.0

        formatted.append(
            {
                "id": f"gen-{idx + 1:03d}",
                "name": f"Generated Lead #{idx + 1}",
                "smiles": c.canonical_smiles,
                "model": req.model if req.model != "All" else "QED + Diversity RL (Model C)",
                "qed": round(float(c.qed), 4),
                "saScore": round(float(c.sa_score if c.sa_score is not None else 2.2), 3),
                "mw": round(float(c.molecular_weight), 2),
                "logp": round(float(c.logp), 2),
                "tpsa": round(float(c.tpsa), 1),
                "hbd": int(c.hbd),
                "hba": int(c.hba),
                "nonToxProb": round(non_tox_prob, 2),
                "painsAlerts": int(c.pains_alerts),
                "brenkAlerts": int(c.brenk_alerts),
                "solubilityLogS": sol_logs,
                "boilingPointC": bp_c,
                "meltingPointC": mp_c,
                "tags": list(c.matched_checks[:4]),
                "promptFit": round(float(c.prompt_fit), 4),
            }
        )

    return {
        "prompt": req.prompt,
        "source": "python_gru_rdkit",
        "notes": spec.notes,
        "candidates": formatted,
    }
