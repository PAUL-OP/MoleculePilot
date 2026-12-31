import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        lab: {
          bg: "var(--bg-main)",
          surface: "var(--surface-primary)",
          subsurface: "var(--surface-secondary)",
          border: "var(--border-slate)",
          text: "var(--text-primary)",
          muted: "var(--text-secondary)",
          blue: "var(--accent-blue)",
          cyan: "var(--accent-cyan)",
          violet: "var(--accent-violet)",
          amber: "var(--accent-amber)",
          emerald: "var(--accent-emerald)",
        },
      },
      boxShadow: {
        "lab-card": "inset 0 1px 0 rgba(255, 255, 255, 0.04), 0 12px 28px -12px rgba(0, 0, 0, 0.45)",
      },
    },
  },
  plugins: [],
};

export default config;
