import { runMaintenance } from './maintenance'

// Processo à parte (utilityProcess): no principal, a migração travava o
// Chromium por tanto tempo que a janela abria em branco
const path = process.argv[2]

if (!path) {
  throw new Error('Caminho do banco não informado')
}

try {
  runMaintenance(path)
  process.exit(0)
} catch (error) {
  console.error(error)
  process.exit(1)
}
