import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "#1B4332",
          foreground: "#FFFFFF",
          container: "#E9F5EE",
        },
        secondary: {
          DEFAULT: "#FDFBF7",
          foreground: "#1B4332",
          container: "#FDF3E7",
        },
        background: "#FDFBF7",
        foreground: "#1B4332",
        accent: {
          DEFAULT: "#BC6C25",
          foreground: "#FFFFFF",
        },
        card: {
          DEFAULT: "#FFFFFF",
          foreground: "#1B4332",
        },
        muted: {
          DEFAULT: "#F1F5F9",
          foreground: "#64748B",
          strong: "#475569",
        },
        border: {
          DEFAULT: "#E2E8F0",
          strong: "#CBD5E1",
        },
        delivered: {
          DEFAULT: "#2D6A4F",
          surface: "#E9F5EE",
        },
        paused: {
          DEFAULT: "#BC6C25",
          surface: "#FDF3E7",
        },
        missed: {
          DEFAULT: "#9B2226",
          surface: "#FCEAEA",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        serif: ["var(--font-playfair)", "Georgia", "serif"],
        script: ["var(--font-great-vibes)", "cursive"],
      },
      borderRadius: {
        sm: "8px",
        DEFAULT: "12px",
        md: "12px",
        lg: "16px",
        xl: "20px",
        full: "9999px",
      },
      boxShadow: {
        card: "0 2px 8px rgba(27, 67, 50, 0.04)",
      },
    },
  },
  plugins: [],
};

export default config;
