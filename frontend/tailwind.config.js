/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#040812',
        navy: {
          950: '#060c18',
          900: '#0a1222',
          850: '#0d172a',
          800: '#111e36',
          700: '#192a48',
        },
        cyber: {
          green: '#00e5a3',
          greenDim: '#10b981',
          blue: '#00b4ff',
          blueDim: '#38bdf8',
          amber: '#f59e0b',
          orange: '#fb923c',
          red: '#ef4444',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Space Grotesk"', 'Inter', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        panel: '0 10px 30px -12px rgba(2, 6, 23, 0.7), inset 0 1px 0 0 rgba(148, 163, 184, 0.08)',
        glowGreen: '0 0 24px -6px rgba(0, 229, 163, 0.35)',
        glowBlue: '0 0 24px -6px rgba(0, 180, 255, 0.35)',
      },
      animation: {
        'pulse-subtle': 'pulseSubtle 2.4s ease-in-out infinite',
        'fade-in': 'fadeIn 0.25s ease-out',
        'slide-in': 'slideIn 0.28s cubic-bezier(0.16, 1, 0.3, 1)',
      },
      keyframes: {
        pulseSubtle: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideIn: {
          '0%': { opacity: '0', transform: 'translateX(20px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
      },
    },
  },
  plugins: [],
};
