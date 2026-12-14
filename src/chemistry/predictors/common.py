"""Shared preprocessing, scaffold splitting, featurization, and evaluation for property predictors."""

from __future__ import annotations

import json
import pickle
import random
from collections import defaultdict
from dataclasses import asdict, dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any, Optional, Sequence

import numpy as np
import pandas as pd
from rdkit import Chem, DataStructs
from rdkit.Chem import Descriptors, rdMolDescriptors
from rdkit.Chem.MolStandardize import rdMolStandardize
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.preprocessing import StandardScaler

from src.chemistry.fingerprints import compute_morgan_fingerprint, get_murcko_scaffold
from src.chemistry.validate import parse_smiles

DESCRIPTOR_NAMES = [
    "MolWt",
    "MolLogP",
    "NumHBD",
    "NumHBA",
    "TPSA",
    "NumRotatableBonds",
    "RingCount",
    "NumAromaticRings",
    "FractionCSP3",
    "HeavyAtomCount",
    "MolMR",
    "BertzCT",
]
FP_BITS = 2048
FP_RADIUS = 2
FEATURE_DIM = FP_BITS + len(DESCRIPTOR_NAMES)

_LARGEST_FRAG = rdMolStandardize.LargestFragmentChooser()


@dataclass(frozen=True)
class PropertyPrediction:
    """Standardized output returned by every MoleculePilot property predictor."""

    property_name: str
    value: Optional[float]
    units: str
    conditions: str
    is_valid: bool
    model_name: str
    dataset_source: str
    category: Optional[str] = None
    error: Optional[str] = None


def featurize_molecule(
    smiles_or_mol: str | Chem.Mol,
    extra_features: Optional[Sequence[float]] = None,
) -> Optional[np.ndarray]:
    """Compute 2048-bit Morgan FP + 12 RDKit descriptors (optionally appending extra features)."""
    mol = smiles_or_mol if isinstance(smiles_or_mol, Chem.Mol) else parse_smiles(smiles_or_mol)
    if mol is None:
        return None

    fp = compute_morgan_fingerprint(mol, radius=FP_RADIUS, n_bits=FP_BITS)
    if fp is None:
        return None
    fp_arr = np.zeros((FP_BITS,), dtype=np.float32)
    DataStructs.ConvertToNumpyArray(fp, fp_arr)

    desc = np.array(
        [
            float(Descriptors.MolWt(mol)),
            float(Descriptors.MolLogP(mol)),
            float(rdMolDescriptors.CalcNumHBD(mol)),
            float(rdMolDescriptors.CalcNumHBA(mol)),
            float(rdMolDescriptors.CalcTPSA(mol)),
            float(rdMolDescriptors.CalcNumRotatableBonds(mol)),
            float(rdMolDescriptors.CalcNumRings(mol)),
            float(rdMolDescriptors.CalcNumAromaticRings(mol)),
            float(rdMolDescriptors.CalcFractionCSP3(mol)),
            float(mol.GetNumHeavyAtoms()),
            float(Descriptors.MolMR(mol)),
            float(Descriptors.BertzCT(mol)),
        ],
        dtype=np.float32,
    )
    desc = np.nan_to_num(desc, nan=0.0, posinf=0.0, neginf=0.0)
    parts = [fp_arr, desc]
    if extra_features is not None:
        parts.append(np.array(list(extra_features), dtype=np.float32))
    return np.concatenate(parts)


