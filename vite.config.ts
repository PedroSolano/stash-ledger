import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Código portado do Awakened PoE Trade (PoE 1) importa como '@/parser', '@/assets/data'…; o do Exiled
 * Exchange 2 (PoE 2) usa '@ee2/…'.
 */
export const APT_ALIAS = {
  '@ee2': fileURLToPath(new URL('./src/trade/ee2', import.meta.url)),
  '@': fileURLToPath(new URL('./src/trade/apt', import.meta.url))
}

// Frontend do Tauri: servido em 127.0.0.1:5173 no dev e gerado em dist-web no build.
export default defineConfig({
  root: 'src/renderer',
  plugins: [react()],
  clearScreen: false,
  envPrefix: ['VITE_'],
  resolve: { alias: APT_ALIAS },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  build: {
    outDir: '../../dist-web',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
    // Três páginas: o app, o overlay de alerta e o price check (janelas separadas).
    rollupOptions: {
      // Relativo à pasta do projeto (os scripts npm e o Tauri rodam o build a partir dela).
      input: {
        main: 'src/renderer/index.html',
        overlay: 'src/renderer/overlay.html',
        pricecheck: 'src/renderer/pricecheck.html'
      }
    }
  }
})
