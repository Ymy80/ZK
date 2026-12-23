import { useEffect, useState } from 'react'
import './App.css'

type Health = { status: string; db: string }

function App() {
  const [health, setHealth] = useState<Health | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/health')
      .then((res) => res.json())
      .then((data: Health) => setHealth(data))
      .catch((err: unknown) => setError(String(err)))
  }, [])

  return (
    <main className="app">
      <h1>DeepSeek Chat</h1>
      <p className="subtitle">项目初始化检查</p>
      {health ? (
        <div className="card">
          <p>
            API: <strong>{health.status}</strong>
          </p>
          <p>
            MySQL: <strong>{health.db}</strong>
          </p>
        </div>
      ) : error ? (
        <p className="error">无法连接后端：{error}</p>
      ) : (
        <p>检查中…</p>
      )}
    </main>
  )
}

export default App
