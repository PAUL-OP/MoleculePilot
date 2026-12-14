"""OPERA curated boiling point (°C at 760 mmHg) predictor."""

from __future__ import annotations

import argparse
import json
import zipfile
from pathlib import Path
from typing import Any

from rdkit import Chem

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

DEFAULT_OPERA_ZIP = Path(__file__).resolve().parent.parent.parent.parent / "data" / "raw" / "OPERA_Data.zip"
DEFAULT_BP_MODEL = (
    Path(__file__).resolve().parent.parent.parent.parent / "checkpoints" / "predictors" / "boiling_point_rf.pkl"
)


def _load_opera_bp_records(zip_path: str | Path) -> list[tuple[str, float]]:
    tmp_dir = Path(zip_path).parent / "opera_tmp"
    sdf_path = tmp_dir / "BP_QR.sdf"
    if not sdf_path.exists():
        tmp_dir.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(zip_path) as zf:
            zf.extract("BP_QR.sdf", tmp_dir)

    records: list[tuple[str, float]] = []
    for mol in Chem.SDMolSupplier(str(sdf_path)):
        if mol is None or not mol.HasProp("BP"):
            continue
        try:
            bp_val = float(mol.GetProp("BP"))
        except ValueError:
            continue
        smi = mol.GetProp("Canonical_QSARr") if mol.HasProp("Canonical_QSARr") else Chem.MolToSmiles(mol)
        records.append((smi, bp_val))
    return records


def train_boiling_point_predictor(
    opera_zip: str | Path = DEFAULT_OPERA_ZIP,
    output_path: str | Path = DEFAULT_BP_MODEL,
    seed: int = 42,
) -> dict[str, Any]:
    """Train and evaluate OPERA Boiling Point (°C at 760 mmHg) predictor under scaffold split."""
    records = _load_opera_bp_records(opera_zip)
    clean_df, prep_stats = prepare_property_dataset(records, drop_multi_component=True)
    train_df, val_df, test_df = scaffold_split(clean_df, seed=seed)

    model, scaler, metrics = train_rf_regressor(train_df, val_df, test_df, use_temperature=False, seed=seed)
    metadata = {
        "property_name": "boiling_point",
        "units": "°C",
        "conditions": "760 mmHg (1 atm)",
        "model_name": "RandomForestRegressor (n=120)",
        "dataset_source": "OPERA BP_QR (PHYSPROP curated)",
        "features": {"fp_type": "Morgan", "radius": FP_RADIUS, "bits": FP_BITS, "descriptors": DESCRIPTOR_NAMES},
        "preprocessing": prep_stats,
        "metrics": metrics,
        "seed": seed,
    }
    save_predictor_artifact(output_path, model, scaler, metadata)
    load_predictor_artifact.cache_clear()
    return metadata


def predict_boiling_point(
    smiles: str,
    model_path: str | Path = DEFAULT_BP_MODEL,
) -> PropertyPrediction:
    """Predict normal boiling point (`°C` at `760 mmHg`)."""
    return predict_from_artifact(
        smiles=smiles,
        artifact_path=model_path,
        property_name="boiling_point",
        units="°C",
        conditions="760 mmHg (1 atm)",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train OPERA boiling point predictor")
    parser.add_argument("--opera-zip", type=str, default=str(DEFAULT_OPERA_ZIP))
    parser.add_argument("--output", type=str, default=str(DEFAULT_BP_MODEL))
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    print(json.dumps(train_boiling_point_predictor(args.opera_zip, args.output, args.seed), indent=2))
