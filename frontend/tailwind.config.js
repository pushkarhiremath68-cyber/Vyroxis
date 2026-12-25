/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#000000',
        navy: {
          950: '#070709',
          900: '#0c0c0f',
          850: '#121216',
          800: '#18181d',
          700: '#23232a',
        },
        cyber: {
          green: '#34d399',
          greenDim: '#10b981',
          blue: '#f4f4f5',
          blueDim: '#e4e4e7',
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
        panel: '0 14px 36px -14px rgba(0, 0, 0, 0.85), inset 0 1px 0 0 rgba(255, 255, 255, 0.06)',
        glowGreen: '0 6px 20px -6px rgba(255, 255, 255, 0.22)',
        glowBlue: '0 8px 24px -6px rgba(255, 255, 255, 0.22)',
      },
      animation: {
        'pulse-subtle': 'pulseSubtle 2.4s ease-in-out infinite',
        'fade-in': 'fadeIn 0.24s ease-out',
        'slide-in': 'slideIn 0.26s cubic-bezier(0.16, 1, 0.3, 1)',
      },
      keyframes: {
        pulseSubtle: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.5' },
        },
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideIn: {
          '0%': { opacity: '0', transform: 'translateX(16px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
      },
    },
  },
  plugins: [],
};
