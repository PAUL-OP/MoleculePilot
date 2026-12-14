"""Temperature-conditioned OPERA vapour pressure & volatility class predictor."""

from __future__ import annotations

import argparse
import json
import zipfile
from pathlib import Path
from typing import Any

import numpy as np
from rdkit import Chem
from sklearn.metrics import classification_report, confusion_matrix

from .common import (
    DESCRIPTOR_NAMES,
    FP_BITS,
    FP_RADIUS,
    PropertyPrediction,
    featurize_molecule,
    load_predictor_artifact,
    predict_from_artifact,
    prepare_property_dataset,
    save_predictor_artifact,
    scaffold_split,
    train_rf_regressor,
)

DEFAULT_OPERA_ZIP = Path(__file__).resolve().parent.parent.parent.parent / "data" / "raw" / "OPERA_Data.zip"
DEFAULT_VP_MODEL = (
    Path(__file__).resolve().parent.parent.parent.parent / "checkpoints" / "predictors" / "volatility_rf.pkl"
)


def _classify_volatility(log_vp: float, low_thresh: float, high_thresh: float) -> str:
    if log_vp < low_thresh:
        return "Low"
    if log_vp < high_thresh:
        return "Medium"
    return "High"


def _load_opera_vp_records(zip_path: str | Path) -> list[tuple[str, float, float]]:
    tmp_dir = Path(zip_path).parent / "opera_tmp"
    sdf_path = tmp_dir / "VP_QR.sdf"
    if not sdf_path.exists():
        tmp_dir.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(zip_path) as zf:
            zf.extract("VP_QR.sdf", tmp_dir)

    records: list[tuple[str, float, float]] = []
    for mol in Chem.SDMolSupplier(str(sdf_path)):
        if mol is None or not mol.HasProp("LogVP"):
            continue
        try:
            vp_val = float(mol.GetProp("LogVP"))
        except ValueError:
            continue
        temp_c = 25.0
        if mol.HasProp("VP Temperature"):
            try:
                temp_c = float(mol.GetProp("VP Temperature"))
            except ValueError:
                temp_c = 25.0
        smi = mol.GetProp("Canonical_QSARr") if mol.HasProp("Canonical_QSARr") else Chem.MolToSmiles(mol)
        records.append((smi, vp_val, temp_c))
    return records


def train_volatility_predictor(
    opera_zip: str | Path = DEFAULT_OPERA_ZIP,
    output_path: str | Path = DEFAULT_VP_MODEL,
    seed: int = 42,
) -> dict[str, Any]:
    """Train temperature-conditioned vapour pressure (`log10 mmHg`) predictor + tertile class metrics."""
    records = _load_opera_vp_records(opera_zip)
    clean_df, prep_stats = prepare_property_dataset(records, drop_multi_component=True)
    train_df, val_df, test_df = scaffold_split(clean_df, seed=seed)

    model, scaler, metrics = train_rf_regressor(train_df, val_df, test_df, use_temperature=True, seed=seed)

    # Data-driven tertile thresholds computed strictly on training split
    q33, q66 = np.quantile(train_df["target"].to_numpy(), [1 / 3, 2 / 3])
    low_thresh, high_thresh = float(round(q33, 4)), float(round(q66, 4))

    # Evaluate derived volatility class precision/recall/F1 & confusion matrix on held-out test split
    xs_te = []
    y_true_cls = []
    for _, row in test_df.iterrows():
        feat = featurize_molecule(str(row["SMILES"]), extra_features=[float(row["temperature_c"])])
        if feat is not None:
            xs_te.append(feat)
            y_true_cls.append(_classify_volatility(float(row["target"]), low_thresh, high_thresh))
    x_te = np.stack(xs_te)
    x_te[:, FP_BITS:] = scaler.transform(x_te[:, FP_BITS:])
    y_pred_vals = model.predict(x_te)
    y_pred_cls = [_classify_volatility(float(v), low_thresh, high_thresh) for v in y_pred_vals]

    labels = ["Low", "Medium", "High"]
    cls_report = classification_report(y_true_cls, y_pred_cls, labels=labels, output_dict=True, zero_division=0)
    cm = confusion_matrix(y_true_cls, y_pred_cls, labels=labels).tolist()

    metadata = {
        "property_name": "volatility_vapour_pressure",
        "units": "log10(mmHg)",
        "conditions": "Temperature-conditioned (°C)",
        "model_name": "RandomForestRegressor (n=120)",
        "dataset_source": "OPERA VP_QR (PHYSPROP curated)",
        "features": {
            "fp_type": "Morgan",
            "radius": FP_RADIUS,
            "bits": FP_BITS,
            "descriptors": DESCRIPTOR_NAMES + ["temperature_c"],
        },
        "class_thresholds_log10_mmHg": {"low_lt": low_thresh, "high_ge": high_thresh, "labels": labels},
        "preprocessing": prep_stats,
        "metrics": {
            **metrics,
            "test_classification_report": cls_report,
            "test_confusion_matrix": {"labels": labels, "matrix": cm},
        },
        "seed": seed,
    }
    save_predictor_artifact(output_path, model, scaler, metadata)
    load_predictor_artifact.cache_clear()
    return metadata


def predict_volatility(
    smiles: str,
    temperature_c: float = 25.0,
    model_path: str | Path = DEFAULT_VP_MODEL,
) -> PropertyPrediction:
    """Predict vapour pressure (`log10 mmHg`) and tertile volatility class at `temperature_c`."""
    pred = predict_from_artifact(
        smiles=smiles,
        artifact_path=model_path,
        property_name="volatility_vapour_pressure",
        units="log10(mmHg)",
        conditions=f"{temperature_c:.1f} °C",
        extra_features=[float(temperature_c)],
    )
    if not pred.is_valid or pred.value is None:
        return pred

    art = load_predictor_artifact(str(model_path))
    thresh = art["metadata"].get("class_thresholds_log10_mmHg", {}) if art else {}
    low_t = float(thresh.get("low_lt", -3.0))
    high_t = float(thresh.get("high_ge", 0.0))
    cat = _classify_volatility(pred.value, low_t, high_t)
    return PropertyPrediction(
        property_name=pred.property_name,
        value=pred.value,
        units=pred.units,
        conditions=pred.conditions,
        is_valid=True,
        model_name=pred.model_name,
        dataset_source=pred.dataset_source,
        category=cat,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train OPERA vapour pressure / volatility predictor")
    parser.add_argument("--opera-zip", type=str, default=str(DEFAULT_OPERA_ZIP))
    parser.add_argument("--output", type=str, default=str(DEFAULT_VP_MODEL))
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    print(json.dumps(train_volatility_predictor(args.opera_zip, args.output, args.seed), indent=2))
