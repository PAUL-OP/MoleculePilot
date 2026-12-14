"""ClinTox-trained neural toxicity predictor using Morgan fingerprints and RDKit descriptors."""

from __future__ import annotations

import argparse
import gzip
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Optional, Sequence, Union

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from rdkit import Chem, DataStructs
from rdkit.Chem import Descriptors, rdMolDescriptors
from torch.utils.data import DataLoader, TensorDataset

from .fingerprints import compute_morgan_fingerprint
from .validate import parse_smiles

DEFAULT_TOX_CHECKPOINT = Path(__file__).resolve().parent.parent.parent / "checkpoints" / "toxicity_clintox.pt"


class ToxicityMLP(nn.Module):
    """Lightweight MLP predicting clinical toxicity probability from FP + physicochemical features."""

    def __init__(self, input_dim: int = 2054) -> None:
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(input_dim, 256),
            nn.ReLU(),
            nn.Dropout(0.25),
            nn.Linear(256, 64),
            nn.ReLU(),
            nn.Dropout(0.15),
            nn.Linear(64, 1),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x).squeeze(-1)


def featurize_mol(smiles_or_mol: Union[str, Chem.Mol], n_bits: int = 2048) -> Optional[np.ndarray]:
    """Convert a molecule into a 2054-dim feature vector (2048 Morgan bits + 6 scaled descriptors)."""
    mol = smiles_or_mol if isinstance(smiles_or_mol, Chem.Mol) else parse_smiles(smiles_or_mol)
    if mol is None:
        return None

    fp = compute_morgan_fingerprint(mol, radius=2, n_bits=n_bits)
    if fp is None:
        return None
    fp_arr = np.zeros((n_bits,), dtype=np.float32)
    DataStructs.ConvertToNumpyArray(fp, fp_arr)

    desc = np.array(
        [
            Descriptors.MolWt(mol) / 500.0,
            Descriptors.MolLogP(mol) / 5.0,
            rdMolDescriptors.CalcNumHBD(mol) / 5.0,
            rdMolDescriptors.CalcNumHBA(mol) / 10.0,
            rdMolDescriptors.CalcTPSA(mol) / 140.0,
            rdMolDescriptors.CalcNumRotatableBonds(mol) / 10.0,
        ],
        dtype=np.float32,
    )
    return np.concatenate([fp_arr, desc])


def _roc_auc_binary(y_true: np.ndarray, y_score: np.ndarray) -> float:
    """Compute ROC-AUC without external sklearn dependency."""
    pos = y_score[y_true == 1]
    neg = y_score[y_true == 0]
    if len(pos) == 0 or len(neg) == 0:
        return 0.5
    # Exact pairwise AUC
    diff = pos[:, None] - neg[None, :]
    wins = (diff > 0).sum() + 0.5 * (diff == 0).sum()
    return float(wins / (len(pos) * len(neg)))


@dataclass
class ToxTrainMetrics:
    num_samples: int
    num_toxic: int
    val_roc_auc: float
    val_accuracy: float


