"use client";

import React, { useEffect, useState } from "react";
import { Database, Download, Filter, FlaskConical, Search } from "lucide-react";
import MoleculeCard from "@/components/MoleculeCard";
import { CURATED_MOLECULES, type MoleculeEntry } from "@/lib/molecules";

export default function WorkspacePage() {
  const [molecules, setMolecules] = useState<MoleculeEntry[]>(CURATED_MOLECULES);
  const [source, setSource] = useState("loading...");
  const [filterModel, setFilterModel] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/molecules")
      .then((r) => r.json())
      .then((d) => {
        setSource(d.source || "curated_fallback");
        if (Array.isArray(d.molecules) && d.molecules.length > 0) {
          setMolecules(d.molecules);
        }
      })
      .catch(() => setSource("curated_fallback"));
  }, []);

  const filtered = molecules.filter((m) => {
    const matchesModel = filterModel === "All" || (m.model || "").includes(filterModel);
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q || m.name.toLowerCase().includes(q) || m.smiles.toLowerCase().includes(q);
    return matchesModel && matchesSearch;
  });

  const downloadCsv = () => {
    const header = "Name,SMILES,Model,QED,SA_Score,MW,LogP,NonTox,Alerts\n";
    const rows = filtered
      .map(
        (m) =>
          `"${m.name}","${m.smiles}","${m.model}",${m.qed},${m.saScore},${m.mw},${m.logp},${m.nonToxProb},${m.painsAlerts}`
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "moleculepilot_workspace.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = async (mol: MoleculeEntry) => {
    setStatusMsg(null);
    try {
      const res = await fetch("/api/molecules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mol),
      });
      if (!res.ok) {
        throw new Error(`Save request failed (${res.status})`);
      }
      const data = await res.json();
      setStatusMsg({
        type: data.saved ? "success" : "error",
        text: data.saved ? `Saved ${mol.name} to MongoDB Atlas.` : data.message || "Could not save molecule.",
      });
    } catch (err) {
      setStatusMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save molecule.",
      });
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <div className="lab-surface flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#202F3B] text-[#4C9BE8]">
              <FlaskConical className="h-6 w-6" />
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-[#E8EEF2] sm:text-[34px]">
              Candidate Workspace
            </h1>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[15px] text-[#A8B5C0]">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[#202F3B] px-3 py-1 font-mono text-[14px] text-[#43C6D9]">
              <Database className="h-4 w-4" />
              {source}
            </span>
            <span className="tabular-nums">{filtered.length} candidates available</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="lab-subsurface flex min-h-[46px] items-center gap-2 px-3.5 py-2">
            <Search className="h-5 w-5 text-[#A8B5C0]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name or SMILES..."
              aria-label="Search candidates by name or SMILES"
              className="w-48 bg-transparent text-[15px] text-[#E8EEF2] placeholder:text-[#A8B5C0]/60 focus:outline-none sm:w-56"
            />
          </div>
          <div className="lab-subsurface flex min-h-[46px] items-center gap-2.5 px-4 py-2">
            <Filter className="h-5 w-5 text-[#43C6D9]" />
            <select
              value={filterModel}
              onChange={(e) => setFilterModel(e.target.value)}
              aria-label="Filter by model"
              className="bg-transparent text-[15px] font-medium text-[#E8EEF2] focus:outline-none"
            >
              <option value="All" className="bg-[#192630]">All Models</option>
              <option value="Model C" className="bg-[#192630]">Model C (QED+Div RL)</option>
              <option value="Model B" className="bg-[#192630]">Model B (QED-Only RL)</option>
              <option value="Model A" className="bg-[#192630]">Model A (Baseline GRU)</option>
            </select>
          </div>
          <button
            type="button"
            onClick={downloadCsv}
            className="lab-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-[15px]"
          >
            <Download className="h-5 w-5" />
            Export CSV
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          role={statusMsg.type === "error" ? "alert" : "status"}
          aria-live="polite"
          className={`rounded-lg px-4 py-3 text-[15px] ring-1 ring-[#344451] ${
            statusMsg.type === "error"
              ? "bg-rose-500/10 text-rose-400"
              : "bg-[#192630] text-[#35B88A]"
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="lab-surface p-10 text-center">
          <p className="text-lg font-medium text-[#E8EEF2]">No matching candidates found</p>
          <p className="mt-1.5 text-[15px] text-[#A8B5C0]">
            Clear your search query or switch the model filter to view all molecules.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilterModel("All");
              setSearchQuery("");
            }}
            className="lab-btn-secondary mt-4 inline-flex items-center px-5 py-2.5 text-[15px]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((m, idx) => (
            <MoleculeCard key={m.id || idx} molecule={m} onSave={handleSave} />
          ))}
        </div>
      )}
    </div>
  );
}
