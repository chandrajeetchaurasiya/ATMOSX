import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        strictExecutionOrder: true,
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /node_modules[\\/](react|react-dom|scheduler|use-sync-external-store)([\\/]|$)/,
              priority: 30,
            },
            {
              name: 'three-vendor',
              test: /node_modules[\\/](@react-three|three)([\\/]|$)/,
              priority: 25,
            },
            {
              name: 'map-vendor',
              test: /node_modules[\\/](maplibre-gl|@mapbox|@maplibre)([\\/]|$)/,
              priority: 20,
            },
            {
              name: 'charts-vendor',
              test: /node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor)([\\/]|$)/,
              priority: 15,
            },
            {
              name: 'vendor',
              test: /node_modules[\\/]/,
              priority: 0,
            },
          ],
        },
      },
    },
  },
})