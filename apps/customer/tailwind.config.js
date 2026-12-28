/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,jsx,ts,tsx}",
    "./components/**/*.{js,jsx,ts,tsx}",
  ],
  presets: [require("nativewind/preset")],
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
        sans: ["Inter_400Regular"],
        "sans-medium": ["Inter_500Medium"],
        "sans-semibold": ["Inter_600SemiBold"],
        "sans-bold": ["Inter_700Bold"],
        serif: ["PlayfairDisplay_600SemiBold"],
        "serif-bold": ["PlayfairDisplay_700Bold"],
        script: ["GreatVibes_400Regular"],
      },
      borderRadius: {
        sm: "8px",
        DEFAULT: "12px",
        md: "12px",
        lg: "16px",
        xl: "20px",
        full: "9999px",
      },
    },
  },
  plugins: [],
};
