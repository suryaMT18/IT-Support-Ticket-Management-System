/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#243447",
        navy: "#172F4F",
        "brand-blue": "#172F4F",
        "brand-sky": "#176B57",
        "brand-light": "#EAF0F5",
        success: "#16865B",
        warning: "#D69E36",
        error: "#D9534F",
        page: "#F5F7F9",
      },
      boxShadow: {
        panel: "0 4px 18px rgba(36, 52, 71, 0.045)",
      },
    },
  },
  plugins: [],
};
