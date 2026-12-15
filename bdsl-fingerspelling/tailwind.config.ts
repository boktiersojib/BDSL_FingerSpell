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
        cream: {
          50: "#FDFCFB",
          100: "#FAF8F5",
          200: "#F3EFE8",
          300: "#E6DFD3",
        },
        teal: {
          600: "#0D9488",
          700: "#0F766E",
          800: "#115E59",
          900: "#134E4A",
        },
        terracotta: {
          500: "#F97316",
          600: "#EA580C",
          700: "#C2410C",
        },
        emerald: {
          500: "#10B981",
          600: "#059669",
        },
      },
      fontFamily: {
        sans: ["var(--font-jakarta)", "system-ui", "sans-serif"],
        bangla: ["var(--font-hind-siliguri)", "Noto Sans Bengali", "sans-serif"],
      },
      boxShadow: {
        soft: "0 10px 30px -10px rgba(15, 118, 110, 0.12)",
        card: "0 4px 24px -4px rgba(17, 24, 39, 0.06)",
      },
    },
  },
  plugins: [],
};

export default config;
