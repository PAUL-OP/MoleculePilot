# MoleculePilot — Engineering Handoff

> **Project Root**: `c:\Users\Acer\Desktop\MoleculePilot`  
> **Architecture**: Custom PyTorch GRU SMILES Generator + RDKit Chemistry Engine + REINFORCE RL (QED vs. QED + Diversity) + Streamlit UI

---

## Phase Roadmap & Status

| Phase | Scope | Status |
|---|---|---|
| **Phase 1** | Setup, Data Preprocessing (`preprocess.py`), RDKit Chemistry (`validate.py`, `properties.py`, `fingerprints.py`) | **Done** (`5/5` tests passing) |
| **Phase 2** | SMILES Tokenizer (`tokenizer.py`), GRU Model (`model.py`), Supervised Training (`train.py`), Generation (`generate.py`) | **Done** (`3/3` tests passing) |
| **Phase 3** | Reward Function (`reward.py`) & REINFORCE RL (`reinforce.py`) for Models B & C | **Done** (`3/3` tests passing) |
| **Phase 4** | Evaluation KPIs (`metrics.py`), Pipeline Runner (`run_pipeline.py`), Streamlit UI (`streamlit_app.py`), Full Verification | **Done** (`13/13` tests passing; quick pipeline verified) |
| **Phase 5** | MOSES Dataset (`--max-rows 15000`), SMILES Augmentation, SA Score & PAINS/Brenk Alerts, Retrained Models A/B/C | **Done** (`Model C: 89% valid, 100% unique, QED 0.8431, Div 0.7845`) |
| **Phase 6** | Prompt-Guided Molecule Designer (`prompt_designer.py`), Prefix Seeding, Streamlit Prompt Tab & Tests | **Done** (`16/16` tests passing; live prompt run verified) |
| **Phase 7** | Cross-Batch `ScaffoldMemory`, NN Train Similarity, `--resume`, Multi-Seed Eval | **Done** (`18/18` tests passing) |
| **Phase 8** | Stronger MOSES Baseline (`79.3%` valid), 60-Step RL + 3-Seed Benchmark | **Done** (`multi_seed_summary.csv` generated) |
| **Phase 9** | ClinTox Toxicity MLP (`toxicity.py`), Syntax-Constrained Decoding, Hill-Climb Replay | **Done** (`21/21` tests passing; `ClinTox AUC 0.7926`) |
| **Phase 10** | Candidate Ablation (`v2` vs `v3`), Promotion of `Model C v3`, Final 3-Seed Benchmark | **Done** (`Model C: 93.0% valid, 0.8467 QED, 85.67 scaffolds`) |

---

## Phase 1 Summary (Data & Chemistry Foundation)

### Files Created
- `requirements.txt` — Core runtime and test dependencies (`torch`, `rdkit`, `streamlit`, `pandas`, `numpy`, `matplotlib`, `pillow`, `tqdm`, `pytest`).
- `src/chemistry/validate.py` — `parse_smiles`, `canonicalize_smiles`, `validate_smiles`, `validate_batch`, `mol_to_image`, `mol_to_svg`.
- `src/chemistry/properties.py` — `MoleculeProperties`, `calculate_properties` (MW, LogP, HBD, HBA, rotatable bonds, TPSA, QED), `calculate_properties_batch`, `properties_to_dataframe`.
- `src/chemistry/fingerprints.py` — `compute_morgan_fingerprint` (radius=2, 2048 bits), `tanimoto_similarity`, `compute_pairwise_diversity`, `compute_internal_diversity`, `get_murcko_scaffold`.
- `src/data/preprocess.py` — Official MOSES downloader (`download_moses`), bundled `StarterMolecules` fallback, `preprocess_smiles` (empty removal, RDKit validation, canonicalization, deduplication), 80/10/10 `split_dataset`, CLI entrypoint.
- `tests/test_chemistry_and_data.py` — Unit tests for validation, descriptor accuracy, fingerprints/diversity, and data splitting.

### Key Commands (Phase 1)
```powershell
# Preprocess built-in starter dataset
python -m src.data.preprocess --output-dir data/processed

# Preprocess official MOSES dataset (with optional row cap)
python -m src.data.preprocess --use-moses --max-rows 50000 --output-dir data/processed

# Run Phase 1 tests
pytest tests/test_chemistry_and_data.py -v
```


