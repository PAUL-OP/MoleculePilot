import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "var(--font-sans)", "ui-sans-serif", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        lab: {
          bg: "var(--bg-canvas)",
          surface: "var(--surface-1)",
          subsurface: "var(--surface-2)",
          border: "var(--border-hairline)",
          text: "var(--text-primary)",
          muted: "var(--text-muted)",
          emerald: "var(--accent-emerald)",
          cyan: "var(--accent-cyan)",
          blue: "var(--accent-blue)",
          violet: "var(--accent-violet)",
          amber: "var(--accent-amber)",
          coral: "var(--accent-coral)",
        },
      },
    },
  },
  plugins: [],
};

export default config;
