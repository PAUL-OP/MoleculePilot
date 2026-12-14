# MoleculePilot — Phase 0 Repository Audit & Baseline Freeze

**Audit Date:** 2026-12-14  
**Project Root:** `c:\Users\Acer\Desktop\MoleculePilot`  
**Git Status:** Not yet initialized (`Test-Path .git` -> `False`).

---

## 1. Implementation Audit (Brief vs. Actual Repository)

### Already Implemented
- **Model A — Baseline GRU** (`src/generation/tokenizer.py`, `model.py`, `train.py`, `generate.py`): Regex SMILES tokenizer (`Cl`, `Br`, `[bracket]`, `%10`), 2-layer `SmilesGRU` (`embed_dim=128`, `hidden_dim=256`), supervised training (`checkpoints/baseline_gru.pt`), autoregressive sampling + optional prefix seeding & syntax constraints.
- **Model B — QED-Only RL** (`src/reinforcement_learning/reward.py`, `reinforce.py`): REINFORCE with EMA baseline + prior KL (`checkpoints/rl_qed.pt`, `alpha=1.0, beta=0.0`).
- **Model C — QED + Diversity RL** (`checkpoints/rl_qed_diversity.pt`): REINFORCE with `alpha=0.80, beta=0.20`, `ScaffoldMemory` (`max_count=4`), gentle `alert_penalty=0.08`, and `tox_weight=0.05`.
- **Prompt-Based Generation** (`src/generation/prompt_designer.py`): Parses `MW`, `LogP`, `TPSA`, `HBD`, `HBA`, `QED`, qualitative tags (`small`, `drug-like`, `oral`, `cns`/`bbb`, `soluble`, `lipophilic`, `safe`/`no alerts`, `easy to synthesize`), 28+ SMARTS motifs, explicit scaffold seeds, and optional micro-RL steering.
- **Chemistry, Toxicity & Synthesizability** (`src/chemistry/validate.py`, `properties.py`, `fingerprints.py`, `toxicity.py`): RDKit sanitization, MW/LogP/HBD/HBA/TPSA/RotBonds/QED/SA Score/Lipinski/PAINS (480)/Brenk, Morgan fingerprints (radius=2, 2048 bits), Murcko scaffolds, and ClinTox `ToxicityMLP` (`checkpoints/toxicity_clintox.pt`, `val_roc_auc=0.7926`).
- **Evaluation & UI** (`src/evaluation/metrics.py`, `app/streamlit_app.py`): 3-seed benchmarking (`Validity`, `Uniqueness`, `Novelty`, `Avg QED`, `Internal Diversity`, `Scaffold Diversity`, `NN Train Sim`, `Avg SA`, `Clean Alert Rate`, `Avg Non-Tox`) + 5-page dark-theme Streamlit studio with CSV/SDF export.

### Partially Implemented
- **Synthesizability (Phase 3):** RDKit `SA_Score` is integrated in `properties.py`, `metrics.py`, `reward.py`, and `prompt_designer.py`, with UI disclaimers in `streamlit_app.py`, but lacks a dedicated `synthesizability.py` wrapper with explicit range/limitation metadata and SCScore comparison.
- **Toxicity Calibration:** `ToxicityMLP` uses `pos_weight` (~12.2×), which ranks well (`AUC 0.7926`) but shifts raw probabilities upward (`avg_non_tox ~0.50–0.61`); it does not yet report ensemble uncertainty or OOD warnings.

### Missing (Relative to Target Roadmap)
- **Phase 1:** Independent physicochemical predictors for **Boiling Point (BP)**, **Melting Point (MP)**, **Volatility / Vapour Pressure**, and **Aqueous Solubility (logS)** with curated datasets, scaffold splits, and MAE/RMSE/R² evaluation.
- **Phase 2:** Ensemble uncertainty estimation (mean + std), calibration checks, and fingerprint/similarity OOD applicability-domain warnings.
- **Phase 4:** **Model D** multi-property uncertainty-aware RL with target-interval rewards.
- **Phase 5:** Optional **NSGA-II Pareto** multi-objective optimization and Pareto front visualization.
- **Phase 6:** Unified dashboard/export extensions displaying BP/MP/volatility/solubility, uncertainty, OOD flags, and experiment manifests.

---

