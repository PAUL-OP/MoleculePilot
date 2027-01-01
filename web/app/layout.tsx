import type { Metadata } from "next";
import { IBM_Plex_Mono, Manrope, Space_Grotesk } from "next/font/google";
import Navbar from "@/components/Navbar";
import SmoothScrollAndMotion from "@/components/SmoothScrollAndMotion";
import "./globals.css";

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MoleculePilot — Computational Chemistry & 3D Molecular Studio",
  description: "AI-powered molecular generation, RDKit ADMET profiling, and interactive 3D conformer inspection",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${manrope.variable} ${spaceGrotesk.variable} ${ibmPlexMono.variable}`}>
      <body className="lab-grain min-h-screen w-full bg-[#0A0F14] font-sans text-[#F1F5F9] antialiased">
        <SmoothScrollAndMotion />
        <Navbar />
        <main className="w-full px-5 py-6 lg:px-10">{children}</main>
      </body>
    </html>
  );
}
