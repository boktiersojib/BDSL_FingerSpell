import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        obsidian: {
          900: "#0A0D12",
          950: "#06080B",
        },
        slatecard: {
          800: "#171E29",
          900: "#11161F",
        },
        teal: {
          400: "#2DD4BF",
          500: "#14B8A6",
          600: "#0D9488",
          700: "#0F766E",
        },
        orange: {
          400: "#FB923C",
          500: "#F97316",
          600: "#EA580C",
        },
        emerald: {
          400: "#34D399",
          500: "#10B981",
          600: "#059669",
        },
      },
      fontFamily: {
        sans: ["var(--font-jakarta)", "system-ui", "sans-serif"],
        bangla: ["var(--font-hind-siliguri)", "Noto Sans Bengali", "sans-serif"],
      },
      boxShadow: {
        soft: "0 18px 45px -15px rgba(0, 0, 0, 0.7)",
        card: "0 8px 30px -6px rgba(0, 0, 0, 0.55)",
        "glow-orange": "0 0 26px -4px rgba(249, 115, 22, 0.45)",
        "glow-teal": "0 0 26px -4px rgba(20, 184, 166, 0.35)",
      },
    },
  },
  plugins: [],
};

export default config;
