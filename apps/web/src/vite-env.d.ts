/// <reference types="vite/client" />

// Data/hora do build (vite.config.ts)
declare const __APP_BUILD__: string

// Exceção à regra "sempre type" do projeto: estender o ImportMetaEnv do Vite
// exige declaration merging, que só existe com interface
// biome-ignore lint/style/useConsistentTypeDefinitions: declaration merging
interface ImportMetaEnv {
  // Endereço da API sugerido na tela de pareamento (opcional)
  readonly VITE_API_URL?: string
}