def train_clintox_predictor(
    csv_path: str | Path = "data/raw/clintox.csv.gz",
    output_path: str | Path = "checkpoints/toxicity_clintox.pt",
    epochs: int = 25,
    lr: float = 1e-3,
    seed: int = 42,
) -> ToxTrainMetrics:
    """Train `ToxicityMLP` on ClinTox (`CT_TOX` label) and save checkpoint."""
    path = Path(csv_path)
    if str(path).endswith(".gz"):
        with gzip.open(path, "rt", encoding="utf-8") as f:
            df = pd.read_csv(f)
    else:
        df = pd.read_csv(path)

    features: list[np.ndarray] = []
    labels: list[float] = []
    for _, row in df.iterrows():
        smi = str(row.get("smiles", ""))
        lbl = row.get("CT_TOX")
        if pd.isna(lbl):
            continue
        feat = featurize_mol(smi)
        if feat is None:
            continue
        features.append(feat)
        labels.append(float(lbl))

    x_all = np.stack(features)
    y_all = np.array(labels, dtype=np.float32)

    rng = np.random.default_rng(seed)
    idx = rng.permutation(len(x_all))
    split = int(0.8 * len(x_all))
    tr_idx, val_idx = idx[:split], idx[split:]

    x_tr, y_tr = torch.tensor(x_all[tr_idx]), torch.tensor(y_all[tr_idx])
    x_val, y_val = torch.tensor(x_all[val_idx]), y_all[val_idx]

    torch.manual_seed(seed)
    model = ToxicityMLP(input_dim=x_all.shape[1])
    pos_count = max(1.0, float(y_tr.sum().item()))
    neg_count = max(1.0, float((1.0 - y_tr).sum().item()))
    criterion = nn.BCEWithLogitsLoss(pos_weight=torch.tensor([neg_count / pos_count]))
    optimizer = torch.optim.Adam(model.parameters(), lr=lr, weight_decay=1e-4)

    loader = DataLoader(TensorDataset(x_tr, y_tr), batch_size=64, shuffle=True)
    best_auc = -1.0
    best_state = None
    best_acc = 0.0

    for _ in range(epochs):
        model.train()
        for xb, yb in loader:
            optimizer.zero_grad()
            loss = criterion(model(xb), yb)
            loss.backward()
            optimizer.step()

        model.eval()
        with torch.no_grad():
            probs = torch.sigmoid(model(x_val)).numpy()
        auc = _roc_auc_binary(y_val, probs)
        acc = float(((probs >= 0.5).astype(np.float32) == y_val).mean())
        if auc >= best_auc:
            best_auc = auc
            best_acc = acc
            best_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}

    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    torch.save(
        {
            "state_dict": best_state or model.state_dict(),
            "input_dim": x_all.shape[1],
            "val_roc_auc": round(best_auc, 4),
            "val_accuracy": round(best_acc, 4),
        },
        out,
    )
    load_toxicity_predictor.cache_clear()
    return ToxTrainMetrics(
        num_samples=len(x_all),
        num_toxic=int(y_all.sum()),
        val_roc_auc=round(best_auc, 4),
        val_accuracy=round(best_acc, 4),
    )


@lru_cache(maxsize=4)
def load_toxicity_predictor(checkpoint_path: str | Path = DEFAULT_TOX_CHECKPOINT) -> Optional[ToxicityMLP]:
    """Load cached `ToxicityMLP` if checkpoint exists on disk."""
    p = Path(checkpoint_path)
    if not p.exists():
        return None
    payload = torch.load(p, map_location="cpu", weights_only=False)
    model = ToxicityMLP(input_dim=int(payload.get("input_dim", 2054)))
    model.load_state_dict(payload["state_dict"])
    model.eval()
    return model


@torch.no_grad()
def predict_toxicity(
    smiles_or_mol: Union[str, Chem.Mol],
    checkpoint_path: str | Path = DEFAULT_TOX_CHECKPOINT,
) -> Optional[float]:
    """Return predicted clinical toxicity probability in `[0, 1]`, or None if unavailable/invalid."""
    model = load_toxicity_predictor(str(checkpoint_path))
    if model is None:
        return None
    feat = featurize_mol(smiles_or_mol)
    if feat is None:
        return None
    logit = model(torch.tensor(feat, dtype=torch.float32).unsqueeze(0))
    return float(torch.sigmoid(logit).item())


@torch.no_grad()
def predict_toxicity_batch(
    mols: Sequence[Chem.Mol],
    checkpoint_path: str | Path = DEFAULT_TOX_CHECKPOINT,
) -> Optional[list[float]]:
    """Batch-predict toxicity probabilities in `[0, 1]` for valid RDKit Mols."""
    model = load_toxicity_predictor(str(checkpoint_path))
    if model is None or not mols:
        return None
    feats = [featurize_mol(m) for m in mols]
    valid_feats = [f for f in feats if f is not None]
    if len(valid_feats) != len(mols):
        return None
    x = torch.tensor(np.stack(valid_feats), dtype=torch.float32)
    probs = torch.sigmoid(model(x)).tolist()
    return [float(p) for p in probs]


def main() -> None:
    parser = argparse.ArgumentParser(description="Train ClinTox toxicity predictor for MoleculePilot")
    parser.add_argument("--csv", type=str, default="data/raw/clintox.csv.gz")
    parser.add_argument("--output", type=str, default="checkpoints/toxicity_clintox.pt")
    parser.add_argument("--epochs", type=int, default=25)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    metrics = train_clintox_predictor(csv_path=args.csv, output_path=args.output, epochs=args.epochs, seed=args.seed)
    print(metrics)


if __name__ == "__main__":
    main()