---

## Phase 2 Summary (Generator Architecture & Supervised Training)

### Files Created
- `src/generation/tokenizer.py` — `SmilesTokenizer` preserving multi-character atoms (`Cl`, `Br`), bracket expressions (`[nH]`, `[O-]`), two-digit rings (`%10`), and special tokens (`<PAD>`, `<START>`, `<END>`, `<UNK>`).
- `src/generation/model.py` — `ModelConfig`, `SmilesGRU`, `sample_with_log_probs` (with forbidden-token logit masking and EOS action masking), `compute_sequence_log_probs`, `save_checkpoint`, `load_checkpoint`.
- `src/generation/train.py` — `SmilesDataset`, `TrainConfig`, `train_baseline_generator` (Adam + `CrossEntropyLoss` + validation checkpointing + sample validity check).
- `src/generation/generate.py` — `generate_from_model`, `generate_molecules`, and CLI entrypoint.
- `tests/test_generation.py` — Tokenizer round-trip, GRU log-prob consistency, checkpointing, and supervised training smoke tests (`3 passed in 12.30s`).

### Key Commands (Phase 2)
```powershell
python -m src.generation.train --data-dir data/processed --epochs 30 --checkpoint checkpoints/baseline_gru.pt
python -m src.generation.generate --checkpoint checkpoints/baseline_gru.pt --num-samples 100
pytest tests/test_generation.py -v
```


---

## Phase 3 Summary (Reward System & REINFORCE RL)

### Files Created
- `src/reinforcement_learning/reward.py` — `RewardConfig`, `RewardResult`, `compute_batch_rewards` combining RDKit QED and Morgan-fingerprint Tanimoto pairwise diversity (`R = alpha * QED + beta * Diversity`) with invalid penalties.
- `src/reinforcement_learning/reinforce.py` — `RLConfig`, `train_reinforce` implementing REINFORCE with an exponential moving-average baseline `b`, proper EOS action masking, optional prior KL anchoring, and history/checkpoint logging.
- `tests/test_reinforcement_learning.py` — Verified QED-only vs. QED+diversity scoring and REINFORCE parameter updates (`3 passed in 15.82s`).

### Key Commands (Phase 3)
```powershell
# Model B: QED-only RL
python -m src.reinforcement_learning.reinforce --prior checkpoints/baseline_gru.pt --output checkpoints/rl_qed.pt --history checkpoints/rl_qed_history.json --alpha 1.0 --beta 0.0 --model-name "QED-Only RL (Model B)"

# Model C: QED + Diversity RL
python -m src.reinforcement_learning.reinforce --prior checkpoints/baseline_gru.pt --output checkpoints/rl_qed_diversity.pt --history checkpoints/rl_qed_diversity_history.json --alpha 0.7 --beta 0.3 --model-name "QED + Diversity RL (Model C)"

pytest tests/test_reinforcement_learning.py -v
```


---

## Phase 4 Summary (Evaluation, Pipeline Runner, Streamlit UI & Verification)

### Files Created
- `src/evaluation/metrics.py` — `ModelMetrics`, `evaluate_generated_molecules`, `compare_models`, `build_candidate_export_df` (standardized export columns: `SMILES`, `Canonical_SMILES`, `Validity`, `Molecular_Weight`, `LogP`, `HBD`, `HBA`, `QED`, `Diversity`, `Model_Name`), and CLI entrypoint.
- `src/run_pipeline.py` — End-to-end orchestrator (Steps 1–9) supporting `--quick` (starter dataset) and `--use-moses` modes.
- `app/streamlit_app.py` — Interactive Streamlit dashboard with **Candidate Explorer** (RDKit 2D structures, filtering, sorting), **Model Comparison** (A vs. B vs. C metrics & bar charts), **Training Curves**, **Quick Demo Setup**, and **Export Results** CSV download.
- `tests/test_evaluation_and_pipeline.py` — Evaluation KPI, export schema, and full pipeline smoke tests.
- `README.md` — Project overview, directory map, and usage instructions.

