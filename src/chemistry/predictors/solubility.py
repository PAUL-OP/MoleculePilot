"""ESOL aqueous solubility (logS, mol/L) predictor."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import pandas as pd

from .common import (
    DESCRIPTOR_NAMES,
    FP_BITS,
    FP_RADIUS,
    PropertyPrediction,
    load_predictor_artifact,
    predict_from_artifact,
    prepare_property_dataset,
    save_predictor_artifact,
    scaffold_split,
    train_rf_regressor,
)

DEFAULT_ESOL_CSV = Path(__file__).resolve().parent.parent.parent.parent / "data" / "raw" / "esol.csv"
DEFAULT_SOLUBILITY_MODEL = (
    Path(__file__).resolve().parent.parent.parent.parent / "checkpoints" / "predictors" / "solubility_rf.pkl"
)


def train_solubility_predictor(
    csv_path: str | Path = DEFAULT_ESOL_CSV,
    output_path: str | Path = DEFAULT_SOLUBILITY_MODEL,
    seed: int = 42,
) -> dict[str, Any]:
    """Train and evaluate an ESOL aqueous solubility (`logS`) predictor under scaffold split."""
    df_raw = pd.read_csv(csv_path)
    records = list(
        zip(
            df_raw["smiles"].tolist(),
            df_raw["measured log solubility in mols per litre"].tolist(),
        )
    )
    clean_df, prep_stats = prepare_property_dataset(records, drop_multi_component=True)
    train_df, val_df, test_df = scaffold_split(clean_df, seed=seed)

    model, scaler, metrics = train_rf_regressor(train_df, val_df, test_df, use_temperature=False, seed=seed)
    metadata = {
        "property_name": "aqueous_solubility",
        "units": "logS (log10 mol/L)",
        "conditions": "25 °C, aqueous",
        "model_name": "RandomForestRegressor (n=120)",
        "dataset_source": "ESOL (Delaney, 2004; delaney-processed.csv)",
        "features": {"fp_type": "Morgan", "radius": FP_RADIUS, "bits": FP_BITS, "descriptors": DESCRIPTOR_NAMES},
        "preprocessing": prep_stats,
        "metrics": metrics,
        "seed": seed,
    }
    save_predictor_artifact(output_path, model, scaler, metadata)
    load_predictor_artifact.cache_clear()
    return metadata


def predict_solubility(
    smiles: str,
    model_path: str | Path = DEFAULT_SOLUBILITY_MODEL,
) -> PropertyPrediction:
    """Predict aqueous solubility (`logS` in `log10 mol/L`)."""
    return predict_from_artifact(
        smiles=smiles,
        artifact_path=model_path,
        property_name="aqueous_solubility",
        units="logS (log10 mol/L)",
        conditions="25 °C, aqueous",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train ESOL aqueous solubility predictor")
    parser.add_argument("--csv", type=str, default=str(DEFAULT_ESOL_CSV))
    parser.add_argument("--output", type=str, default=str(DEFAULT_SOLUBILITY_MODEL))
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    print(json.dumps(train_solubility_predictor(args.csv, args.output, args.seed), indent=2))
