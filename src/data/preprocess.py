"""MOSES dataset downloading, RDKit cleaning, canonicalization, deduplication, and splitting."""

from __future__ import annotations

import argparse
import json
import random
import urllib.request
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Iterable, Optional, Sequence

import pandas as pd

from src.chemistry.validate import canonicalize_smiles

DEFAULT_MOSES_URLS = {
    "train": "https://media.githubusercontent.com/media/molecularsets/moses/master/data/train.csv",
    "test": "https://media.githubusercontent.com/media/molecularsets/moses/master/data/test.csv",
}

# Diverse curated drug-like & organic SMILES for offline quick-start & smoke tests
StarterMolecules: list[str] = [
    "O", "C", "CC", "CCC", "CCCC", "CCO", "CC(=O)O", "CC(=O)OC", "c1ccccc1", "Cc1ccccc1",
    "c1ccc(O)cc1", "c1ccc(N)cc1", "c1ccc(Cl)cc1", "c1ccc(F)cc1", "c1ccc(Br)cc1",
    "CC(=O)Nc1ccc(O)cc1",
    "CC(=O)Oc1ccccc1C(=O)O",
    "CC(C)Cc1ccc(C(C)C(=O)O)cc1",
    "Cn1cnc2c1c(=O)n(C)c(=O)n2C",
    "COc1ccc2nc(S(N)(=O)=O)sc2c1",
    "Cc1ccc(C(=O)O)cc1", "COc1ccccc1", "COc1ccc(OC)cc1", "COc1ccc(C=O)cc1",
    "c1ccncc1", "c1cccnc1", "c1cncnc1", "c1cn[nH]c1", "c1ccoc1", "c1ccsc1",
    "c1ccc2ccccc2c1", "c1ccc2[nH]ccc2c1", "c1ccc2ncccc2c1", "c1ccc2occc2c1",
    "O=C(O)c1ccccc1", "O=C(N)c1ccccc1", "N#Cc1ccccc1", "O=[N+]([O-])c1ccccc1",
    "CC(=O)c1ccccc1", "O=Cc1ccccc1", "NCc1ccccc1", "OCc1ccccc1",
    "CN(C)c1ccccc1", "CCOC(=O)c1ccccc1", "CCOc1ccccc1", "CS(=O)(=O)c1ccccc1",
    "Nc1ccc(S(N)(=O)=O)cc1",
    "Cc1ccc(S(N)(=O)=O)cc1",
    "O=C(O)c1cccnc1", "O=C(O)c1ccncc1", "Nc1ccccn1", "COc1cccnc1",
    "Clc1ccc(Cl)cc1", "Fc1ccc(F)cc1", "FC(F)(F)c1ccccc1", "FC(F)(F)c1ccc(N)cc1",
    "CCN(CC)CC", "C1CCCCC1", "C1CCNCC1", "C1CCOCC1", "C1COCCN1", "C1CCN(C)CC1",
    "O=C1CCCCN1", "O=C1CCCNC1", "CC1CCCCC1", "OC1CCCCC1", "NC1CCCCC1",
    "O=C(O)C1CCCCC1", "CC(=O)NC1CCCCC1", "c1ccc(C2CCCCC2)cc1",
    "c1ccc(-c2ccccc2)cc1", "c1ccc(Oc2ccccc2)cc1", "c1ccc(Nc2ccccc2)cc1",
    "c1ccc(Sc2ccccc2)cc1", "O=C(c1ccccc1)c1ccccc1", "O=C(Nc1ccccc1)c1ccccc1",
    "Cc1ccc(NC(=O)c2ccccc2)cc1", "COc1ccc(NC(=O)c2ccccc2)cc1",
    "O=C(Nc1ccc(F)cc1)c1cccnc1", "O=C(Nc1ccc(Cl)cc1)c1ccncc1",
    "Cc1cc(C)c(NC(=O)C)c(C)c1", "CC(C)NCC(O)COc1ccccc1",
    "CN1CCN(c2ccccc2)CC1", "O=C(CCCN1CCC(O)(c2ccc(Cl)cc2)CC1)c1ccc(F)cc1",
    "CC(C)(C)c1ccc(O)cc1", "CC(C)c1ccc(C)cc1O", "COc1cc(C=O)ccc1O",
    "O=C(O)Cc1ccccc1", "O=C(O)CCc1ccccc1", "NC(Cc1ccccc1)C(=O)O",
    "CC(N)C(=O)O", "NC(CO)C(=O)O", "O=C(O)C1CCCN1", "O=C(O)c1cc[nH]c1",
    "Cc1nc2ccccc2[nH]1", "c1ccc2[nH]cnc2c1", "Nc1ncnc2c1nc[nH]2",
    "Cn1cc(C(=O)O)cn1", "Cc1nnc(C)s1", "c1csc(N)n1", "Cc1onc(C)c1",
    "O=c1[nH]c(=O)c2[nH]cnc2[nH]1", "Cc1cc(=O)[nH]c(=O)[nH]1",
    "CCOc1ccc(NC(C)=O)cc1", "CC(=O)Nc1ccc(OCC)cc1", "CC(=O)Nc1ccc(F)cc1",
    "CC(=O)Nc1ccc(Cl)cc1", "CC(=O)Nc1ccc(C)cc1", "CC(=O)Nc1cccc(O)c1",
    "COc1ccc(C(=O)Nc2ccccc2)cc1", "COc1ccc(C(=O)Nc2ccc(F)cc2)cc1",
    "COc1ccc(C(=O)Nc2ccc(Cl)cc2)cc1", "COc1ccc(C(=O)Nc2cccnc2)cc1",
    "Cc1ccc(C(=O)Nc2ccc(F)cc2)cc1", "Cc1ccc(C(=O)Nc2ccc(C)cc2)cc1",
    "Cc1ccc(S(=O)(=O)Nc2ccccc2)cc1", "Cc1ccc(S(=O)(=O)Nc2ccc(C)cc2)cc1",
    "Cc1ccc(S(=O)(=O)Nc2cccnc2)cc1", "Cc1ccc(S(=O)(=O)N2CCOCC2)cc1",
    "O=S(=O)(Nc1ccccc1)c1ccccc1", "O=S(=O)(N1CCOCC1)c1ccc(F)cc1",
    "O=S(=O)(N1CCN(C)CC1)c1ccc(Cl)cc1", "O=C(O)c1ccc(S(=O)(=O)N2CCOCC2)cc1",
    "CN1CCN(C(=O)c2ccccc2)CC1", "CN1CCN(C(=O)c2ccc(F)cc2)CC1",
    "CN1CCN(C(=O)c2ccc(OC)cc2)CC1", "O=C(c1ccc(Cl)cc1)N1CCOCC1",
    "O=C(c1cccnc1)N1CCOCC1", "O=C(c1ccco1)N1CCOCC1", "O=C(c1cccs1)N1CCOCC1",
    "Fc1ccc(C(=O)N2CCCCC2)cc1", "COc1ccc(C(=O)N2CCCCC2)cc1",
    "Cc1ccc(CN2CCOCC2)cc1", "Fc1ccc(CN2CCN(C)CC2)cc1",
    "Clc1ccc(CN2CCCCC2)cc1", "COc1ccc(CN2CCOCC2)cc1",
    "CC(C)Nc1ncnc2c1ncn2C", "CCN(CC)CCNC(=O)c1ccc(N)cc1",
    "COc1cc2c(cc1OC)NC(=O)C2", "O=C1Nc2ccccc2C1=O", "O=C1c2ccccc2C(=O)N1C",
    "Cc1ccc2c(c1)OCO2", "O=C(O)c1ccc2c(c1)OCO2", "Nc1ccc2c(c1)OCO2",
    "COc1ccc(CCN)cc1OC", "c1ccc(CCN2CCOCC2)cc1", "c1ccc(CCN2CCCCC2)cc1",
    "O=C(NCCc1ccccc1)c1cccnc1", "O=C(NCCc1ccc(O)cc1)c1ccccc1",
    "Cc1noc(C(=O)Nc2ccccc2)c1", "Cc1cn(C)nc1C(=O)Nc1ccccc1",
    "Fc1ccc(-c2nc3ccccc3[nH]2)cc1", "COc1ccc(-c2nc3ccccc3[nH]2)cc1",
    "c1ccc(-c2ccncc2)cc1", "c1ccc(-c2cccnc2)cc1", "c1ccc(-c2cccs2)cc1",
    "Cc1ccc(-c2nc(C)cs2)cc1", "Nc1nc(N)nc(N)n1", "O=C(O)c1cn(C2CC2)c2cc(N3CCNCC3)c(F)cc2c1=O",
    "CC(C)(C)OC(=O)N1CCNCC1", "CC(C)(C)OC(=O)NCc1ccccc1",
    "CCOC(=O)c1ccc(N)cc1", "CCOC(=O)c1cnc2ccccc2c1",
    "CC(O)c1ccccc1", "CC(N)c1ccccc1", "CC(C)(O)c1ccccc1",
    "Cc1ccc(C(C)C)cc1", "CC(C)c1ccccc1O", "COc1ccccc1O",
    "O=C(O)c1ccccc1O", "O=C(O)c1ccc(O)cc1", "O=C(O)c1cc(O)cc(O)c1",
    "Nc1ccc(O)cc1", "Nc1ccc(OC)cc1", "Nc1ccc(Cl)cc1", "Nc1ccc(F)cc1",
    "Brc1ccc(N)cc1", "Brc1ccc(OC)cc1", "Brc1ccc(C#N)cc1",
    "N#Cc1ccc(OC)cc1", "N#Cc1ccc(F)cc1", "N#Cc1ccc(N2CCOCC2)cc1",
    "O=C(C)c1ccc(N2CCOCC2)cc1", "O=C(C)c1ccc(OC)cc1", "O=C(C)c1ccc(F)cc1",
    "Cc1cccc(C)c1NC(=O)CN(CC)CC", "CN(C)CCC(c1ccc(Cl)cc1)c1ccccn1",
    "COc1ccc2cc(C(C)C(=O)O)ccc2c1",
    "CC1=C(C(=O)O)N2C(=O)C(NC(=O)Cc3ccccc3)C2SC1",
    "Cc1c(O)cccc1C(=O)O", "COc1cc(N)ccc1OC", "Clc1cccc(Cl)c1",
    "Fc1cc(F)cc(F)c1", "Cc1cc(F)ccc1N", "Cc1cc(Cl)ccc1O",
    "O=C(Nc1ccccn1)c1ccc(F)cc1", "O=C(Nc1nccs1)c1ccccc1",
    "Cc1ccc(NC(=O)c2ccco2)cc1", "Cc1ccc(NC(=O)c2cccs2)cc1",
    "COc1ccc(NC(=O)c2cccs2)cc1", "Fc1ccc(NC(=O)c2ccco2)cc1",
    "O=C(NC1CC1)c1ccc(F)cc1", "O=C(NC1CCC1)c1ccc(Cl)cc1",
    "O=C(NC1CCCC1)c1ccccc1", "O=C(NC1CCCCC1)c1cccnc1",
    "CC1CCN(C(=O)c2ccc(F)cc2)CC1", "CC1CCN(C(=O)c2ccc(OC)cc2)CC1",
    "O=C(Cc1ccccc1)N1CCOCC1", "O=C(Cc1ccc(F)cc1)N1CCN(C)CC1",
    "O=C(Cc1ccc(Cl)cc1)NCCO", "O=C(COc1ccccc1)N1CCOCC1",
    "COc1ccccc1OCC(=O)N1CCOCC1", "Clc1ccc(OCC(=O)N2CCCCC2)cc1",
    "c1ccc(Cn2ccnc2)cc1", "c1ccc(Cn2cncn2)cc1", "Fc1ccc(Cn2ccnc2)cc1",
    "COc1ccc(Cn2ccnc2)cc1", "Cc1ccc(Cn2cncn2)cc1",
]