### Verified Checks & Baseline Artifacts
- **Full Test Suite**: `pytest tests/ -v` → **13 passed in 7.33s** (`tests/test_chemistry_and_data.py`, `tests/test_generation.py`, `tests/test_reinforcement_learning.py`, `tests/test_evaluation_and_pipeline.py`).
- **Streamlit Syntax & CLI Check**: `python -m py_compile app/streamlit_app.py` and `streamlit --version` (`Streamlit, version 1.68.0`) exited cleanly with code 0.
- **Quick End-to-End Pipeline Run** (`python -m src.run_pipeline --quick`, 216 starter molecules: 172 train / 21 val / 23 test, 15 supervised epochs, 25 RL iterations, 50 evaluation molecules per model):
  - Saved processed splits in `data/processed/` (`train.csv`, `val.csv`, `test.csv`, `stats.json`).
  - Saved checkpoints & histories in `checkpoints/` (`baseline_gru.pt`, `rl_qed.pt`, `rl_qed_diversity.pt`, `*_history.json`, `comparison.csv`).
  - Observed `comparison.csv` results:
    - **Baseline GRU (Model A)**: Validity `0.24`, Uniqueness `1.0000`, Novelty `0.7500`, Avg QED `0.5043`, Internal Diversity `0.8985`, Unique Scaffolds `10`
    - **QED-Only RL (Model B)**: Validity `0.58`, Uniqueness `0.3103`, Novelty `0.5556`, Avg QED `0.4604`, Internal Diversity `0.8132`, Unique Scaffolds `4`
    - **QED + Diversity RL (Model C)**: Validity `0.88`, Uniqueness `0.3864`, Novelty `0.5882`, Avg QED `0.4814`, Internal Diversity `0.8313`, Unique Scaffolds `5`

### Recommended Next Commands
```powershell
cd c:\Users\Acer\Desktop\MoleculePilot

# 1. Launch the interactive Streamlit app using the pre-trained quick checkpoints
streamlit run app/streamlit_app.py

# 2. (Optional) Train on MOSES for higher baseline syntax validity & richer chemical diversity
python -m src.run_pipeline --use-moses --max-rows 50000 --epochs 25 --rl-iterations 100 --num-eval-samples 200
```


---

## Phase 5 & Phase 6 Summary (MOSES Training, MedChem Scoring & Prompt Designer)

### Enhancements Implemented
- `src/chemistry/properties.py` — Added Synthetic Accessibility (`sa_score` via `rdkit.Contrib.SA_Score.sascorer`), `lipinski_violations`, `pains_alerts` (480 PAINS filters), and `brenk_alerts`.
- `src/generation/train.py` & `src/generation/model.py` — Added `enumerate_smiles_dataset` (random SMILES augmentation via `Chem.MolToSmiles(..., doRandom=True)`) and `prefix_token_ids` scaffold seeding in `sample_with_log_probs`.
- `src/generation/prompt_designer.py` — Natural-language constraint parser (`parse_design_prompt`), SMARTS motif matching (`MOTIF_LIBRARY`), multi-criteria scoring (`score_candidate_against_spec`), optional on-the-fly micro-RL adaptation (`_adapt_model_to_prompt`), and `design_molecules_from_prompt`.
- `app/streamlit_app.py` — Added the **Prompt Designer** tab with preset prompts, interpreted constraint badges, micro-RL adaptation slider, 2D molecule cards (Fit, QED, SA Score, Alerts), and CSV download.
- `tests/test_prompt_and_medchem.py` — Tests for SA Score, PAINS/Brenk alerts, SMILES augmentation, prefix-seeded generation, and prompt designer.

### MOSES Training & Evaluation Results (`data/raw/moses_*.csv`, 16,875 unique molecules: 13,500 train / 1,500 val / 1,875 test)
- **Baseline GRU (Model A)** (`10 epochs`, `augment_factor=2`): Validity `0.55`, Uniqueness `1.0000`, Novelty `0.9818`, Avg QED `0.8040`, Internal Diversity `0.8555`, Unique Scaffolds `51` (`0.9273`).
- **QED-Only RL (Model B)** (`40 iterations`, `alpha=1.0, beta=0.0`): Validity `0.92`, Uniqueness `0.9457`, Novelty `0.9310`, Avg QED `0.8601`, Internal Diversity `0.7461`, Unique Scaffolds `39` (`0.4239`).
- **QED + Diversity RL (Model C)** (`40 iterations`, `alpha=0.7, beta=0.3`): Validity `0.89`, Uniqueness `1.0000`, Novelty `0.9326`, Avg QED `0.8431`, Internal Diversity `0.7845`, Unique Scaffolds `48` (`0.5393`).