## 2. Frozen Baseline Results (`checkpoints/multi_seed_summary.csv`)

Evaluated across **3 random seeds (`42, 43, 44`)**, **100 samples/seed**, **MOSES 100k** (`90,000` train / `10,000` val / `12,500` test):

| Model | Validity | Uniqueness | Novelty | Avg QED | Internal Div | Unique Scaffolds | NN Train Sim | Avg SA | Clean Alerts | Avg Non-Tox |
|---|---|---|---|---|---|---|---|---|---|---|
| **Model A (Baseline GRU)** | `0.8467 ± 0.0451` | `1.0000 ± 0.0000` | `0.8296 ± 0.0537` | `0.8007 ± 0.0055` | `0.8556 ± 0.0023` | `77.67 ± 4.04` | `0.3938 ± 0.0062` | `2.2749 ± 0.0754` | `0.8735 ± 0.0374` | `0.6011 ± 0.0166` |
| **Model B (QED-Only RL)** | `0.9667 ± 0.0208` | `0.9898 ± 0.0101` | `0.7318 ± 0.0186` | `0.8686 ± 0.0031` | `0.7955 ± 0.0079` | `43.00 ± 3.00` | `0.4540 ± 0.0126` | `1.7632 ± 0.0339` | `0.9412 ± 0.0130` | `0.4907 ± 0.0391` |
| **Model C (QED+Div+Mem RL)** | `0.9233 ± 0.0473` | `0.9965 ± 0.0060` | `0.8050 ± 0.0245` | `0.8342 ± 0.0107` | `0.8308 ± 0.0037` | `84.67 ± 3.51` | `0.4197 ± 0.0067` | `2.0005 ± 0.0178` | `0.9393 ± 0.0253` | `0.6110 ± 0.0162` |

- **Verified Test Suite:** `pytest tests/ -v` -> **21 passed in 20.67s**.

---

## 3. Audit Findings: Issues & Limitations
1. **No Git Version Control:** `.git` is absent; initializing Git with `.gitignore` (excluding `data/raw/*.csv`, `__pycache__/`, `.pytest_cache/`) is recommended.
2. **Missing `scikit-learn` in `requirements.txt`:** Phase 1 Random Forest / scaffold-split baselines will need `scikit-learn` added to `requirements.txt` (or checked).
3. **Default Path Coupling:** `toxicity.py` uses `DEFAULT_TOX_CHECKPOINT` relative to repo root, and `streamlit_app.py` hard-codes `MODEL_REGISTRY` filenames.
4. **Legacy Backup Folders:** `checkpoints_13k_backup/` exists alongside `checkpoints/` (~17 MB).

---

## 4. File-Level Plan for Phase 1 (Physicochemical Property Predictors)
Adapting to the existing `src/` layout without rewriting working modules:
1. `src/chemistry/predictors/__init__.py` — Clean predictor registry & common `PropertyPrediction` dataclass (`value`, `units`, `conditions`, `model_name`, `dataset_source`, `is_valid`, `error`).
2. `src/chemistry/predictors/common.py` — Shared dataset cleaning (salt stripping, RDKit canonicalization, duplicate aggregation/removal, excluded-record logging), Murcko **scaffold splitting** (preventing duplicate SMILES across splits), and unified feature extraction (RDKit descriptors + Morgan FP).
3. `src/chemistry/predictors/solubility.py` — ESOL (`delaney-processed.csv`) aqueous solubility (`logS`, `mol/L`) Random Forest/MLP predictor + training script + MAE/RMSE/R² evaluation.
4. `src/chemistry/predictors/melting_point.py` — Curated experimental MP dataset (`°C` / `K`) predictor + training script + MAE/RMSE/R² evaluation.
5. `src/chemistry/predictors/boiling_point.py` — Curated experimental BP dataset (`°C` / `K` at 1 atm / stated pressure) predictor + training script + MAE/RMSE/R² evaluation.
6. `src/chemistry/predictors/volatility.py` — Temperature-conditioned vapour pressure / volatility predictor (`log10(VP / mmHg)` or data-driven high/medium/low classifier) + training script + metrics.
7. `tests/test_phase1_predictors.py` — Unit tests for scaffold splitting (no leakage), feature extraction, and predictor inference/metadata contracts.
