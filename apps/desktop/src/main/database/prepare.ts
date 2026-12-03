import { BrowserWindow, utilityProcess } from 'electron'
import { databasePath } from '.'
import { needsMaintenance, removeOldBackup } from './maintenance'
import workerPath from './maintenance-worker?modulePath'

const NOTICE_HTML = `<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<style>
  body { margin: 0; height: 100vh; display: grid; place-content: center; gap: 8px;
    text-align: center; font: 13px system-ui, sans-serif;
    background: #f5eff8; color: #6b4f8a; }
  strong { font-size: 15px; color: #3d2558; }
</style>
<strong>Organizando a biblioteca…</strong>
<span>Pode levar um minuto e só acontece uma vez.</span></html>`

function openNotice(): BrowserWindow {
  const window = new BrowserWindow({
    width: 380,
    height: 150,
    frame: false,
    resizable: false,
    closable: false,
    title: 'Pastelplay',
    webPreferences: { sandbox: true, contextIsolation: true },
  })
  void window.loadURL(
    `data:text/html;charset=utf-8,${encodeURIComponent(NOTICE_HTML)}`,
  )

  return window
}

// Antes de abrir o banco. Devolve como fechar o aviso, pra chamar só depois de
// criar a janela principal: sem nenhuma janela, o app encerra no Windows/Linux
export async function prepareDatabase(): Promise<() => void> {
  const path = databasePath()

  if (!needsMaintenance(path)) {
    removeOldBackup(path)
    return () => {}
  }

  const notice = openNotice()
  const code = await new Promise<number>((resolve) => {
    utilityProcess
      .fork(workerPath, [path], { serviceName: 'Pastelplay Database' })
      .once('exit', resolve)
  })

  if (code !== 0) {
    throw new Error('A atualização do banco de dados não terminou.')
  }

  return () => notice.destroy()
}