def prepare_property_dataset(
    records: Sequence[tuple[str, float] | tuple[str, float, float]],
    drop_multi_component: bool = True,
) -> tuple[pd.DataFrame, dict[str, int]]:
    """Canonicalize SMILES, handle salts/mixtures, merge duplicates by median, and log stats.

    `records` may contain `(smiles, target)` or `(smiles, target, temperature_c)`.
    """
    has_temp = len(records[0]) == 3 if records else False
    raw_count = len(records)
    invalid_count = 0
    salt_dropped = 0

    grouped: dict[tuple[str, Optional[float]], list[float]] = defaultdict(list)

    for rec in records:
        smi = rec[0]
        target = rec[1]
        temp = float(rec[2]) if (has_temp and len(rec) >= 3 and rec[2] is not None and not np.isnan(rec[2])) else None

        if not isinstance(smi, str) or not smi.strip() or target is None or np.isnan(float(target)):
            invalid_count += 1
            continue

        mol = parse_smiles(smi)
        if mol is None:
            invalid_count += 1
            continue

        if len(Chem.GetMolFrags(mol)) > 1:
            if drop_multi_component:
                salt_dropped += 1
                continue
            mol = _LARGEST_FRAG.choose(mol)

        canon = Chem.MolToSmiles(mol, canonical=True)
        temp_key = round(temp, 2) if temp is not None else None
        grouped[(canon, temp_key)].append(float(target))

    rows = []
    merged_duplicates = 0
    for (canon, temp_key), vals in grouped.items():
        if len(vals) > 1:
            merged_duplicates += len(vals) - 1
        row: dict[str, Any] = {"SMILES": canon, "target": float(np.median(vals))}
        if has_temp:
            row["temperature_c"] = temp_key if temp_key is not None else 25.0
        rows.append(row)

    df = pd.DataFrame(rows)
    stats = {
        "raw_count": raw_count,
        "invalid_or_missing": invalid_count,
        "salts_or_mixtures_dropped": salt_dropped,
        "duplicates_merged": merged_duplicates,
        "clean_unique_count": len(df),
    }
    return df, stats


