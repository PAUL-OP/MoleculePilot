# MoleculePilot

**MoleculePilot** is an end-to-end molecular generation and reinforcement-learning experimentation platform combining a custom PyTorch SMILES GRU generator, an RDKit cheminformatics validation/scoring engine, REINFORCE policy-gradient optimization, and an interactive Streamlit explorer.

## Research Objective
Evaluate whether adding a Morgan-fingerprint structural diversity term to the reinforcement-learning reward:

$$R = \alpha \cdot \text{QED} + \beta \cdot \text{Diversity}$$

produces a better trade-off between computational drug-likeness (QED) and structural diversity than optimizing QED alone.

Three models are trained and compared under identical evaluation protocols:
- **Model A — Baseline GRU**: Supervised next-token prediction on cleaned canonical SMILES.
- **Model B — QED-Only RL**: REINFORCE fine-tuning with $\alpha = 1.0, \beta = 0.0$.
- **Model C — QED + Diversity RL**: REINFORCE fine-tuning with $\alpha = 0.7, \beta = 0.3$.

---

## Project Structure

```text
MoleculePilot/
├── data/
│   ├── raw/
│   └── processed/
├── src/
│   ├── data/preprocess.py              # MOSES / CSV loading, RDKit cleaning, 80/10/10 split
│   ├── chemistry/
│   │   ├── validate.py                 # RDKit parsing, canonicalization, 2D rendering
│   │   ├── properties.py               # MW, LogP, HBD, HBA, TPSA, QED
│   │   └── fingerprints.py             # Morgan fingerprints, Tanimoto diversity, Murcko scaffolds
│   ├── generation/
│   │   ├── tokenizer.py                # Multi-char & bracket-aware SMILES tokenizer
│   │   ├── model.py                    # SmilesGRU + autoregressive sampling & checkpoints
│   │   ├── train.py                    # Supervised baseline training
│   │   └── generate.py                 # SMILES sampling CLI
│   ├── reinforcement_learning/
│   │   ├── reward.py                   # QED + pairwise Tanimoto diversity reward
│   │   └── reinforce.py                # REINFORCE with EMA baseline & optional prior KL
│   ├── evaluation/metrics.py           # 6-KPI model comparison & CSV export formatting
│   └── run_pipeline.py                 # Full Steps 1–9 experiment runner
├── app/streamlit_app.py                # Interactive Streamlit dashboard
├── web/                                # Next.js 15 + Three.js + MongoDB Atlas web studio
│   ├── app/                            # App Router pages (/, /workspace, /inspector, /benchmark, /telemetry)
│   ├── components/                     # Navbar, VoxelMolecule3D, MoleculeCard
│   ├── lib/                            # Curated molecule & benchmark data + MongoDB client
│   └── package.json
├── checkpoints/
├── tests/
└── requirements.txt
```

---

## Web Application (`web/`) & Vercel Deployment

The `web/` directory provides the full-screen **MoleculePilot** web studio built with **Next.js 15**, **Tailwind CSS**, **Three.js**, and **MongoDB Atlas**.

### Run Locally
```powershell
cd web
npm install
npm run dev
```
Open `http://localhost:3000` in your browser.

### Deploy to Vercel
1. Import the repository (`https://github.com/PAUL-OP/MoleculePilot`) in **Vercel**.
2. Set the **Root Directory** to `web`.
3. Add `MONGODB_URI` in **Project Settings → Environment Variables** if you want MongoDB Atlas persistence enabled (optional; falls back to curated candidates if unset).
4. Deploy.

---

## Quick Start (Python / ML Pipeline)

### 1. Install Dependencies
```powershell
pip install -r requirements.txt
```

### 2. Run the Full Pipeline (Quick CPU Experiment)
```powershell
python -m src.run_pipeline --quick
```
Or train on the official MOSES dataset (with an optional row cap):
```powershell
python -m src.run_pipeline --use-moses --max-rows 50000 --epochs 25 --rl-iterations 100
```

### 3. Launch the Streamlit Application
```powershell
streamlit run app/streamlit_app.py
```

### 4. Run Unit & Integration Tests
```powershell
pytest tests/ -v
```
