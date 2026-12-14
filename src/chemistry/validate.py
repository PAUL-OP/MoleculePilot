"""RDKit SMILES parsing, sanitization, canonicalization, and 2D rendering."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Optional, Sequence, Union

from rdkit import Chem, RDLogger
from rdkit.Chem import Draw

# Suppress noisy RDKit C++ stderr logs when validating invalid generated SMILES
RDLogger.DisableLog("rdApp.*")


@dataclass(frozen=True)
class ValidationResult:
    """Result of validating a SMILES string with RDKit."""

    input_smiles: str
    is_valid: bool
    canonical_smiles: Optional[str]
    mol: Optional[Chem.Mol]
    error: Optional[str] = None


def parse_smiles(smiles: str) -> Optional[Chem.Mol]:
    """Parse and sanitize a SMILES string into an RDKit Mol, or return None if invalid."""
    if not isinstance(smiles, str):
        return None
    cleaned = smiles.strip()
    if not cleaned:
        return None
    try:
        mol = Chem.MolFromSmiles(cleaned, sanitize=True)
        return mol
    except Exception:
        return None


def canonicalize_smiles(smiles: str) -> Optional[str]:
    """Return the canonical SMILES for a valid SMILES string, or None if invalid."""
    mol = parse_smiles(smiles)
    if mol is None:
        return None
    return Chem.MolToSmiles(mol, canonical=True)


def validate_smiles(smiles: str) -> ValidationResult:
    """Validate a SMILES string and return structured validation details."""
    if not isinstance(smiles, str) or not smiles.strip():
        return ValidationResult(
            input_smiles="" if not isinstance(smiles, str) else smiles,
            is_valid=False,
            canonical_smiles=None,
            mol=None,
            error="Empty or non-string SMILES",
        )

    cleaned = smiles.strip()
    mol = parse_smiles(cleaned)
    if mol is None:
        return ValidationResult(
            input_smiles=cleaned,
            is_valid=False,
            canonical_smiles=None,
            mol=None,
            error="Failed RDKit parsing or chemical sanitization",
        )

    canonical = Chem.MolToSmiles(mol, canonical=True)
    return ValidationResult(
        input_smiles=cleaned,
        is_valid=True,
        canonical_smiles=canonical,
        mol=mol,
        error=None,
    )


def validate_batch(smiles_list: Sequence[str]) -> list[ValidationResult]:
    """Validate a sequence of SMILES strings."""
    return [validate_smiles(s) for s in smiles_list]


def _ensure_mol(smiles_or_mol: Union[str, Chem.Mol]) -> Optional[Chem.Mol]:
    if isinstance(smiles_or_mol, Chem.Mol):
        return smiles_or_mol
    return parse_smiles(smiles_or_mol)


def mol_to_image(smiles_or_mol: Union[str, Chem.Mol], size: tuple[int, int] = (300, 300)):
    """Render a molecule as a PIL Image for display."""
    mol = _ensure_mol(smiles_or_mol)
    if mol is None:
        return None
    return Draw.MolToImage(mol, size=size)


def mol_to_svg(smiles_or_mol: Union[str, Chem.Mol], size: tuple[int, int] = (300, 220)) -> Optional[str]:
    """Render a molecule as a crisp SVG string."""
    mol = _ensure_mol(smiles_or_mol)
    if mol is None:
        return None
    drawer = Draw.rdMolDraw2D.MolDraw2DSVG(size[0], size[1])
    drawer.DrawMolecule(mol)
    drawer.FinishDrawing()
    return drawer.GetDrawingText()