@dataclass
class PreprocessStats:
    """Summary statistics from SMILES preprocessing."""

    raw_count: int
    non_empty_count: int
    valid_count: int
    unique_count: int
    train_count: int
    val_count: int
    test_count: int


def download_moses(
    raw_dir: str | Path,
    splits: Sequence[str] = ("train", "test"),
    timeout: int = 60,
) -> dict[str, Path]:
    """Download official MOSES train/test CSV files into `raw_dir`."""
    out_dir = Path(raw_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    downloaded: dict[str, Path] = {}

    for split in splits:
        if split not in DEFAULT_MOSES_URLS:
            raise ValueError(f"Unknown MOSES split '{split}'. Expected one of {list(DEFAULT_MOSES_URLS)}")
        dest = out_dir / f"moses_{split}.csv"
        if not dest.exists():
            url = DEFAULT_MOSES_URLS[split]
            req = urllib.request.Request(url, headers={"User-Agent": "MoleculePilot/1.0"})
            with urllib.request.urlopen(req, timeout=timeout) as resp, dest.open("wb") as f:
                while True:
                    chunk = resp.read(1024 * 1024)
                    if not chunk:
                        break
                    f.write(chunk)
        downloaded[split] = dest
    return downloaded


def _extract_smiles_from_csv(csv_path: Path, max_rows: Optional[int] = None) -> list[str]:
    """Read SMILES column (case-insensitive) from a CSV file."""
    df = pd.read_csv(csv_path, nrows=max_rows)
    col_map = {c.lower(): c for c in df.columns}
    if "smiles" in col_map:
        col = col_map["smiles"]
    elif len(df.columns) == 1:
        col = df.columns[0]
    else:
        raise ValueError(f"Could not find a 'SMILES' column in {csv_path}. Columns: {list(df.columns)}")
    return [str(v) if pd.notna(v) else "" for v in df[col].tolist()]


def preprocess_smiles(
    raw_smiles: Iterable[str],
    deduplicate: bool = True,
) -> tuple[list[str], dict[str, int]]:
    """Clean, RDKit-validate, canonicalize, and deduplicate SMILES strings."""
    raw_list = list(raw_smiles)
    non_empty = [s.strip() for s in raw_list if isinstance(s, str) and s.strip()]

    canonical_valid: list[str] = []
    seen: set[str] = set()
    valid_count = 0

    for smi in non_empty:
        canon = canonicalize_smiles(smi)
        if canon is None:
            continue
        valid_count += 1
        if deduplicate:
            if canon in seen:
                continue
            seen.add(canon)
        canonical_valid.append(canon)

    counts = {
        "raw_count": len(raw_list),
        "non_empty_count": len(non_empty),
        "valid_count": valid_count,
        "unique_count": len(canonical_valid),
    }
    return canonical_valid, counts


def split_dataset(
    smiles_list: Sequence[str],
    train_ratio: float = 0.8,
    val_ratio: float = 0.1,
    test_ratio: float = 0.1,
    seed: int = 42,
) -> tuple[list[str], list[str], list[str]]:
    """Shuffle deterministically and split into train, val, and test lists."""
    total = train_ratio + val_ratio + test_ratio
    if abs(total - 1.0) > 1e-6:
        raise ValueError(f"Split ratios must sum to 1.0, got {total}")

    items = list(smiles_list)
    rng = random.Random(seed)
    rng.shuffle(items)

    n = len(items)
    n_train = int(n * train_ratio)
    n_val = int(n * val_ratio)
    train = items[:n_train]
    val = items[n_train : n_train + n_val]
    test = items[n_train + n_val :]
    return train, val, test


def run_preprocessing(
    output_dir: str | Path,
    input_csv: Optional[str | Path] = None,
    use_moses: bool = False,
    raw_dir: str | Path = "data/raw",
    max_rows: Optional[int] = None,
    seed: int = 42,
) -> PreprocessStats:
    """Run the full Step 1 preprocessing pipeline and save train/val/test CSVs."""
    out_path = Path(output_dir)
    out_path.mkdir(parents=True, exist_ok=True)

    if input_csv is not None:
        raw_smiles = _extract_smiles_from_csv(Path(input_csv), max_rows=max_rows)
        cleaned, counts = preprocess_smiles(raw_smiles, deduplicate=True)
        train, val, test = split_dataset(cleaned, seed=seed)
    elif use_moses:
        files = download_moses(raw_dir=raw_dir, splits=("train", "test"))
        train_raw = _extract_smiles_from_csv(files["train"], max_rows=max_rows)
        test_max = max(1, max_rows // 8) if max_rows is not None else None
        test_raw = _extract_smiles_from_csv(files["test"], max_rows=test_max)

        train_clean, train_counts = preprocess_smiles(train_raw, deduplicate=True)
        test_clean, test_counts = preprocess_smiles(test_raw, deduplicate=True)
        train_set = set(train_clean)
        test = [s for s in test_clean if s not in train_set]

        rng = random.Random(seed)
        shuffled_train = list(train_clean)
        rng.shuffle(shuffled_train)
        n_val = max(1, int(len(shuffled_train) * 0.1))
        val = shuffled_train[:n_val]
        train = shuffled_train[n_val:]

        counts = {
            "raw_count": train_counts["raw_count"] + test_counts["raw_count"],
            "non_empty_count": train_counts["non_empty_count"] + test_counts["non_empty_count"],
            "valid_count": train_counts["valid_count"] + test_counts["valid_count"],
            "unique_count": len(train) + len(val) + len(test),
        }
    else:
        raw_smiles = StarterMolecules[:max_rows] if max_rows is not None else StarterMolecules
        cleaned, counts = preprocess_smiles(raw_smiles, deduplicate=True)
        train, val, test = split_dataset(cleaned, seed=seed)

    pd.DataFrame({"SMILES": train}).to_csv(out_path / "train.csv", index=False)
    pd.DataFrame({"SMILES": val}).to_csv(out_path / "val.csv", index=False)
    pd.DataFrame({"SMILES": test}).to_csv(out_path / "test.csv", index=False)

    stats = PreprocessStats(
        raw_count=counts["raw_count"],
        non_empty_count=counts["non_empty_count"],
        valid_count=counts["valid_count"],
        unique_count=counts["unique_count"],
        train_count=len(train),
        val_count=len(val),
        test_count=len(test),
    )
    with (out_path / "stats.json").open("w", encoding="utf-8") as f:
        json.dump(asdict(stats), f, indent=2)
    return stats


def load_processed_splits(processed_dir: str | Path) -> dict[str, list[str]]:
    """Load preprocessed train/val/test SMILES lists from `processed_dir`."""
    base = Path(processed_dir)
    splits: dict[str, list[str]] = {}
    for name in ("train", "val", "test"):
        path = base / f"{name}.csv"
        if path.exists():
            df = pd.read_csv(path)
            splits[name] = [str(s) for s in df["SMILES"].dropna().tolist()]
        else:
            splits[name] = []
    return splits


def main() -> None:
    parser = argparse.ArgumentParser(description="Preprocess molecular SMILES dataset for MoleculePilot")
    parser.add_argument("--input-csv", type=str, default=None, help="Path to custom CSV containing a SMILES column")
    parser.add_argument("--use-moses", action="store_true", help="Download and preprocess official MOSES dataset")
    parser.add_argument("--raw-dir", type=str, default="data/raw", help="Directory for raw downloaded CSVs")
    parser.add_argument("--output-dir", type=str, default="data/processed", help="Directory for train/val/test CSVs")
    parser.add_argument("--max-rows", type=int, default=None, help="Optional cap on number of rows to read")
    parser.add_argument("--seed", type=int, default=42, help="Random seed for dataset splitting")
    args = parser.parse_args()

    stats = run_preprocessing(
        output_dir=args.output_dir,
        input_csv=args.input_csv,
        use_moses=args.use_moses,
        raw_dir=args.raw_dir,
        max_rows=args.max_rows,
        seed=args.seed,
    )
    print(json.dumps(asdict(stats), indent=2))


if __name__ == "__main__":
    main()
