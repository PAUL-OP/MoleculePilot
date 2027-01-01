"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  Database,
  Download,
  Filter,
  FlaskConical,
  History,
  RefreshCw,
  Scale,
  Search,
  Trash2,
} from "lucide-react";
import CandidateCompare from "@/components/CandidateCompare";
import MoleculeCard from "@/components/MoleculeCard";
import {
  clearGenerationHistory,
  loadGenerationHistory,
  queueReopenHistoryRun,
  type GenerationHistoryEntry,
} from "@/lib/history";
import { CURATED_MOLECULES, type MoleculeEntry } from "@/lib/molecules";
import { DOMAIN_MODELS, type DomainMode } from "@/lib/onnxEngine";

export default function WorkspacePage() {
  const router = useRouter();
  const [molecules, setMolecules] = useState<MoleculeEntry[]>([]);
  const [source, setSource] = useState("loading...");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filterModel, setFilterModel] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [compareList, setCompareList] = useState<MoleculeEntry[]>([]);
  const [history, setHistory] = useState<GenerationHistoryEntry[]>([]);
  const [historyDomainFilter, setHistoryDomainFilter] = useState<"all" | DomainMode>("all");
  const [historyQuery, setHistoryQuery] = useState("");

  const fetchMolecules = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/molecules");
      if (!res.ok) {
        throw new Error(`Database request failed (${res.status}).`);
      }
      const d = await res.json();
      setSource(d.source || "curated_fallback");
      if (Array.isArray(d.molecules) && d.molecules.length > 0) {
        setMolecules(d.molecules);
      } else {
        setMolecules(CURATED_MOLECULES);
      }
    } catch (err) {
      setSource("curated_fallback");
      setMolecules(CURATED_MOLECULES);
      setLoadError(
        err instanceof Error
          ? `${err.message} Showing curated reference molecules.`
          : "Could not reach MongoDB Atlas. Showing curated reference molecules."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMolecules();
    setHistory(loadGenerationHistory());
  }, [fetchMolecules]);

  const toggleCompare = (mol: MoleculeEntry) => {
    setCompareList((prev) => {
      if (prev.some((m) => m.smiles === mol.smiles)) {
        return prev.filter((m) => m.smiles !== mol.smiles);
      }
      if (prev.length >= 3) {
        setStatusMsg({
          type: "error",
          text: "You can compare up to 3 candidates at a time.",
        });
        return prev;
      }
      return [...prev, mol];
    });
  };

  const filtered = molecules.filter((m) => {
    const matchesModel = filterModel === "All" || (m.model || "").includes(filterModel);
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q || m.name.toLowerCase().includes(q) || m.smiles.toLowerCase().includes(q);
    return matchesModel && matchesSearch;
  });

  const filteredHistory = history.filter((run) => {
    const matchesDomain = historyDomainFilter === "all" || run.domain === historyDomainFilter;
    const q = historyQuery.trim().toLowerCase();
    const matchesPrompt =
      !q ||
      run.prompt.toLowerCase().includes(q) ||
      run.model.toLowerCase().includes(q) ||
      DOMAIN_MODELS[run.domain]?.shortLabel.toLowerCase().includes(q);
    return matchesDomain && matchesPrompt;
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

  const handleReopenRun = (run: GenerationHistoryEntry) => {
    queueReopenHistoryRun(run);
    router.push("/#prompt-designer");
  };

  const handleClearHistory = () => {
    clearGenerationHistory();
    setHistory([]);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Controls */}
      <div className="lab-surface flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#17202B] text-[#60A5FA]">
              <FlaskConical className="h-6 w-6" />
            </div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-[#F1F5F9] sm:text-[34px]">
              Candidate Workspace
            </h1>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[15px] text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[#17202B] px-3 py-1 font-mono text-[13px] text-[#22D3EE]">
              <Database className="h-4 w-4" />
              {source}
            </span>
            <span className="font-mono text-[14px] tabular-nums">{filtered.length} candidates</span>
            {compareList.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[#A78BFA]/15 px-2.5 py-1 font-mono text-[12px] text-[#A78BFA]">
                <Scale className="h-3.5 w-3.5" />
                {compareList.length}/3 comparing
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="lab-subsurface flex min-h-[46px] items-center gap-2 px-3.5 py-2">
            <Search className="h-5 w-5 text-[#94A3B8]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name or SMILES..."
              aria-label="Search candidates by name or SMILES"
              className="w-48 bg-transparent text-[15px] text-[#F1F5F9] placeholder:text-[#94A3B8]/60 focus:outline-none sm:w-56"
            />
          </div>
          <div className="lab-subsurface flex min-h-[46px] items-center gap-2.5 px-4 py-2">
            <Filter className="h-5 w-5 text-[#22D3EE]" />
            <select
              value={filterModel}
              onChange={(e) => setFilterModel(e.target.value)}
              aria-label="Filter by model"
              className="bg-transparent text-[15px] font-medium text-[#F1F5F9] focus:outline-none"
            >
              <option value="All" className="bg-[#111821]">All Models</option>
              <option value="Model C" className="bg-[#111821]">Model C (QED+Div RL)</option>
              <option value="Model B" className="bg-[#111821]">Model B (QED-Only RL)</option>
              <option value="Model A" className="bg-[#111821]">Model A (Baseline GRU)</option>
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

      {/* Load Error Banner with Retry */}
      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#FB7185]/10 px-4 py-3 text-[14px] text-[#FB7185] ring-1 ring-[#FB7185]/25"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {loadError}
          </span>
          <button
            type="button"
            onClick={fetchMolecules}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#FB7185]/15 px-3 py-1.5 text-[13px] font-medium text-[#FB7185] hover:bg-[#FB7185]/25"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {statusMsg && (
        <div
          role={statusMsg.type === "error" ? "alert" : "status"}
          aria-live="polite"
          className={`rounded-lg px-4 py-3 text-[15px] ring-1 ring-slate-400/15 ${
            statusMsg.type === "error"
              ? "bg-[#FB7185]/10 text-[#FB7185]"
              : "bg-[#10B981]/10 text-[#10B981]"
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Candidate Comparison Panel */}
      <CandidateCompare
        candidates={compareList}
        onRemove={(smiles) => setCompareList((prev) => prev.filter((m) => m.smiles !== smiles))}
        onClear={() => setCompareList([])}
      />

      {/* Saved / Curated Candidate Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="lab-surface h-56 animate-pulse p-5">
              <div className="h-5 w-2/3 rounded bg-[#17202B]" />
              <div className="mt-5 grid grid-cols-3 gap-3">
                <div className="h-10 rounded bg-[#17202B]" />
                <div className="h-10 rounded bg-[#17202B]" />
                <div className="h-10 rounded bg-[#17202B]" />
              </div>
              <div className="mt-5 h-9 rounded bg-[#17202B]" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="lab-surface p-10 text-center">
          <p className="font-display text-lg font-medium text-[#F1F5F9]">No matching candidates found</p>
          <p className="mt-1.5 text-[15px] text-[#94A3B8]">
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
            <MoleculeCard
              key={m.id || idx}
              molecule={m}
              isCompared={compareList.some((c) => c.smiles === m.smiles)}
              onToggleCompare={toggleCompare}
              onSave={handleSave}
            />
          ))}
        </div>
      )}

      {/* Compact Generation History Section (client-side localStorage, zero DB schema changes) */}
      <section className="lab-surface space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-400/15 pb-4">
          <div className="flex items-center gap-2.5">
            <History className="h-5 w-5 text-[#22D3EE]" />
            <div>
              <h2 className="font-display text-xl font-semibold text-[#F1F5F9]">
                Generation History
              </h2>
              <p className="text-[13px] text-[#94A3B8]">
                Recent on-device runs stored locally in this browser. Reopen any run in the designer.
              </p>
            </div>
          </div>
          {history.length > 0 && (
            <button
              type="button"
              onClick={handleClearHistory}
              className="lab-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] text-[#FB7185] hover:text-[#FB7185]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>

        {history.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="lab-subsurface flex min-h-[38px] items-center gap-2 px-3 py-1.5">
              <Search className="h-4 w-4 text-[#94A3B8]" />
              <input
                type="search"
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder="Filter prompt or model..."
                aria-label="Filter generation history"
                className="w-44 bg-transparent text-[13px] text-[#F1F5F9] placeholder:text-[#94A3B8]/60 focus:outline-none sm:w-56"
              />
            </div>
            <select
              value={historyDomainFilter}
              onChange={(e) => setHistoryDomainFilter(e.target.value as "all" | DomainMode)}
              aria-label="Filter history by domain"
              className="lab-subsurface min-h-[38px] px-3 py-1.5 text-[13px] text-[#F1F5F9] focus:outline-none"
            >
              <option value="all" className="bg-[#111821]">All Domains</option>
              {(Object.keys(DOMAIN_MODELS) as DomainMode[]).map((d) => (
                <option key={d} value={d} className="bg-[#111821]">
                  {DOMAIN_MODELS[d].shortLabel}
                </option>
              ))}
            </select>
          </div>
        )}

        {history.length === 0 ? (
          <div className="rounded-lg bg-[#0E151D] p-8 text-center">
            <p className="font-display text-[16px] font-medium text-[#F1F5F9]">
              No generation history yet
            </p>
            <p className="mt-1 text-[13px] text-[#94A3B8]">
              Generate candidates in the Molecular Design Studio on the homepage to record runs here.
            </p>
          </div>
        ) : filteredHistory.length === 0 ? (
          <div className="rounded-lg bg-[#0E151D] p-6 text-center text-[13px] text-[#94A3B8]">
            No runs match your history filter.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredHistory.map((run) => {
              const cfg = DOMAIN_MODELS[run.domain] ?? DOMAIN_MODELS.drug;
              const dateLabel = new Date(run.createdAt).toLocaleString();
              return (
                <div
                  key={run.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#0E151D] px-4 py-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded px-2 py-0.5 font-mono text-[10px] font-medium ring-1 ${cfg.badgeClass}`}>
                        {cfg.shortLabel}
                      </span>
                      <span className="font-mono text-[11px] text-[#94A3B8]">{run.model}</span>
                      <span className="font-mono text-[11px] text-[#94A3B8]">· {run.candidateCount} candidates</span>
                      {run.elapsedMs !== undefined && (
                        <span className="font-mono text-[11px] text-[#10B981]">· {run.elapsedMs} ms</span>
                      )}
                      <span className="font-mono text-[11px] text-[#94A3B8]">· {dateLabel}</span>
                    </div>
                    <p className="truncate font-mono text-[13px] text-[#F1F5F9]" title={run.prompt}>
                      {run.prompt}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleReopenRun(run)}
                    className="lab-btn-secondary inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2 text-[12px]"
                  >
                    Reopen
                    <ArrowUpRight className="h-3.5 w-3.5 text-[#10B981]" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