def scaffold_split(
    df: pd.DataFrame,
    train_ratio: float = 0.8,
    val_ratio: float = 0.1,
    seed: int = 42,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Split DataFrame by Bemis-Murcko scaffold so no scaffold or SMILES crosses splits."""
    scaffold_to_indices: dict[str, list[int]] = defaultdict(list)
    for idx, smi in enumerate(df["SMILES"].tolist()):
        scaff = get_murcko_scaffold(smi)
        key = scaff if scaff else f"__acyclic_{smi}"
        scaffold_to_indices[key].append(idx)

    groups = list(scaffold_to_indices.values())
    rng = random.Random(seed)
    rng.shuffle(groups)
    # Sort largest groups first after deterministic shuffle for balanced split sizes
    groups.sort(key=len, reverse=True)

    n_total = len(df)
    n_train = int(n_total * train_ratio)
    n_val = int(n_total * val_ratio)

    train_idx: list[int] = []
    val_idx: list[int] = []
    test_idx: list[int] = []

    for grp in groups:
        if len(train_idx) + len(grp) <= n_train or len(train_idx) == 0:
            train_idx.extend(grp)
        elif len(val_idx) + len(grp) <= n_val or len(val_idx) == 0:
            val_idx.extend(grp)
        else:
            test_idx.extend(grp)

    return (
        df.iloc[train_idx].reset_index(drop=True),
        df.iloc[val_idx].reset_index(drop=True),
        df.iloc[test_idx].reset_index(drop=True),
    )


def compute_regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    """Compute MAE, RMSE, and R²."""
    mae = float(mean_absolute_error(y_true, y_pred))
    rmse = float(np.sqrt(mean_squared_error(y_true, y_pred)))
    r2 = float(r2_score(y_true, y_pred)) if len(y_true) > 1 else 0.0
    return {"mae": round(mae, 4), "rmse": round(rmse, 4), "r2": round(r2, 4)}


def train_rf_regressor(
    train_df: pd.DataFrame,
    val_df: pd.DataFrame,
    test_df: pd.DataFrame,
    use_temperature: bool = False,
    n_estimators: int = 120,
    seed: int = 42,
) -> tuple[RandomForestRegressor, StandardScaler, dict[str, Any]]:
    """Fit a standardized RandomForestRegressor and evaluate on val and test splits."""

    def _build_xy(sub_df: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
        xs = []
        ys = []
        for _, row in sub_df.iterrows():
            extra = [float(row["temperature_c"])] if use_temperature else None
            feat = featurize_molecule(str(row["SMILES"]), extra_features=extra)
            if feat is not None:
                xs.append(feat)
                ys.append(float(row["target"]))
        return np.stack(xs), np.array(ys, dtype=np.float32)

    x_tr, y_tr = _build_xy(train_df)
    x_val, y_val = _build_xy(val_df)
    x_te, y_te = _build_xy(test_df)

    scaler = StandardScaler()
    x_tr_scaled = x_tr.copy()
    x_val_scaled = x_val.copy()
    x_te_scaled = x_te.copy()
    x_tr_scaled[:, FP_BITS:] = scaler.fit_transform(x_tr[:, FP_BITS:])
    x_val_scaled[:, FP_BITS:] = scaler.transform(x_val[:, FP_BITS:])
    x_te_scaled[:, FP_BITS:] = scaler.transform(x_te[:, FP_BITS:])

    model = RandomForestRegressor(
        n_estimators=n_estimators,
        max_features="sqrt",
        min_samples_leaf=2,
        n_jobs=-1,
        random_state=seed,
    )
    model.fit(x_tr_scaled, y_tr)

    metrics = {
        "train_count": len(y_tr),
        "val_count": len(y_val),
        "test_count": len(y_te),
        "val": compute_regression_metrics(y_val, model.predict(x_val_scaled)),
        "test": compute_regression_metrics(y_te, model.predict(x_te_scaled)),
    }
    return model, scaler, metrics


def save_predictor_artifact(
    output_path: str | Path,
    model: Any,
    scaler: StandardScaler,
    metadata: dict[str, Any],
) -> None:
    """Save trained model, scaler, and provenance metadata to disk."""
    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("wb") as f:
        pickle.dump({"model": model, "scaler": scaler, "metadata": metadata}, f)

    meta_path = out.with_suffix(".json")
    with meta_path.open("w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)


@lru_cache(maxsize=8)
def load_predictor_artifact(path: str) -> Optional[dict[str, Any]]:
    """Load cached predictor artifact from disk."""
    p = Path(path)
    if not p.exists():
        return None
    with p.open("rb") as f:
        return pickle.load(f)


def predict_from_artifact(
    smiles: str,
    artifact_path: str | Path,
    property_name: str,
    units: str,
    conditions: str,
    extra_features: Optional[Sequence[float]] = None,
) -> PropertyPrediction:
    """Run standardized inference for a single SMILES string."""
    art = load_predictor_artifact(str(artifact_path))
    if art is None:
        return PropertyPrediction(
            property_name=property_name,
            value=None,
            units=units,
            conditions=conditions,
            is_valid=False,
            model_name="unavailable",
            dataset_source="unavailable",
            error=f"Predictor artifact not found at {artifact_path}",
        )

    feat = featurize_molecule(smiles, extra_features=extra_features)
    if feat is None:
        return PropertyPrediction(
            property_name=property_name,
            value=None,
            units=units,
            conditions=conditions,
            is_valid=False,
            model_name=art["metadata"].get("model_name", "RandomForestRegressor"),
            dataset_source=art["metadata"].get("dataset_source", ""),
            error="Invalid SMILES string",
        )

    x = feat.reshape(1, -1).copy()
    x[:, FP_BITS:] = art["scaler"].transform(x[:, FP_BITS:])
    pred = float(art["model"].predict(x)[0])

    return PropertyPrediction(
        property_name=property_name,
        value=round(pred, 4),
        units=units,
        conditions=conditions,
        is_valid=True,
        model_name=art["metadata"].get("model_name", "RandomForestRegressor"),
        dataset_source=art["metadata"].get("dataset_source", ""),
    )
