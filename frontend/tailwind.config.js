/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // Light theme (UI refresh, Dec 2026): light grey page, white cards,
        // near-black text and buttons, pastel badges.
        'background': '#F2F2F4',
        'surface': '#F2F2F4',
        'surface-container': '#FFFFFF',
        'surface-container-low': '#F7F7F8',
        'surface-container-high': '#F0F0F2',
        'surface-container-highest': '#E6E6EA',
        'surface-container-lowest': '#FFFFFF',
        'surface-bright': '#EAEAED',
        'surface-dim': '#F2F2F4',
        'surface-variant': '#E6E6EA',

        'text-primary': '#111113',
        'text-secondary': '#6B6B73',
        'text-metadata': '#8E8E96',

        'on-background': '#111113',
        'on-surface': '#111113',
        'on-surface-variant': '#55555C',
        'on-secondary-fixed': '#FFFFFF',
        'on-tertiary-fixed-variant': '#6B6B73',

        'border-subtle': 'rgba(0, 0, 0, 0.07)',
        'outline-variant': '#D4D4D8',
        'outline': '#A1A1AA',

        'status-success': '#16A34A',
        'status-warning': '#D97706',
        'status-error': '#DC2626',

        'accent-insight-purple': '#7C3AED',
        'accent-insight-blue': '#2563EB',
        'accent-upi-blue': '#2563EB',
        'accent-upi-purple': '#7C3AED',
        'accent-upi-cyan': '#0891B2',

        // Pastel badges and transaction icons
        'pastel-blue': '#DCE8FF',
        'pastel-yellow': '#FFF3BF',
        'pastel-green': '#D9F7C8',
        'pastel-red': '#FBD9D9',

        'nav-surface': '#FFFFFF',
        'primary-container': '#FFFFFF',
        'primary': '#111113',
        // Primary buttons: near-black pill with white text
        'on-primary': '#FFFFFF',
        'primary-fixed': '#111113',
        'primary-fixed-dim': '#26262A',
        'on-primary-fixed': '#FFFFFF',
        'surface-tint': '#111113',
        'secondary': '#55555C'
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        'label-bold': ['Inter', 'sans-serif'],
        'metadata': ['Inter', 'sans-serif'],
        'display-currency': ['Inter', 'sans-serif'],
        'display-currency-mobile': ['Inter', 'sans-serif'],
        'body-sm': ['Inter', 'sans-serif'],
        'body-lg': ['Inter', 'sans-serif'],
        'headline-md': ['Inter', 'sans-serif'],
        'headline-lg': ['Inter', 'sans-serif'],
        'insight-narrative': ['Inter', 'sans-serif']
      },
      fontSize: {
        'metadata': ['11px', { lineHeight: '14px', fontWeight: '500' }],
        'label-bold': ['12px', { lineHeight: '16px', letterSpacing: '0.05em', fontWeight: '700' }],
        'body-sm': ['14px', { lineHeight: '20px', fontWeight: '400' }],
        'body-lg': ['16px', { lineHeight: '24px', fontWeight: '400' }],
        'headline-md': ['20px', { lineHeight: '28px', fontWeight: '600' }],
        'headline-lg': ['24px', { lineHeight: '32px', fontWeight: '600' }],
        'display-currency-mobile': ['32px', { lineHeight: '40px', fontWeight: '700' }],
        'display-currency': ['40px', { lineHeight: '48px', letterSpacing: '-0.02em', fontWeight: '700' }],
        'insight-narrative': ['14px', { lineHeight: '20px', fontWeight: '400' }]
      },
      spacing: {
        'base': '8px',
        'margin-mobile': '20px',
        'margin-desktop': '40px',
        'container-padding': '16px',
        'gutter': '16px',
        'section-gap': '24px'
      },
      borderRadius: {
        'xl': '0.75rem',
        '2xl': '1rem',
        '3xl': '1.5rem',
        'capsule': '2rem'
      }
    },
  },
  plugins: [],
}
