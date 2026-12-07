import { fileURLToPath } from 'node:url';

// Absolute, forward-slashed paths so the content scan works from any start folder (and on Windows).
const here = p => fileURLToPath(new URL(p, import.meta.url)).split('\\').join('/');

/** Design 10 (Tonal · mix): tinted blocks, no borders, no shadows, Outfit over DM Sans. */
export default {
  content: [here('./index.html'), here('./src') + '/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ground: '#F4F3F8', ink: '#17162A', body: '#55536B', mute: '#8E8CA3', line: '#ECEAF5',
        brand: { DEFAULT: '#5B4BE6', tint: '#E8E5FB', deep: '#4334C8' },
        leaf: { DEFAULT: '#1E9E6A', tint: '#DDF3E8' },
        sky: { DEFAULT: '#2F7BE8', tint: '#DDEBFB' },
        amber: { DEFAULT: '#D98A1B', tint: '#FBEED3', deep: '#8A5600' },
        rose: { DEFAULT: '#D9506A', tint: '#FBE1E4', deep: '#B4233C' },
        sun: '#FFE08A', coral: '#FF7A59',
      },
      fontFamily: {
        display: ['"Outfit Variable"', 'system-ui', 'sans-serif'],
        sans: ['"DM Sans Variable"', 'system-ui', 'sans-serif'],
      },
      borderRadius: { tile: '24px', panel: '30px' },
    },
  },
  plugins: [],
};
