import { NextRequest, NextResponse } from "next/server";
import { connectMongoDB } from "@/lib/mongodb";
import { CURATED_MOLECULES } from "@/lib/molecules";
import { MoleculeRecord } from "@/models/MoleculeRecord";

export async function GET() {
  try {
    const conn = await connectMongoDB();
    if (!conn) {
      return NextResponse.json({
        source: "curated_fallback",
        molecules: CURATED_MOLECULES,
      });
    }
    const docs = await MoleculeRecord.find().sort({ createdAt: -1 }).limit(100).lean();
    return NextResponse.json({
      source: "mongodb_atlas",
      molecules: docs.length > 0 ? docs : CURATED_MOLECULES,
    });
  } catch (err) {
    return NextResponse.json(
      { source: "curated_fallback", molecules: CURATED_MOLECULES, error: String(err) },
      { status: 200 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const conn = await connectMongoDB();
    if (!conn) {
      return NextResponse.json(
        {
          saved: false,
          message: "MONGODB_URI not set; running in stateless demo mode.",
          molecule: body,
        },
        { status: 200 }
      );
    }
    const doc = await MoleculeRecord.create({
      name: body.name || "Custom Molecule",
      smiles: body.smiles,
      sourceModel: body.sourceModel || "QED + Diversity RL (Model C)",
      prompt: body.prompt || "",
      qed: Number(body.qed ?? 0.8),
      saScore: Number(body.saScore ?? 2.0),
      mw: Number(body.mw ?? 250),
      logp: Number(body.logp ?? 2.0),
      nonToxProb: Number(body.nonToxProb ?? 0.7),
      painsAlerts: Number(body.painsAlerts ?? 0),
      isStarred: Boolean(body.isStarred ?? true),
    });
    return NextResponse.json({ saved: true, molecule: doc }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 400 });
  }
}
