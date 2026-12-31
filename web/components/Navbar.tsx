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
    <header className="sticky top-0 z-40 w-full border-b border-emerald-400/15 bg-[#051110]/90 backdrop-blur-md">
      <div className="flex min-h-[78px] w-full items-center justify-between gap-4 px-5 py-3.5 lg:px-10">
        <Link href="/" className="flex shrink-0 items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 text-[#2EE59D] ring-1 ring-emerald-400/35 shadow-[0_0_18px_rgba(46,229,157,0.2)]">
            <Atom className="h-6 w-6" />
          </div>
          <span className="text-xl font-semibold tracking-tight text-[#EDF7F4]">
            MoleculePilot
          </span>
        </Link>

        <nav
          className="flex items-center gap-1.5 overflow-x-auto py-1"
          aria-label="Primary navigation"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex min-h-[48px] shrink-0 items-center gap-2.5 rounded-full px-5 py-2.5 text-[15px] font-medium transition ${
                  active
                    ? "bg-emerald-500/15 text-[#2EE59D] ring-1 ring-emerald-400/45 shadow-[0_0_16px_rgba(46,229,157,0.18)]"
                    : "text-[#9CB8B0] hover:bg-emerald-500/10 hover:text-[#EDF7F4]"
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="hidden shrink-0 items-center gap-2 rounded-full border border-emerald-400/25 bg-[#0A1B19] px-4 py-2 text-[14px] font-medium text-[#EDF7F4] lg:inline-flex">
          <span className="h-2.5 w-2.5 rounded-full bg-[#2EE59D] shadow-[0_0_10px_#2ee59d]" />
          AI-Powered
        </div>
      </div>
    </header>
  );
}
