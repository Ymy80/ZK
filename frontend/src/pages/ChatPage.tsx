import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { api, streamChat } from '../api/client'
import type { ChatMessage, Conversation, ModelInfo, SearchResult } from '../api/types'
import { useAuth } from '../auth/AuthContext'
import { MarkdownView } from '../components/MarkdownView'

const MODEL_KEY = 'ds_model'

export function ChatPage() {
  const { user, loading, logout } = useAuth()
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState<number | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [models, setModels] = useState<ModelInfo[]>([])
  const [model, setModel] = useState(
    () => localStorage.getItem(MODEL_KEY) || 'deepseek-flash',
  )
  const [input, setInput] = useState('')
  const [deepThinking, setDeepThinking] = useState(false)
  const [webSearch, setWebSearch] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<number | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  const active = useMemo(
    () => conversations.find((c) => c.id === activeId) || null,
    [conversations, activeId],
  )

  const refreshConversations = useCallback(async () => {
    const list = await api.listConversations()
    setConversations(list)
    return list
  }, [])

  useEffect(() => {
    if (!user) return
    Promise.all([refreshConversations(), api.models()])
      .then(([list, modelList]) => {
        setModels(modelList)
        setActiveId((prev) => prev ?? list[0]?.id ?? null)
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
  }, [user, refreshConversations])

  useEffect(() => {
    if (!activeId) {
      setMessages([])
      return
    }
    api
      .listMessages(activeId)
      .then(setMessages)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
  }, [activeId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  useEffect(() => {
    localStorage.setItem(MODEL_KEY, model)
  }, [model])

  if (!loading && !user) return <Navigate to="/login" replace />
  if (loading) return <div className="loading-screen">加载中…</div>

  async function handleNewChat() {
    setError(null)
    try {
      const conv = await api.createConversation()
      await refreshConversations()
      setActiveId(conv.id)
      setMessages([])
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  async function handleDelete(id: number) {
    if (!confirm('确定删除该会话？')) return
    try {
      await api.deleteConversation(id)
      const list = await refreshConversations()
      if (activeId === id) {
        setActiveId(list[0]?.id ?? null)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  async function handleRenameSubmit(id: number) {
    const title = renameValue.trim()
    if (!title) return
    try {
      await api.renameConversation(id, title)
      setRenamingId(null)
      await refreshConversations()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  async function handleSend(e?: FormEvent) {
    e?.preventDefault()
    const text = input.trim()
    if (!text || sending) return
    setSending(true)
    setError(null)
    setInput('')

    const tempUser: ChatMessage = {
      id: Date.now(),
      role: 'user',
      content: text,
    }
    const tempAssistant: ChatMessage = {
      id: Date.now() + 1,
      role: 'assistant',
      content: '',
      reasoning_content: '',
      search_results: null,
      streaming: true,
      thinking: deepThinking,
      model,
      web_search: webSearch,
    }
    setMessages((prev) => [...prev, tempUser, tempAssistant])

    const controller = new AbortController()
    abortRef.current = controller
    let reasoning = ''
    let content = ''
    let search: SearchResult[] | null = null
    let convId = activeId
    const thinkStartedAt = deepThinking ? Date.now() : 0
    let thinkSeconds: number | null = null

    try {
      await streamChat(
        {
          conversation_id: activeId,
          content: text,
          model,
          deep_thinking: deepThinking,
          web_search: webSearch,
        },
        {
          onMeta: ({ conversation_id }) => {
            convId = conversation_id
            setActiveId(conversation_id)
          },
          onReasoning: (delta) => {
            reasoning += delta
            const elapsed = thinkStartedAt
              ? Math.max(1, Math.round((Date.now() - thinkStartedAt) / 1000))
              : null
            setMessages((prev) => {
              const copy = [...prev]
              const last = copy[copy.length - 1]
              if (last?.role === 'assistant') {
                copy[copy.length - 1] = {
                  ...last,
                  reasoning_content: reasoning,
                  reasoning_seconds: elapsed,
                  thinking: true,
                }
              }
              return copy
            })
          },
          onSearch: (results) => {
            search = results
            setMessages((prev) => {
              const copy = [...prev]
              const last = copy[copy.length - 1]
              if (last?.role === 'assistant') {
                copy[copy.length - 1] = { ...last, search_results: results }
              }
              return copy
            })
          },
          onContent: (delta) => {
            if (thinkStartedAt && thinkSeconds === null) {
              thinkSeconds = Math.max(1, Math.round((Date.now() - thinkStartedAt) / 1000))
            }
            content += delta
            setMessages((prev) => {
              const copy = [...prev]
              const last = copy[copy.length - 1]
              if (last?.role === 'assistant') {
                copy[copy.length - 1] = {
                  ...last,
                  content,
                  thinking: false,
                  reasoning_seconds: thinkSeconds ?? last.reasoning_seconds,
                }
              }
              return copy
            })
          },
          onError: (message) => setError(message),
        },
        controller.signal,
      )
      await refreshConversations()
      if (thinkStartedAt && thinkSeconds === null) {
        thinkSeconds = Math.max(1, Math.round((Date.now() - thinkStartedAt) / 1000))
      }
      if (convId) {
        const latest = await api.listMessages(convId)
        setMessages(
          latest.map((msg, idx) =>
            idx === latest.length - 1 && msg.role === 'assistant'
              ? {
                  ...msg,
                  reasoning_seconds: thinkSeconds,
                  thinking: false,
                  streaming: false,
                }
              : msg,
          ),
        )
      } else {
        setMessages((prev) => {
          const copy = [...prev]
          const last = copy[copy.length - 1]
          if (last?.role === 'assistant') {
            copy[copy.length - 1] = {
              ...last,
              content,
              reasoning_content: reasoning || null,
              reasoning_seconds: thinkSeconds,
              search_results: search,
              streaming: false,
              thinking: false,
            }
          }
          return copy
        })
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError(err instanceof Error ? err.message : String(err))
        setMessages((prev) => prev.filter((m) => m.id !== tempUser.id && m.id !== tempAssistant.id))
        setInput(text)
      }
    } finally {
      setSending(false)
      abortRef.current = null
    }
  }

  return (
    <div className="chat-layout">
      <aside className="sidebar">
        <button className="new-chat" type="button" onClick={handleNewChat}>
          ＋ 新对话
        </button>
        <div className="conv-list">
          {conversations.map((c) => (
            <div
              key={c.id}
              className={`conv-item ${c.id === activeId ? 'active' : ''}`}
              onClick={() => setActiveId(c.id)}
            >
              {renamingId === c.id ? (
                <form
                  className="rename-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void handleRenameSubmit(c.id)
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    autoFocus
                  />
                  <button type="submit">保存</button>
                </form>
              ) : (
                <>
                  <span className="conv-title">{c.title}</span>
                  <div className="conv-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      title="重命名"
                      onClick={() => {
                        setRenamingId(c.id)
                        setRenameValue(c.title)
                      }}
                    >
                      改
                    </button>
                    <button type="button" title="删除" onClick={() => void handleDelete(c.id)}>
                      删
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
        <div className="sidebar-footer">
          <div className="user-chip">{user?.username}</div>
          <button type="button" className="logout" onClick={logout}>
            退出
          </button>
        </div>
      </aside>

      <main className="chat-main">
        <header className="chat-header">
          <h2>{active?.title || 'DeepSeek Chat'}</h2>
        </header>

        <div className="messages">
          {messages.length === 0 && (
            <div className="empty">
              <h3>有什么可以帮你的？</h3>
              <p>支持深度思考、联网搜索与 Markdown 流式渲染</p>
            </div>
          )}
          {messages.map((m) => (
            <div key={m.id} className={`msg ${m.role}`}>
              <div className="msg-role">{m.role === 'user' ? '你' : 'DeepSeek'}</div>
              <div className="msg-body">
                {m.role === 'assistant' && m.search_results && m.search_results.length > 0 && (
                  <div className="search-cards">
                    {m.search_results.map((r, i) => (
                      <a key={i} className="search-card" href={r.url} target="_blank" rel="noreferrer">
                        <strong>{r.title}</strong>
                        <span>{r.snippet}</span>
                      </a>
                    ))}
                  </div>
                )}
                {m.role === 'assistant' && (m.reasoning_content || m.thinking) && (
                  <details
                    className={`reasoning ${m.thinking ? 'thinking' : ''}`}
                    open={m.thinking || !!m.streaming || !m.content}
                  >
                    <summary>
                      <span className="reasoning-icon">{m.thinking ? '◐' : '✓'}</span>
                      {m.thinking
                        ? `正在深度思考${m.reasoning_seconds ? `（${m.reasoning_seconds}s）` : '…'}`
                        : `已深度思考${m.reasoning_seconds ? `（用时 ${m.reasoning_seconds} 秒）` : ''}`}
                    </summary>
                    <pre className="reasoning-body">
                      {m.reasoning_content || '正在展开推理步骤…'}
                      {m.thinking && <span className="cursor">▍</span>}
                    </pre>
                  </details>
                )}
                {m.role === 'user' ? (
                  <div className="user-text">{m.content}</div>
                ) : (
                  <MarkdownView content={m.content} />
                )}
                {m.streaming && !m.content && !m.thinking && <span className="cursor">▍</span>}
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {error && <div className="banner-error">{error}</div>}

        <form className="composer" onSubmit={(e) => void handleSend(e)}>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="给 DeepSeek 发送消息"
            rows={2}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void handleSend()
              }
            }}
          />
          <div className="composer-bar">
            <div className="toggles">
              <button
                type="button"
                className={`chip ${deepThinking ? 'on' : ''}`}
                onClick={() => setDeepThinking((v) => !v)}
              >
                深度思考
              </button>
              <button
                type="button"
                className={`chip ${webSearch ? 'on' : ''}`}
                onClick={() => setWebSearch((v) => !v)}
              >
                联网搜索
              </button>
              <select value={model} onChange={(e) => setModel(e.target.value)}>
                {(models.length
                  ? models
                  : [
                      { id: 'deepseek-flash', name: 'DeepSeek Flash', description: '' },
                      { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', description: '' },
                    ]
                ).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="send" disabled={sending || !input.trim()}>
              {sending ? '…' : '发送'}
            </button>
          </div>
        </form>
      </main>
    </div>
  )
}
