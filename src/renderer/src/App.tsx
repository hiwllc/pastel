import { useState } from 'react'
import type { AppApi } from '../../shared/ipc'
import electronLogo from './assets/electron.svg'

function App(): React.JSX.Element {
  const [ipcResponse, setIpcResponse] = useState('aguardando')
  const api = (window as typeof window & { api: AppApi }).api

  const handlePing = async (): Promise<void> => {
    setIpcResponse(await api.ping())
  }

  return (
    <>
      <img alt="logo" className="logo" src={electronLogo} />
      <div className="creator">Pastelplay</div>
      <div className="text">
        Electron + <span className="react">React</span>
        &nbsp;+ <span className="ts">TypeScript</span>
      </div>
      <p className="tip">
        IPC isolado: <code>{ipcResponse}</code>
      </p>
      <div className="actions">
        <div className="action">
          <button type="button" onClick={handlePing}>
            Testar ping
          </button>
        </div>
      </div>
    </>
  )
}

export default App
