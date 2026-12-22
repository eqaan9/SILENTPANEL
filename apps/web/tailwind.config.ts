import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        background: '#0a0e1a',
        surface: '#121826',
        primary: '#7c3aed',
        accent: '#22d3ee',
      },
    },
  },
  plugins: [],
};
export default config;