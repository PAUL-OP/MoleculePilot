import mongoose, { Schema, type InferSchemaType } from "mongoose";

const MoleculeRecordSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    smiles: { type: String, required: true, trim: true, index: true },
    sourceModel: { type: String, default: "QED + Diversity RL (Model C)" },
    prompt: { type: String, default: "" },
    qed: { type: Number, default: 0 },
    saScore: { type: Number, default: 2.0 },
    mw: { type: Number, default: 0 },
    logp: { type: Number, default: 0 },
    nonToxProb: { type: Number, default: 0.61 },
    painsAlerts: { type: Number, default: 0 },
    isStarred: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export type MoleculeRecordDoc = InferSchemaType<typeof MoleculeRecordSchema>;

export const MoleculeRecord =
  mongoose.models.MoleculeRecord || mongoose.model("MoleculeRecord", MoleculeRecordSchema);
