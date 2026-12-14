"""Phase 1 tests: preprocessing, scaffold splitting, featurization, and property predictors."""

from pathlib import Path

from src.chemistry.fingerprints import get_murcko_scaffold
from src.chemistry.predictors.common import (
    FEATURE_DIM,
    featurize_molecule,
    prepare_property_dataset,
    scaffold_split,
)
from src.chemistry.predictors.solubility import predict_solubility, train_solubility_predictor


def test_prepare_dataset_handles_salts_duplicates_and_invalid():
    records = [
        ("CCO", -0.77),
        ("OCC", -0.81),  # canonical duplicate -> median -0.79
        ("Cl.NC(N)=N", 1.2),  # multi-component salt -> dropped
        ("INVALID_SMILES", 0.5),
        ("c1ccccc1", -2.1),
        ("c1ccncc1", 0.0),
    ]
    df, stats = prepare_property_dataset(records, drop_multi_component=True)
    assert stats["raw_count"] == 6
    assert stats["invalid_or_missing"] == 1
    assert stats["salts_or_mixtures_dropped"] == 1
    assert stats["duplicates_merged"] == 1
    assert stats["clean_unique_count"] == 3
    eth_row = df[df["SMILES"] == "CCO"].iloc[0]
    assert abs(eth_row["target"] - (-0.79)) < 1e-6


def test_scaffold_split_prevents_molecule_and_scaffold_leakage():
    records = [
        ("c1ccccc1", 1.0),
        ("Cc1ccccc1", 2.0),
        ("CCc1ccccc1", 3.0),
        ("c1ccncc1", 4.0),
        ("Cc1ccncc1", 5.0),
        ("c1ccc2[nH]ccc2c1", 6.0),
        ("c1ccoc1", 7.0),
        ("c1ccsc1", 8.0),
        ("C1CCCCC1", 9.0),
        ("C1CCNCC1", 10.0),
    ]
    df, _ = prepare_property_dataset(records)
    tr, va, te = scaffold_split(df, train_ratio=0.6, val_ratio=0.2, seed=42)

    assert len(tr) + len(va) + len(te) == len(df)
    assert set(tr["SMILES"]).isdisjoint(set(va["SMILES"]))
    assert set(tr["SMILES"]).isdisjoint(set(te["SMILES"]))
    assert set(va["SMILES"]).isdisjoint(set(te["SMILES"]))

    tr_scaffs = {get_murcko_scaffold(s) for s in tr["SMILES"] if get_murcko_scaffold(s)}
    te_scaffs = {get_murcko_scaffold(s) for s in te["SMILES"] if get_murcko_scaffold(s)}
    assert tr_scaffs.isdisjoint(te_scaffs)


def test_featurize_and_mini_predictor_roundtrip(tmp_path: Path):
    feat = featurize_molecule("CCO")
    assert feat is not None and feat.shape == (FEATURE_DIM,)
    assert featurize_molecule("INVALID(") is None

    csv_path = tmp_path / "mini_esol.csv"
    rows = [
        ("CCO", -0.77), ("CCCO", -0.40), ("CCCCO", -0.10), ("c1ccccc1", -2.15),
        ("Cc1ccccc1", -2.68), ("c1ccncc1", 0.0), ("CC(=O)O", 0.5), ("CC(=O)Oc1ccccc1C(=O)O", -1.7),
        ("COc1ccccc1", -1.9), ("Nc1ccccc1", -0.4), ("Oc1ccccc1", -0.05), ("C1CCCCC1", -3.1),
    ]
    csv_path.write_text(
        "smiles,measured log solubility in mols per litre\n"
        + "\n".join(f"{s},{v}" for s, v in rows),
        encoding="utf-8",
    )
    out_pkl = tmp_path / "sol.pkl"
    meta = train_solubility_predictor(csv_path=csv_path, output_path=out_pkl, seed=42)
    assert out_pkl.exists()
    assert "test" in meta["metrics"] and "rmse" in meta["metrics"]["test"]

    pred = predict_solubility("CCO", model_path=out_pkl)
    assert pred.is_valid and pred.value is not None
    assert pred.units == "logS (log10 mol/L)"

    bad = predict_solubility("INVALID(", model_path=out_pkl)
    assert not bad.is_valid and bad.error is not None
