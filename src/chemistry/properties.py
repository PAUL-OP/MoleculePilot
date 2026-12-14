"""RDKit molecular descriptor, QED, Synthetic Accessibility, and MedChem alert calculation."""

from __future__ import annotations

import os
import sys
from dataclasses import asdict, dataclass
from functools import lru_cache
from typing import Optional, Sequence, Union

import pandas as pd
from rdkit import Chem, RDConfig
from rdkit.Chem import Descriptors, FilterCatalog, QED, rdMolDescriptors

from .toxicity import predict_toxicity
from .validate import parse_smiles


@lru_cache(maxsize=1)
def _get_sascorer():
    """Load RDKit's built-in Synthetic Accessibility (SA) scorer."""
    sa_dir = os.path.join(RDConfig.RDContribDir, "SA_Score")
    if sa_dir not in sys.path:
        sys.path.append(sa_dir)
    import sascorer  # type: ignore

    return sascorer


@lru_cache(maxsize=1)
def _get_alert_catalogs() -> tuple[FilterCatalog.FilterCatalog, FilterCatalog.FilterCatalog]:
    """Build cached PAINS and BRENK structural alert catalogs."""
    pains_params = FilterCatalog.FilterCatalogParams()
    pains_params.AddCatalog(FilterCatalog.FilterCatalogParams.FilterCatalogs.PAINS)
    pains_cat = FilterCatalog.FilterCatalog(pains_params)

    brenk_params = FilterCatalog.FilterCatalogParams()
    brenk_params.AddCatalog(FilterCatalog.FilterCatalogParams.FilterCatalogs.BRENK)
    brenk_cat = FilterCatalog.FilterCatalog(brenk_params)
    return pains_cat, brenk_cat


@dataclass(frozen=True)
class MoleculeProperties:
    """Computed RDKit physicochemical descriptors, QED, SA score, and MedChem alerts."""

    smiles: str
    canonical_smiles: Optional[str]
    is_valid: bool
    molecular_weight: Optional[float]
    logp: Optional[float]
    hbd: Optional[int]
    hba: Optional[int]
    rotatable_bonds: Optional[int]
    tpsa: Optional[float]
    qed: Optional[float]
    sa_score: Optional[float] = None
    lipinski_violations: Optional[int] = None
    pains_alerts: Optional[int] = None
    brenk_alerts: Optional[int] = None
    predicted_toxicity: Optional[float] = None


def calculate_properties(smiles_or_mol: Union[str, Chem.Mol]) -> MoleculeProperties:
    """Calculate MW, LogP, HBD, HBA, TPSA, QED, SA score, Lipinski, and PAINS/Brenk alerts."""
    if isinstance(smiles_or_mol, Chem.Mol):
        mol = smiles_or_mol
        raw_smiles = Chem.MolToSmiles(mol, canonical=True)
    else:
        raw_smiles = smiles_or_mol if isinstance(smiles_or_mol, str) else ""
        mol = parse_smiles(raw_smiles)

    if mol is None:
        return MoleculeProperties(
            smiles=raw_smiles,
            canonical_smiles=None,
            is_valid=False,
            molecular_weight=None,
            logp=None,
            hbd=None,
            hba=None,
            rotatable_bonds=None,
            tpsa=None,
            qed=None,
            sa_score=None,
            lipinski_violations=None,
            pains_alerts=None,
            brenk_alerts=None,
        )

    canonical = Chem.MolToSmiles(mol, canonical=True)
    mw = float(Descriptors.MolWt(mol))
    logp = float(Descriptors.MolLogP(mol))
    hbd = int(rdMolDescriptors.CalcNumHBD(mol))
    hba = int(rdMolDescriptors.CalcNumHBA(mol))
    rot_bonds = int(rdMolDescriptors.CalcNumRotatableBonds(mol))
    tpsa = float(rdMolDescriptors.CalcTPSA(mol))
    qed_val = float(QED.qed(mol))

    try:
        sa_val = float(_get_sascorer().calculateScore(mol))
    except Exception:
        sa_val = None

    lipinski = int(mw > 500.0) + int(logp > 5.0) + int(hbd > 5) + int(hba > 10)
    pains_cat, brenk_cat = _get_alert_catalogs()
    pains_cnt = len(pains_cat.GetMatches(mol))
    brenk_cnt = len(brenk_cat.GetMatches(mol))
    pred_tox = predict_toxicity(mol)

    return MoleculeProperties(
        smiles=raw_smiles.strip() if raw_smiles else canonical,
        canonical_smiles=canonical,
        is_valid=True,
        molecular_weight=mw,
        logp=logp,
        hbd=hbd,
        hba=hba,
        rotatable_bonds=rot_bonds,
        tpsa=tpsa,
        qed=qed_val,
        sa_score=sa_val,
        lipinski_violations=lipinski,
        pains_alerts=pains_cnt,
        brenk_alerts=brenk_cnt,
        predicted_toxicity=pred_tox,
    )


def calculate_properties_batch(smiles_list: Sequence[str]) -> list[MoleculeProperties]:
    """Calculate properties for a batch of SMILES strings."""
    return [calculate_properties(s) for s in smiles_list]


def properties_to_dataframe(props: Sequence[MoleculeProperties]) -> pd.DataFrame:
    """Convert a sequence of MoleculeProperties into a pandas DataFrame."""
    return pd.DataFrame([asdict(p) for p in props])
