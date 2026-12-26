/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#eef1ff',
          100: '#dce2ff',
          200: '#b8c4ff',
          300: '#8a9bff',
          400: '#5d74f0',
          500: '#354edb',
          600: '#344ddb',
          700: '#2b40c4',
          800: '#23349e',
          900: '#1c2878',
        },
        secondary: {
          500: '#515665',
          600: '#202435',
        }
      },
      fontFamily: {
        sans: ['Arial', 'sans-serif'],
        serif: ['Georgia', 'serif'],
      },
      animation: {
        'float': 'float 6s ease-in-out infinite',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-10px)' },
        }
      }
    },
  },
  plugins: [],
}