### Full Verification
- `pytest tests/ -v`: **16 passed in 9.09s**.
- `python -m py_compile app/streamlit_app.py`: exited 0.
- Live Prompt Designer verification on `checkpoints/rl_qed_diversity.pt` returned valid, clean (`alerts=0`) pyridine molecules with `fit=1.0`, `QED` `0.8565`–`0.9356`, `SA` `1.449`–`2.297`, `MW` `218.28`–`297.77`, and `LogP` `1.56`–`2.99`.


---

## Phase 7 & Phase 8 Summary (Priority 2: Scaffold Memory, Stronger Baseline & 3-Seed Proof)

### Enhancements Implemented
- `src/reinforcement_learning/reward.py` & `reinforce.py` — Added `ScaffoldMemory` (`use_scaffold_memory`, `scaffold_max_count`, `scaffold_penalty_scale`) to penalize repeated Murcko scaffolds across RL iterations.
- `src/generation/train.py` — Added `--resume` / `resume_from` warm-start training.
- `src/evaluation/metrics.py`, `src/run_pipeline.py`, `app/streamlit_app.py` — Added `mean_nn_train_sim` (nearest-neighbor Tanimoto similarity to train set), `evaluate_multi_seed`, and multi-seed mean ± std bar plots with error bars in Streamlit.
- `tests/test_priority2_rl_and_metrics.py` — Verified `ScaffoldMemory`, `mean_nn_train_sim`, and `evaluate_multi_seed` (`18 passed in 9.52s`).

### 3-Seed Benchmark Results (`seeds=[42, 43, 44]`, `100` molecules/seed, `checkpoints/multi_seed_summary.csv`)
| Model | Validity | Uniqueness | Novelty | Avg QED | Internal Diversity | Unique Scaffolds | NN Train Sim |
|---|---|---|---|---|---|---|---|
| **Baseline GRU (A)** | `0.7933 ± 0.0153` | `1.0000 ± 0.0000` | `0.9411 ± 0.0083` | `0.8026 ± 0.0080` | `0.8534 ± 0.0033` | `69.67 ± 2.08` | `0.4806 ± 0.0157` |
| **QED-Only RL (B)** | `0.9833 ± 0.0058` | `0.9390 ± 0.0102` | `0.9316 ± 0.0325` | `0.8855 ± 0.0090` | `0.7504 ± 0.0046` | `34.67 ± 3.51` | `0.5564 ± 0.0023` |
| **QED + Div + Memory RL (C)** | `0.8967 ± 0.0416` | `0.9922 ± 0.0136` | `0.9548 ± 0.0224` | `0.8384 ± 0.0033` | `0.8286 ± 0.0064` | `74.00 ± 6.93` | `0.5210 ± 0.0117` |


---

## Phase 9 & Phase 10 Summary (ClinTox Toxicity Predictor, Ablation & Promoted Model C)

### Implemented
- `src/chemistry/toxicity.py` — `ToxicityMLP` (2054-dim Morgan FP + physicochemical features) trained on `data/raw/clintox.csv.gz` (`1480` samples, `val_roc_auc=0.7926`, `val_accuracy=0.8818`), integrated into `properties.py`, `reward.py`, `metrics.py`, and `prompt_designer.py`.
- `src/generation/tokenizer.py` & `model.py` — Added optional syntax-constrained SMILES decoding (`get_syntax_spec`, `syntax_spec`).
- `src/reinforcement_learning/reinforce.py` — Added optional Hill-Climb experience replay (`replay_size`, `replay_weight`) plus `sa_weight`, `alert_penalty`, and `tox_weight`.
- `tests/test_phase9_upgrades.py` — Verified syntax-constrained decoding, ClinTox training/prediction, MedChem rewards, and replay (`21 passed in 9.42s`).

