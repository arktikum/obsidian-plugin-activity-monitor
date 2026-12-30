import { copyFileSync } from 'node:fs'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  plugins: [
    {
      name: 'copy-manifest',
      closeBundle: () => copyFileSync('manifest.json', 'dist/manifest.json'),
    },
  ],
  build: {
    sourcemap: mode === 'production' ? false : 'inline',
    cssCodeSplit: false,
    lib: { entry: 'src/main.ts', formats: ['cjs'], fileName: () => 'main.js' },
    rollupOptions: {
      external: ['obsidian', 'electron'],
      output: { assetFileNames: 'styles.[ext]', exports: 'default' },
    },
  },
}))
