/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        critical: "#dc2626",
        pending: "#f59e0b",
        success: "#16a34a",
        muted: "rgba(15, 23, 42, 0.66)",
      },
    },
  },
  plugins: [],
};
