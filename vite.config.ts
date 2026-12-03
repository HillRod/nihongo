import react from '@vitejs/plugin-react'
import { rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  base: command === 'serve' ? '/' : '/nihongo/',
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [
    react(),
    {
      name: 'exclude-kanjiapi-full-dataset',
      apply: 'build',
      async closeBundle() {
        await rm(resolve(process.cwd(), 'dist', 'kanji', 'kanjiapi_full.json'), { force: true })
      },
    },
  ],
}))
