"""Independent physicochemical property predictors (BP, MP, Volatility, Aqueous Solubility)."""

from .boiling_point import predict_boiling_point, train_boiling_point_predictor
from .common import PropertyPrediction, compute_regression_metrics, featurize_molecule, prepare_property_dataset, scaffold_split
from .melting_point import predict_melting_point, train_melting_point_predictor
from .solubility import predict_solubility, train_solubility_predictor
from .volatility import predict_volatility, train_volatility_predictor


def predict_all_physicochemical(smiles: str, temperature_c: float = 25.0) -> dict[str, PropertyPrediction]:
    """Run all 4 Phase 1 physicochemical predictors on a SMILES string."""
    return {
        "boiling_point": predict_boiling_point(smiles),
        "melting_point": predict_melting_point(smiles),
        "volatility": predict_volatility(smiles, temperature_c=temperature_c),
        "solubility": predict_solubility(smiles),
    }


__all__ = [
    "PropertyPrediction",
    "compute_regression_metrics",
    "featurize_molecule",
    "prepare_property_dataset",
    "scaffold_split",
    "train_solubility_predictor",
    "predict_solubility",
    "train_boiling_point_predictor",
    "predict_boiling_point",
    "train_melting_point_predictor",
    "predict_melting_point",
    "train_volatility_predictor",
    "predict_volatility",
    "predict_all_physicochemical",
]
