"""MoleculePilot — Multi-Page Interactive AI Molecular Design Studio."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd
import streamlit as st
from rdkit import Chem

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.chemistry.fingerprints import get_murcko_scaffold
from src.chemistry.properties import calculate_properties
from src.chemistry.validate import mol_to_svg, parse_smiles
from src.data.preprocess import load_processed_splits
from src.evaluation.metrics import (
    build_candidate_export_df,
    compare_models,
    evaluate_generated_molecules,
    evaluate_multi_seed,
)
from src.generation.generate import generate_molecules
from src.generation.prompt_designer import design_molecules_from_prompt, designed_candidates_to_df
from src.run_pipeline import run_full_pipeline

CKPT_DIR = PROJECT_ROOT / "checkpoints"
DATA_DIR = PROJECT_ROOT / "data" / "processed"

MODEL_REGISTRY = {
    "QED + Diversity RL (Model C)": CKPT_DIR / "rl_qed_diversity.pt",
    "QED-Only RL (Model B)": CKPT_DIR / "rl_qed.pt",
    "Baseline GRU (Model A)": CKPT_DIR / "baseline_gru.pt",
}

STUDIO_CSS = """
<style>
.mp-hero {
    background: linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #083344 100%);
    border: 1px solid rgba(6, 182, 212, 0.35);
    border-radius: 14px;
    padding: 1.15rem 1.4rem;
    margin-bottom: 1rem;
}
.mp-hero h1 { margin: 0; font-size: 1.65rem; font-weight: 700; color: #f8fafc; }
.mp-hero p { margin: 0.3rem 0 0 0; color: #94a3b8; font-size: 0.9rem; }
.mp-badge-ok {
    display: inline-block; background: rgba(34, 197, 94, 0.16); color: #4ade80;
    border: 1px solid rgba(34, 197, 94, 0.35); padding: 2px 8px; border-radius: 999px;
    font-size: 0.74rem; font-weight: 600;
}
.mp-badge-warn {
    display: inline-block; background: rgba(245, 158, 11, 0.16); color: #fbbf24;
    border: 1px solid rgba(245, 158, 11, 0.35); padding: 2px 8px; border-radius: 999px;
    font-size: 0.74rem; font-weight: 600;
}
.mp-badge-bad {
    display: inline-block; background: rgba(239, 68, 68, 0.16); color: #f87171;
    border: 1px solid rgba(239, 68, 68, 0.35); padding: 2px 8px; border-radius: 999px;
    font-size: 0.74rem; font-weight: 600;
}
.mp-svg-box {
    background: #ffffff; border-radius: 10px; padding: 6px; text-align: center; margin-bottom: 0.45rem;
}
div.stButton > button { border-radius: 8px; font-weight: 600; }
</style>
"""


def _load_history(path: Path) -> pd.DataFrame | None:
    if not path.exists():
        return None
    with path.open("r", encoding="utf-8") as f:
        data = json.load(f)
    return pd.DataFrame(data) if data else None


def _smiles_to_sdf_bytes(smiles_list: list[str]) -> bytes:
    blocks: list[str] = []
    for idx, smi in enumerate(smiles_list, start=1):
        mol = parse_smiles(smi)
        if mol is None:
            continue
        mol.SetProp("_Name", f"MoleculePilot_{idx:03d}")
        mol.SetProp("SMILES", smi)
        blocks.append(Chem.MolToMolBlock(mol) + "$$$$\n")
    return "".join(blocks).encode("utf-8")


def _render_svg(smiles: str, width: int = 230, height: int = 160) -> None:
    svg = mol_to_svg(smiles, size=(width, height))
    if svg:
        st.markdown(f'<div class="mp-svg-box">{svg}</div>', unsafe_allow_html=True)


def _go_inspect(smiles: str) -> None:
    st.session_state["inspect_smiles"] = smiles
    st.session_state["active_page"] = "🧬 Molecule Inspector"
    st.rerun()


def _use_as_seed(smiles: str) -> None:
    st.session_state["prompt_text"] = f"Design a drug-like molecule starting from `{smiles}` with high QED, safe no alerts, easy to synthesize"
    st.session_state["active_page"] = "🧪 Prompt Designer"
    st.rerun()


def page_prompt_designer(available_models: dict[str, Path], selected_model: str | None, seed: int) -> None:
    col_left, col_right = st.columns([1, 2], gap="large")
    with col_left:
        st.subheader("1. Target & Prompt")
        c_p1, c_p2, c_p3 = st.columns(3)
        if c_p1.button("Oral CNS Lead", use_container_width=True):
            st.session_state["prompt_text"] = "Design a small oral CNS drug-like molecule, MW under 350, LogP between 1 and 3, safe no alerts, easy to synthesize"
        if c_p2.button("Pyridine Amide", use_container_width=True):
            st.session_state["prompt_text"] = "Design a clean drug-like molecule containing a pyridine and amide group with high QED and MW under 380"
        if c_p3.button("Fluorinated Indole", use_container_width=True):
            st.session_state["prompt_text"] = "Design a soluble fluorinated indole molecule with LogP under 3, no PAINS alerts, easy to synthesize"

        c_p4, c_p5, c_p6 = st.columns(3)
        if c_p4.button("Soluble Morpholine", use_container_width=True):
            st.session_state["prompt_text"] = "Design a water-soluble molecule containing a morpholine ring, MW under 350, high QED, safe no alerts"
        if c_p5.button("Sulfonamide Lead", use_container_width=True):
            st.session_state["prompt_text"] = "Design a drug-like sulfonamide molecule with high QED, MW between 220 and 380, easy to synthesize"
        if c_p6.button("Aspirin-Inspired", use_container_width=True):
            st.session_state["prompt_text"] = "Design a small oral molecule starting from aspirin with high QED, safe no alerts, easy to synthesize"

        default_p = st.session_state.get(
            "prompt_text",
            "Design a small oral drug-like molecule with high QED, MW under 350, LogP around 2, containing a pyridine ring, safe no alerts, easy to synthesize",
        )
        user_prompt = st.text_area("Design Prompt", value=default_p, height=110)
        st.session_state["prompt_text"] = user_prompt

        top_k = st.slider("Top Candidates", 3, 24, 9, 3)
        pool_n = st.slider("Exploration Pool", 40, 300, 120, 20)
        adapt_steps = st.slider("Micro-RL Steering Steps", 0, 20, 4, 2)

        if st.button("Design Molecules from Prompt", type="primary", use_container_width=True, disabled=selected_model is None):
            if selected_model is not None and user_prompt.strip():
                with st.spinner("Parsing prompt, steering generator, and running RDKit + ClinTox ADMET..."):
                    spec, candidates = design_molecules_from_prompt(
                        prompt=user_prompt,
                        checkpoint_path=available_models[selected_model],
                        num_candidates=top_k,
                        sample_pool_size=pool_n,
                        rl_adapt_steps=adapt_steps,
                        seed=seed,
                    )
                st.session_state["designed_spec"] = spec
                st.session_state["designed_candidates"] = candidates

    with col_right:
        st.subheader("2. Designed Candidates & ADMET Matrix")
        if "designed_spec" not in st.session_state:
            st.info("Click a preset or type a prompt on the left, then click **Design Molecules from Prompt**.")
            return

        spec = st.session_state["designed_spec"]
        candidates = st.session_state["designed_candidates"]
        st.markdown("**Parsed Constraints:** " + " · ".join(f"`{n}`" for n in spec.notes))

        if not candidates:
            st.warning("No valid candidates matched; increase Exploration Pool or relax constraints.")
            return

        design_df = designed_candidates_to_df(candidates, model_name=selected_model or "Prompt Designer")
        for start in range(0, len(candidates), 3):
            cols = st.columns(3)
            for offset, col in enumerate(cols):
                idx = start + offset
                if idx >= len(candidates):
                    break
                cand = candidates[idx]
                props = calculate_properties(cand.canonical_smiles)
                with col:
                    with st.container(border=True):
                        alerts = cand.pains_alerts + cand.brenk_alerts
                        alert_badge = '<span class="mp-badge-ok">0 Alerts</span>' if alerts == 0 else f'<span class="mp-badge-bad">{alerts} Alerts</span>'
                        tox_p = props.predicted_toxicity
                        tox_badge = "" if tox_p is None else (
                            f'<span class="mp-badge-ok">Non-Tox {(1-tox_p)*100:.0f}%</span>' if tox_p <= 0.45 else f'<span class="mp-badge-warn">Tox {tox_p*100:.0f}%</span>'
                        )
                        st.markdown(f"**#{idx + 1}** · Fit `{cand.prompt_fit:.2f}` &nbsp; {alert_badge} {tox_badge}", unsafe_allow_html=True)
                        _render_svg(cand.canonical_smiles)
                        st.code(cand.canonical_smiles, language=None)
                        sa_txt = f"{cand.sa_score:.2f}" if cand.sa_score is not None else "N/A"
                        st.caption(f"QED {cand.qed:.3f} | SA {sa_txt} | MW {cand.molecular_weight:.1f} | LogP {cand.logp:.2f}")
                        b1, b2 = st.columns(2)
                        if b1.button("Inspect", key=f"p_insp_{idx}", use_container_width=True):
                            _go_inspect(cand.canonical_smiles)
                        if b2.button("Seed", key=f"p_seed_{idx}", use_container_width=True):
                            _use_as_seed(cand.canonical_smiles)

        e1, e2 = st.columns(2)
        e1.download_button("Download CSV", design_df.to_csv(index=False).encode("utf-8"), "moleculepilot_prompt_designs.csv", "text/csv", use_container_width=True)
        e2.download_button("Download SDF", _smiles_to_sdf_bytes([c.canonical_smiles for c in candidates]), "moleculepilot_prompt_designs.sdf", "chemical/x-mdl-sdfile", use_container_width=True)


def page_candidate_workspace(available_models: dict[str, Path], selected_model: str | None, num_molecules: int, temperature: float, seed: int) -> None:
    st.subheader("Batch Generation & Candidate Workspace")
    if st.button("Generate New Batch", type="primary", disabled=selected_model is None):
        if selected_model is not None:
            with st.spinner(f"Generating {num_molecules} molecules from {selected_model}..."):
                smiles = generate_molecules(available_models[selected_model], num_samples=num_molecules, temperature=temperature, seed=seed)
                export_df = build_candidate_export_df(smiles, model_name=selected_model)
                splits = load_processed_splits(DATA_DIR)
                kpis = evaluate_generated_molecules(smiles, train_smiles=splits.get("train") or None, model_name=selected_model)
            st.session_state["candidate_df"] = export_df
            st.session_state["selected_kpis"] = kpis

    if "candidate_df" not in st.session_state:
        st.info("Click **Generate New Batch** above (or **Generate Batch** in the sidebar) to create molecules.")
        return

    df: pd.DataFrame = st.session_state["candidate_df"]
    kpis = st.session_state["selected_kpis"]
    c1, c2, c3, c4, c5 = st.columns(5)
    c1.metric("Validity", f"{kpis.validity * 100:.1f}%")
    c2.metric("Uniqueness", f"{kpis.uniqueness * 100:.1f}%")
    c3.metric("Avg QED", f"{kpis.avg_qed:.3f}")
    c4.metric("Internal Diversity", f"{kpis.internal_diversity:.3f}")
    c5.metric("Unique Scaffolds", f"{kpis.unique_scaffolds}")

    f1, f2, f3 = st.columns(3)
    validity_filter = f1.selectbox("Validity Filter", ["Valid Only", "All", "Invalid Only"])
    sort_by = f2.selectbox("Sort By", ["QED", "Diversity", "Molecular_Weight"])
    max_cards = f3.slider("Max Cards", 6, 60, 18, 6)

    view_df = df.copy()
    if validity_filter == "Valid Only":
        view_df = view_df[view_df["Validity"]]
    elif validity_filter == "Invalid Only":
        view_df = view_df[~view_df["Validity"]]
    if not view_df.empty and sort_by in view_df.columns:
        view_df = view_df.sort_values(by=sort_by, ascending=(sort_by == "Molecular_Weight"), na_position="last")

    display_rows = view_df.head(max_cards).reset_index(drop=True)
    for start in range(0, len(display_rows), 3):
        cols = st.columns(3)
        for offset, col in enumerate(cols):
            idx = start + offset
            if idx >= len(display_rows):
                break
            row = display_rows.iloc[idx]
            with col:
                with st.container(border=True):
                    badge = '<span class="mp-badge-ok">RDKit Valid</span>' if row["Validity"] else '<span class="mp-badge-bad">Invalid</span>'
                    st.markdown(f"**Candidate {idx + 1:03d}** &nbsp; {badge}", unsafe_allow_html=True)
                    if row["Validity"]:
                        _render_svg(row["Canonical_SMILES"])
                    st.code(row["Canonical_SMILES"] or row["SMILES"], language=None)
                    if row["Validity"]:
                        st.caption(f"MW {row['Molecular_Weight']:.1f} | LogP {row['LogP']:.2f} | QED {row['QED']:.3f} | Div {row['Diversity']:.3f}")
                        b1, b2 = st.columns(2)
                        if b1.button("Inspect", key=f"w_insp_{idx}", use_container_width=True):
                            _go_inspect(row["Canonical_SMILES"])
                        if b2.button("Seed", key=f"w_seed_{idx}", use_container_width=True):
                            _use_as_seed(row["Canonical_SMILES"])

    st.divider()
    e1, e2 = st.columns(2)
    e1.download_button("Download Batch CSV", df.to_csv(index=False).encode("utf-8"), "moleculepilot_candidates.csv", "text/csv", use_container_width=True)
    valid_smiles = [str(s) for s in df[df["Validity"]]["Canonical_SMILES"].tolist()]
    e2.download_button("Download Valid SDF", _smiles_to_sdf_bytes(valid_smiles), "moleculepilot_candidates.sdf", "chemical/x-mdl-sdfile", use_container_width=True)


def page_molecule_inspector() -> None:
    st.subheader("Single-Molecule ADMET & MedChem Inspector")
    default_smi = st.session_state.get("inspect_smiles", "CC(=O)Oc1ccccc1C(=O)O")
    smi_input = st.text_input("SMILES String", value=default_smi)
    props = calculate_properties(smi_input)
    if not props.is_valid or props.canonical_smiles is None:
        st.error("Invalid SMILES string. Please enter a chemically valid SMILES.")
        return

    c_left, c_right = st.columns([1, 2], gap="large")
    with c_left:
        _render_svg(props.canonical_smiles, width=320, height=240)
        st.code(props.canonical_smiles, language=None)
        if st.button("Use as Prompt Scaffold Seed", type="primary", use_container_width=True):
            _use_as_seed(props.canonical_smiles)
        st.download_button("Download SDF", _smiles_to_sdf_bytes([props.canonical_smiles]), "molecule.sdf", "chemical/x-mdl-sdfile", use_container_width=True)

    with c_right:
        m1, m2, m3, m4 = st.columns(4)
        m1.metric("QED", f"{props.qed:.3f}")
        m2.metric("SA Score", f"{props.sa_score:.2f}" if props.sa_score is not None else "N/A")
        m3.metric("MW", f"{props.molecular_weight:.1f}")
        m4.metric("LogP", f"{props.logp:.2f}")

        m5, m6, m7, m8 = st.columns(4)
        m5.metric("TPSA", f"{props.tpsa:.1f}")
        m6.metric("HBD / HBA", f"{props.hbd} / {props.hba}")
        m7.metric("Rot. Bonds", f"{props.rotatable_bonds}")
        m8.metric("Lipinski Viol.", f"{props.lipinski_violations}")

        st.markdown("---")
        alerts = (props.pains_alerts or 0) + (props.brenk_alerts or 0)
        st.markdown(f"**PAINS Alerts:** `{props.pains_alerts}` &nbsp;|&nbsp; **Brenk Alerts:** `{props.brenk_alerts}` &nbsp;|&nbsp; **Total:** `{alerts}`")
        if props.predicted_toxicity is not None:
            st.markdown(f"**ClinTox Predicted Non-Toxicity:** `{(1.0 - props.predicted_toxicity)*100:.1f}%` (`P(toxic)={props.predicted_toxicity:.3f}`)")
        scaff = get_murcko_scaffold(props.canonical_smiles)
        st.markdown(f"**Murcko Scaffold:** `{scaff or 'Acyclic'}`")


def page_model_benchmark(available_models: dict[str, Path], temperature: float, seed: int) -> None:
    st.subheader("Controlled Comparison: Baseline (A) vs. QED-Only RL (B) vs. QED + Diversity RL (C)")
    comp_csv = CKPT_DIR / "comparison.csv"
    multi_csv = CKPT_DIR / "multi_seed_summary.csv"

    col_btn, col_n, col_ms = st.columns([1, 2, 1])
    eval_n = col_n.slider("Evaluation Sample Size per Model", 20, 300, 100, 20)
    use_multi_seed = col_ms.checkbox("Multi-Seed (3 seeds)", value=multi_csv.exists())
    if col_btn.button("Run Fresh Evaluation", type="primary", disabled=len(available_models) == 0):
        splits = load_processed_splits(DATA_DIR)
        train_smiles = splits.get("train") or None
        with st.spinner("Sampling & evaluating all available checkpoints..."):
            if use_multi_seed:
                comp_df, summary_df = evaluate_multi_seed(available_models, train_smiles=train_smiles, seeds=[seed, seed + 1, seed + 2], num_samples=eval_n, temperature=temperature)
                comp_df.to_csv(comp_csv, index=False)
                summary_df.to_csv(multi_csv, index=False)
            else:
                outputs = {name: generate_molecules(path, num_samples=eval_n, temperature=temperature, seed=seed) for name, path in available_models.items()}
                comp_df = compare_models(outputs, train_smiles=train_smiles)
                comp_df.to_csv(comp_csv, index=False)

    summary_df = pd.read_csv(multi_csv) if multi_csv.exists() else None
    comp_df = pd.read_csv(comp_csv) if comp_csv.exists() else None

    if summary_df is not None and not summary_df.empty and use_multi_seed:
        st.dataframe(summary_df, use_container_width=True, hide_index=True)
        metric_cols = ["validity", "uniqueness", "novelty", "avg_qed", "internal_diversity", "scaffold_diversity", "avg_non_tox"]
        present = [m for m in metric_cols if f"{m}_mean" in summary_df.columns]
        if present:
            fig, axes = plt.subplots(1, len(present), figsize=(3.0 * len(present), 3.6))
            if len(present) == 1:
                axes = [axes]
            for ax, m in zip(axes, present):
                ax.bar(summary_df["model_name"], summary_df[f"{m}_mean"].fillna(0.0), yerr=summary_df[f"{m}_std"].fillna(0.0), capsize=4, color=["#06b6d4", "#f59e0b", "#10b981"][: len(summary_df)])
                ax.set_title(m.replace("_", " ").title(), fontsize=9)
                ax.set_ylim(0, 1.08)
                ax.tick_params(axis="x", rotation=22, labelsize=8)
            plt.tight_layout()
            st.pyplot(fig)
            plt.close(fig)
    elif comp_df is not None and not comp_df.empty:
        st.dataframe(comp_df, use_container_width=True, hide_index=True)


def page_training_telemetry() -> None:
    st.subheader("Supervised & Reinforcement Learning Telemetry")
    base_hist = _load_history(CKPT_DIR / "baseline_history.json")
    qed_hist = _load_history(CKPT_DIR / "rl_qed_history.json")
    div_hist = _load_history(CKPT_DIR / "rl_qed_diversity_history.json")

    if base_hist is not None:
        st.markdown("**Baseline GRU Supervised Loss (Model A)**")
        st.line_chart(base_hist.set_index("epoch")[["train_loss", "val_loss"]].dropna(axis=1, how="all"))
    if qed_hist is not None or div_hist is not None:
        c_left, c_right = st.columns(2)
        if qed_hist is not None:
            c_left.markdown("**Model B (QED-Only RL)**")
            c_left.line_chart(qed_hist.set_index("iteration")[["mean_reward", "mean_qed", "mean_diversity", "validity"]])
        if div_hist is not None:
            c_right.markdown("**Model C (QED + Diversity RL)**")
            c_right.line_chart(div_hist.set_index("iteration")[["mean_reward", "mean_qed", "mean_diversity", "validity"]])


def main() -> None:
    st.set_page_config(page_title="MoleculePilot Studio", page_icon="🧪", layout="wide")
    st.markdown(STUDIO_CSS, unsafe_allow_html=True)

    st.markdown(
        """
        <div class="mp-hero">
            <h1>🧪 MoleculePilot — AI Molecular Design Studio</h1>
            <p>De novo SMILES generation · RDKit MedChem &amp; ClinTox ADMET · REINFORCE diversity optimization</p>
        </div>
        """,
        unsafe_allow_html=True,
    )

    available_models = {name: path for name, path in MODEL_REGISTRY.items() if path.exists()}
    pages = ["🧪 Prompt Designer", "🔬 Candidate Workspace", "🧬 Molecule Inspector", "📊 Model Benchmark (A/B/C)", "📈 Training Telemetry"]

    with st.sidebar:
        st.header("Navigation")
        default_idx = pages.index(st.session_state.get("active_page", pages[0])) if st.session_state.get("active_page") in pages else 0
        active_page = st.radio("Workspace Page", pages, index=default_idx, label_visibility="collapsed")
        st.session_state["active_page"] = active_page

        st.divider()
        st.header("Engine Controls")
        selected_model = st.selectbox("Generator Model", list(available_models.keys())) if available_models else None
        if selected_model is None:
            st.warning("No trained checkpoints found in `checkpoints/`.")
        num_molecules = st.slider("Batch Size", 10, 300, 40, 10)
        temperature = st.slider("Sampling Temperature", 0.5, 1.5, 1.0, 0.05)
        seed = int(st.number_input("Random Seed", 0, 99999, 42, 1))

        with st.expander("Quick Demo Setup"):
            if st.button("Run Quick Training Pipeline", use_container_width=True):
                with st.spinner("Training Models A, B, and C..."):
                    run_full_pipeline(project_root=PROJECT_ROOT, use_moses=False, epochs=15, rl_iterations=25, batch_size=32, num_eval_samples=50, seed=seed)
                st.rerun()

    if active_page == "🧪 Prompt Designer":
        page_prompt_designer(available_models, selected_model, seed)
    elif active_page == "🔬 Candidate Workspace":
        page_candidate_workspace(available_models, selected_model, num_molecules, temperature, seed)
    elif active_page == "🧬 Molecule Inspector":
        page_molecule_inspector()
    elif active_page == "📊 Model Benchmark (A/B/C)":
        page_model_benchmark(available_models, temperature, seed)
    else:
        page_training_telemetry()


if __name__ == "__main__":
    main()
