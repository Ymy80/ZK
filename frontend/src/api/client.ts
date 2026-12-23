import type {
  AuthResponse,
  ChatMessage,
  Conversation,
  ModelInfo,
  SearchResult,
  User,
} from './types'

const TOKEN_KEY = 'ds_token'

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json')
  }
  const token = getToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const res = await fetch(path, { ...init, headers })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const detail = (data as { detail?: string | { msg: string }[] }).detail
    let message = res.statusText
    if (typeof detail === 'string') message = detail
    else if (Array.isArray(detail)) message = detail.map((d) => d.msg).join('; ')
    throw new Error(message || '请求失败')
  }
  return data as T
}

export const api = {
  register: (username: string, password: string) =>
    request<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  login: (username: string, password: string) =>
    request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  me: () => request<User>('/api/auth/me'),
  models: () => request<ModelInfo[]>('/api/models'),
  listConversations: () => request<Conversation[]>('/api/conversations'),
  createConversation: (title?: string) =>
    request<Conversation>('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({ title }),
    }),
  renameConversation: (id: number, title: string) =>
    request<Conversation>(`/api/conversations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    }),
  deleteConversation: (id: number) =>
    request<void>(`/api/conversations/${id}`, { method: 'DELETE' }),
  listMessages: (id: number) =>
    request<ChatMessage[]>(`/api/conversations/${id}/messages`),
}

export type StreamHandlers = {
  onMeta?: (data: { conversation_id: number; message_id: number; model: string }) => void
  onReasoning?: (delta: string) => void
  onSearch?: (results: SearchResult[]) => void
  onContent?: (delta: string) => void
  onDone?: (data: { message_id: number }) => void
  onError?: (message: string) => void
}

export async function streamChat(
  body: {
    conversation_id: number | null
    content: string
    model: string
    deep_thinking: boolean
    web_search: boolean
  },
  handlers: StreamHandlers,
  signal?: AbortSignal,
) {
  const token = getToken()
  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
    signal,
  })
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}))
    throw new Error((data as { detail?: string }).detail || '流式请求失败')
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split('\n\n')
    buffer = parts.pop() || ''
    for (const part of parts) {
      const line = part
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l.startsWith('data:'))
      if (!line) continue
      const json = line.slice(5).trim()
      try {
        const payload = JSON.parse(json) as {
          event: string
          delta?: string
          results?: SearchResult[]
          conversation_id?: number
          message_id?: number
          model?: string
          message?: string
        }
        switch (payload.event) {
          case 'meta':
            handlers.onMeta?.({
              conversation_id: payload.conversation_id!,
              message_id: payload.message_id!,
              model: payload.model!,
            })
            break
          case 'reasoning':
            if (payload.delta) handlers.onReasoning?.(payload.delta)
            break
          case 'search':
            if (payload.results) handlers.onSearch?.(payload.results)
            break
          case 'content':
            if (payload.delta) handlers.onContent?.(payload.delta)
            break
          case 'done':
            handlers.onDone?.({ message_id: payload.message_id! })
            break
          case 'error':
            handlers.onError?.(payload.message || '上游错误')
            break
        }
      } catch {
        // ignore malformed chunk
      }
    }
  }
}
