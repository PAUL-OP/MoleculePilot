import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import SmoothScrollAndMotion from "@/components/SmoothScrollAndMotion";
import "./globals.css";

export const metadata: Metadata = {
  title: "MoleculePilot — Computational Chemistry & 3D Molecular Studio",
  description: "AI-powered molecular generation, RDKit ADMET profiling, and interactive 3D conformer inspection",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen w-full bg-[#051110] text-[#EDF7F4] antialiased">
        <SmoothScrollAndMotion />
        <Navbar />
        <main className="w-full px-5 py-6 lg:px-10">{children}</main>
      </body>
    </html>
  );
}
