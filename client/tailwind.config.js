/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        ice: {
          50: '#F4F8FF',
          100: '#EFF6FF',
          200: '#DBEAFE',
          300: '#BFDBFE',
        },
        royal: {
          500: '#3B82F6',
          600: '#2563EB',
          700: '#1D4ED8',
        },
        mint: {
          50: '#ECFDF5',
          100: '#D1FAE5',
          200: '#A7F3D0',
          700: '#047857',
          800: '#065F46',
        },
        coral: {
          50: '#FEF2F2',
          100: '#FEE2E2',
          200: '#FECACA',
          700: '#B91C1C',
          800: '#991B1B',
        },
      },
      boxShadow: {
        soft: '0 8px 28px -12px rgba(37, 99, 235, 0.12), 0 2px 10px -4px rgba(30, 41, 59, 0.05)',
        card: '0 10px 32px -14px rgba(37, 99, 235, 0.15), 0 4px 12px -6px rgba(30, 41, 59, 0.05)',
        hover: '0 18px 40px -14px rgba(37, 99, 235, 0.2), 0 6px 16px -8px rgba(30, 41, 59, 0.07)',
      },
      borderRadius: {
        '2xl': '16px',
      },
    },
  },
  plugins: [],
};
