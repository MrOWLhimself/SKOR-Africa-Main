import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import path from 'path'

// Production build keeps route-level React.lazy() splitting enabled.
// The previous inlineDynamicImports setting forced the entire application into
// one large JavaScript bundle, which increased first-load cost on mobile.
export default defineConfig({
  logLevel: 'error',
  build: {
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        // Keep shared helpers out of feature libraries. Otherwise importing clsx
        // or Vite's preload helper eagerly pulls charts/PDF code into every page.
        onlyExplicitManualChunks: false,
        manualChunks(id) {
          if (id.includes('vite/preload-helper') || id.includes('commonjsHelpers')) return 'vendor-runtime'
          if (id.includes('/clsx/') || id.includes('/classnames/')) return 'vendor-ui-utils' 
          if (!id.includes('node_modules')) return undefined

          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('react-router-dom')) {
            return 'vendor-react'
          }
          if (id.includes('@supabase/')) return 'vendor-supabase'
          if (id.includes('@tanstack/react-query')) return 'vendor-query'
          if (id.includes('recharts') || id.includes('d3-')) return 'vendor-charts'
          if (id.includes('jspdf') || id.includes('html2canvas')) return 'vendor-documents'

          return undefined
        },
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  plugins: [react()],
})
