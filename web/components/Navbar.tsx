"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Atom, BarChart3, Cpu, FlaskConical, Home } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/workspace", label: "Workspace", icon: FlaskConical },
  { href: "/inspector", label: "Inspector", icon: Cpu },
  { href: "/benchmark", label: "Benchmark", icon: BarChart3 },
  { href: "/telemetry", label: "Telemetry", icon: Activity },
];

export default function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-400/15 bg-[#0A0F14]/92 backdrop-blur-md">
      <div className="flex min-h-[76px] w-full items-center justify-between gap-4 px-5 py-3 lg:px-10">
        <Link href="/" className="flex shrink-0 items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-400/20 bg-[#111821] text-[#10B981]">
            <Atom className="h-5 w-5" />
          </div>
          <div>
            <span className="font-display text-lg font-semibold tracking-tight text-[#F1F5F9]">
              MoleculePilot
            </span>
            <span className="block font-mono text-[11px] uppercase tracking-widest text-[#94A3B8]">
              Molecular Studio
            </span>
          </div>
        </Link>

        <nav
          className="flex items-center gap-1 overflow-x-auto py-1"
          aria-label="Primary navigation"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative inline-flex min-h-[46px] shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-[15px] font-medium transition ${
                  active
                    ? "bg-[#17202B] text-[#F1F5F9]"
                    : "text-[#94A3B8] hover:bg-[#111821] hover:text-[#F1F5F9]"
                }`}
              >
                <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? "text-[#10B981]" : ""}`} />
                <span>{item.label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-[#10B981]"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="hidden shrink-0 items-center gap-2 rounded-lg border border-slate-400/15 bg-[#111821] px-3.5 py-2 font-mono text-[12px] text-[#94A3B8] lg:inline-flex">
          <span className="h-2 w-2 rounded-full bg-[#10B981]" />
          Model C · Ready
        </div>
      </div>
    </header>
  );
}
