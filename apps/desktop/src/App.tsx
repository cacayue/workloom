import { useEffect, useState } from 'react';
import { providerClients } from './features/providers/provider-clients.ts'
import './App.css'

function App() {
  const [message, setMessage] = useState('正在检查 Host…')
  useEffect(() => {
    const controller = new AbortController()

    async function checkHost() {
      try {
        // 请求当前页面所在的 Vite 服务，再由 Vite 转发。
        const response = await fetch('/healthz', {
          signal: controller.signal,
        })

        // fetch 遇到 HTTP 404 或 500 仍会返回响应，需要主动检查。
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }

        const health = await response.json()
        setMessage(health?.status === 'ok' ? 'Host 可用' : 'Host 不可用')
      } catch {
        if (!controller.signal.aborted) {
          setMessage('Host 不可用')
        }
      }
    }

    void checkHost();

    return () => controller.abort();
  }
  , [])
  return (
    <main>
      <h1>Workloom</h1>
      <p role="status">{message}</p>
      <section aria-label="Providers">
        <ul>
          {providerClients.definitions.map((client) => (
            <li key={client.driverKind}>{client.label}</li>
          ))}
        </ul>
      </section>
    </main>
  )
}

export default App
