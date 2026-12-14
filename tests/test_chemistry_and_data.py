"""Phase 1 tests: RDKit validation, properties, fingerprints, and data preprocessing."""

from pathlib import Path

from src.chemistry.fingerprints import (
    compute_internal_diversity,
    compute_morgan_fingerprint,
    compute_pairwise_diversity,
    get_murcko_scaffold,
    tanimoto_similarity,
)
from src.chemistry.properties import calculate_properties, calculate_properties_batch
from src.chemistry.validate import canonicalize_smiles, mol_to_image, mol_to_svg, parse_smiles, validate_smiles
from src.data.preprocess import load_processed_splits, preprocess_smiles, run_preprocessing, split_dataset


def test_validate_and_canonicalize():
    assert parse_smiles("CCO") is not None
    assert parse_smiles("C(C") is None
    assert parse_smiles("") is None

    # Equivalent representations canonicalize identically
    assert canonicalize_smiles("OCC") == canonicalize_smiles("CCO") == "CCO"

    invalid = validate_smiles("C(C")
    assert not invalid.is_valid
    assert invalid.canonical_smiles is None


def test_properties_ethanol_and_invalid():
    props = calculate_properties("CCO")
    assert props.is_valid
    assert props.canonical_smiles == "CCO"
    assert abs(props.molecular_weight - 46.069) < 0.05
    assert props.hbd == 1
    assert props.hba == 1
    assert 0.0 <= props.qed <= 1.0

    batch = calculate_properties_batch(["CCO", "INVALID_SMILES"])
    assert len(batch) == 2
    assert batch[0].is_valid and not batch[1].is_valid
    assert batch[1].qed is None


def test_rendering_helpers():
    img = mol_to_image("c1ccccc1", size=(128, 128))
    assert img is not None
    assert img.size == (128, 128)
    svg = mol_to_svg("CCO")
    assert svg is not None and "<svg" in svg


def test_fingerprints_similarity_and_diversity():
    fp_eth = compute_morgan_fingerprint("CCO")
    fp_prop = compute_morgan_fingerprint("CCCO")
    fp_benz = compute_morgan_fingerprint("c1ccccc1")

    assert tanimoto_similarity(fp_eth, fp_eth) == 1.0
    assert tanimoto_similarity(fp_eth, fp_prop) > tanimoto_similarity(fp_eth, fp_benz)

    divs = compute_pairwise_diversity([fp_eth, fp_eth, fp_benz])
    assert len(divs) == 3
    # Identical ethanol pair has lower diversity than distinct benzene
    assert divs[2] > divs[0]

    int_div_same = compute_internal_diversity(["CCO", "CCO"])
    int_div_diff = compute_internal_diversity(["CCO", "c1ccccc1", "CC(=O)Oc1ccccc1C(=O)O"])
    assert int_div_same == 0.0
    assert int_div_diff > 0.5

    assert get_murcko_scaffold("Cc1ccccc1") == "c1ccccc1"


def test_preprocessing_deduplication_and_split(tmp_path: Path):
    raw = ["CCO", "OCC", "", "   ", "INVALID", "c1ccccc1", "CC(=O)O", "CCN", "CCC", "CCCC", "c1ccncc1", "CC(=O)N", "CO", "CN"]
    cleaned, counts = preprocess_smiles(raw, deduplicate=True)
    assert counts["raw_count"] == len(raw)
    assert counts["non_empty_count"] == 12
    assert counts["valid_count"] == 11
    assert counts["unique_count"] == 10  # CCO and OCC collapsed
    assert "CCO" in cleaned

    train, val, test = split_dataset(cleaned, seed=42)
    assert len(train) + len(val) + len(test) == len(cleaned)
    assert set(train).isdisjoint(set(val))
    assert set(train).isdisjoint(set(test))

    stats = run_preprocessing(output_dir=tmp_path / "processed", use_moses=False, max_rows=50, seed=42)
    assert stats.train_count + stats.val_count + stats.test_count == stats.unique_count
    splits = load_processed_splits(tmp_path / "processed")
    assert len(splits["train"]) == stats.train_count
