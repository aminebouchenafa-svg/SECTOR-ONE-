import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'

const VERSION = process.env.APP_VERSION ?? '1.0.0'

export default defineConfig({
  base: './',
  plugins: [preact(), { name: 'version-json', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: VERSION }) }) } }],
  define: { __APP_VERSION__: JSON.stringify(VERSION) },
  build: { target: 'es2022', assetsInlineLimit: 0 },
  test: { environment: 'node', include: ['src/**/*.test.ts'] }
})