### Keep-or-Revert Ablation Decision
- **Model C v2** (syntax constraints + replay `0.20` + heavy `sa/alert/tox` weights over 60 steps) improved `clean_alert_rate` (`0.9546`) and `avg_non_tox` (`0.6050`), **but regressed** on QED (`0.8198` vs `0.8384`), validity (`0.8867` vs `0.8967`), and scaffolds (`71.0` vs `74.0`) — **rejected & removed**.
- **Model C v3** (`alpha=0.80, beta=0.20, alert_penalty=0.08, tox_weight=0.05, use_scaffold_memory=True, scaffold_max_count=4, kl_coef=0.01`, 75 steps, unconstrained decoding) outperformed Phase 8 Model C across validity, uniqueness, novelty, QED, scaffold count, and non-toxicity — **promoted to `checkpoints/rl_qed_diversity.pt`**.

### Final 3-Seed Benchmark (`seeds=[42, 43, 44]`, `100` molecules/seed, `checkpoints/multi_seed_summary.csv`)
| Model | Validity | Uniqueness | Novelty | Avg QED | Internal Div | Unique Scaffolds | NN Train Sim | Avg Non-Tox |
|---|---|---|---|---|---|---|---|---|
| **Baseline GRU (A)** | `0.7933 ± 0.0153` | `1.0000 ± 0.0000` | `0.9411 ± 0.0083` | `0.8026 ± 0.0080` | `0.8534 ± 0.0033` | `69.67 ± 2.08` | `0.4774 ± 0.0180` | `0.5924 ± 0.0297` |
| **QED-Only RL (B)** | `0.9833 ± 0.0058` | `0.9390 ± 0.0102` | `0.9316 ± 0.0325` | `0.8855 ± 0.0090` | `0.7504 ± 0.0046` | `34.67 ± 3.51` | `0.5506 ± 0.0087` | `0.4653 ± 0.0177` |
| **QED + Diversity RL (C)** | **`0.9300 ± 0.0100`** | `0.9929 ± 0.0062` | **`0.9567 ± 0.0109`** | `0.8467 ± 0.0036` | `0.8282 ± 0.0081` | **`85.67 ± 3.06`** | **`0.4742 ± 0.0191`** | **`0.6471 ± 0.0217`** |


---

## Phase 0 Audit & Baseline Freeze (2026-12-14)
- Completed full repository audit and baseline freeze in `BASELINE_REPORT.md`.
- Verified `pytest tests/ -v`: **21 passed in 20.67s**.
- Recorded 100k 3-seed baseline metrics (`checkpoints/multi_seed_summary.csv`) for Models A, B, and C.
- Proposed file-level plan for **Phase 1** (`src/chemistry/predictors/`).


---

## Phase 1 (Roadmap) — Physicochemical Property Predictors (2026-12-14)
- Created `src/chemistry/predictors/` (`__init__.py`, `common.py`, `solubility.py`, `boiling_point.py`, `melting_point.py`, `volatility.py`) and `tests/test_phase1_predictors.py`.
- Added `scikit-learn>=1.3.0` to `requirements.txt`.
- Trained and evaluated 4 independent `RandomForestRegressor` models (`n=120`, 2048-bit Morgan FP + 12 RDKit descriptors, Murcko scaffold split 80/10/10):
  - **Solubility (`esol.csv`, 1,117 unique, `logS`):** Test `MAE=0.6818`, `RMSE=0.8704`, `R²=0.8060`.
  - **Boiling Point (`OPERA BP_QR.sdf`, 5,433 unique, `°C` at 760 mmHg):** Test `MAE=26.4183`, `RMSE=38.5865`, `R²=0.8107`.
  - **Melting Point (`OPERA MP_QR.sdf`, 8,642 unique, `°C`):** Test `MAE=40.8706`, `RMSE=56.4623`, `R²=0.7316`.
  - **Volatility (`OPERA VP_QR.sdf`, 2,817 unique, `log10(mmHg)` + temp):** Test `MAE=0.9756`, `RMSE=1.5245`, `R²=0.8281`; tertile class accuracy `87.28%`, Macro F1 `0.8626`.
- Verified `pytest tests/ -v`: **24 passed in 11.95s**.
