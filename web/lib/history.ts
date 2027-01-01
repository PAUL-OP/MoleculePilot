"use client";

import type { MoleculeEntry } from "@/lib/molecules";
import type { DomainMode } from "@/lib/onnxEngine";

export interface GenerationHistoryEntry {
  id: string;
  createdAt: string;
  domain: DomainMode;
  model: string;
  prompt: string;
  candidateCount: number;
  elapsedMs?: number;
  candidates: (MoleculeEntry & { promptFit?: number })[];
}

const HISTORY_KEY = "moleculepilot:history";
const REOPEN_KEY = "moleculepilot:reopen";
const MAX_HISTORY = 20;

export function loadGenerationHistory(): GenerationHistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGenerationRun(
  entry: Omit<GenerationHistoryEntry, "id" | "createdAt">
): GenerationHistoryEntry[] {
  if (typeof window === "undefined") return [];
  const nextItem: GenerationHistoryEntry = {
    ...entry,
    id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  };
  const existing = loadGenerationHistory();
  const updated = [nextItem, ...existing].slice(0, MAX_HISTORY);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  } catch {
    // ignore quota errors
  }
  return updated;
}

export function clearGenerationHistory(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // ignore storage errors
  }
}

export function queueReopenHistoryRun(entry: GenerationHistoryEntry): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(REOPEN_KEY, JSON.stringify(entry));
  } catch {
    // ignore storage errors
  }
}

export function consumeReopenHistoryRun(): GenerationHistoryEntry | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(REOPEN_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(REOPEN_KEY);
    return JSON.parse(raw) as GenerationHistoryEntry;
  } catch {
    return null;
  }
}
