"""Phase 5 & 6 tests: MedChem properties, SMILES augmentation, prefix seeding, and prompt designer."""

from pathlib import Path

from src.chemistry.properties import calculate_properties
from src.generation.generate import generate_from_model
from src.generation.prompt_designer import (
    design_molecules_from_prompt,
    designed_candidates_to_df,
    parse_design_prompt,
    score_candidate_against_spec,
)
from src.generation.train import TrainConfig, enumerate_smiles_dataset, train_baseline_generator


def test_medchem_sa_score_lipinski_and_alerts():
    aspirin = calculate_properties("CC(=O)Oc1ccccc1C(=O)O")
    assert aspirin.is_valid
    assert aspirin.sa_score is not None and 1.0 <= aspirin.sa_score <= 10.0
    assert aspirin.lipinski_violations == 0
    assert aspirin.pains_alerts == 0

    # Rhodanine-like PAINS scaffold
    pains_mol = calculate_properties("O=C1NC(=S)SC1=Cc1ccccc1")
    assert pains_mol.is_valid
    assert pains_mol.pains_alerts is not None and pains_mol.pains_alerts >= 1


def test_smiles_enumeration_and_prefix_generation(tmp_path: Path):
    base = ["CC(=O)Oc1ccccc1C(=O)O", "Cn1cnc2c1c(=O)n(C)c(=O)n2C", "c1ccncc1"]
    augmented = enumerate_smiles_dataset(base, augment_factor=3, seed=42)
    assert len(augmented) > len(base)

    ckpt = tmp_path / "aug_prior.pt"
    model, tok, _ = train_baseline_generator(
        train_smiles=base * 4,
        val_smiles=["c1ccncc1"],
        checkpoint_path=ckpt,
        history_path=None,
        config=TrainConfig(
            epochs=3,
            batch_size=4,
            embed_dim=16,
            hidden_dim=32,
            num_layers=1,
            dropout=0.0,
            augment_factor=2,
            sample_eval_count=0,
            device="cpu",
        ),
    )
    seeded = generate_from_model(model, tok, num_samples=4, max_len=25, seed=7, device="cpu", prefix_smiles="c1ccncc1")
    assert len(seeded) == 4
    assert all(s.startswith("c1ccncc1") for s in seeded)


def test_prompt_parser_scoring_and_designer(tmp_path: Path):
    prompt = "Design a small oral CNS molecule with MW under 350, LogP between 1 and 3, containing a pyridine ring, safe no alerts, easy to synthesize"
    spec = parse_design_prompt(prompt)
    assert spec.mw_max == 350.0
    assert spec.logp_min == 1.0 and spec.logp_max == 3.0
    assert spec.tpsa_max == 90.0
    assert spec.require_clean_alerts is True
    assert spec.prefer_easy_synthesis is True
    assert any(name == "pyridine" for name, _ in spec.required_motifs)

    good_props = calculate_properties("CC(=O)Nc1cccnc1")
    bad_props = calculate_properties("O=C1NC(=S)SC1=Cc1ccccc1")
    good_fit, good_matched, _ = score_candidate_against_spec(good_props, spec)
    bad_fit, _, _ = score_candidate_against_spec(bad_props, spec)
    assert good_fit > bad_fit
    assert any("pyridine" in m.lower() for m in good_matched)

    ckpt = tmp_path / "designer_model.pt"
    train_smiles = ["CC(=O)Nc1cccnc1", "COc1cccnc1", "c1ccncc1", "CC(=O)Nc1ccc(O)cc1", "c1ccccc1"] * 5
    train_baseline_generator(
        train_smiles=train_smiles,
        val_smiles=["COc1cccnc1"],
        checkpoint_path=ckpt,
        history_path=None,
        config=TrainConfig(
            epochs=6,
            batch_size=8,
            embed_dim=16,
            hidden_dim=32,
            num_layers=1,
            dropout=0.0,
            sample_eval_count=0,
            device="cpu",
        ),
    )

    parsed, candidates = design_molecules_from_prompt(
        prompt="Design a molecule containing a pyridine ring with high QED",
        checkpoint_path=ckpt,
        num_candidates=5,
        sample_pool_size=30,
        rl_adapt_steps=2,
        seed=42,
        device="cpu",
    )
    assert parsed.seed_smiles == "c1ccncc1"
    assert len(candidates) >= 1
    df = designed_candidates_to_df(candidates)
    assert "Prompt_Fit" in df.columns and "SA_Score" in df.columns
