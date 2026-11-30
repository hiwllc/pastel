import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Data/hora do build (horário de Brasília), mostrada no rodapé do pareamento e
// nos Ajustes: o service worker pode servir uma versão antiga, e assim dá pra
// saber qual está aberta
const build = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  dateStyle: 'short',
  timeStyle: 'short',
}).format(new Date())

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __APP_BUILD__: JSON.stringify(build),
  },
  server: {
    // Acessível pelo celular na mesma rede (pnpm dev → http://<ip do Mac>:5180)
    host: true,
    port: 5180,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
  },
})
