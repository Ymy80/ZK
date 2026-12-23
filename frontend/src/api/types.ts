export type User = { id: number; username: string }

export type AuthResponse = {
  access_token: string
  token_type: string
  user: User
}

export type Conversation = {
  id: number
  title: string
  model: string
  created_at?: string
  updated_at?: string
}

export type SearchResult = {
  title: string
  url: string
  snippet: string
}

export type ChatMessage = {
  id: number
  role: 'user' | 'assistant'
  content: string
  reasoning_content?: string | null
  reasoning_seconds?: number | null
  model?: string | null
  web_search?: boolean
  search_results?: SearchResult[] | null
  created_at?: string
  streaming?: boolean
  thinking?: boolean
}

export type ModelInfo = {
  id: string
  name: string
  description: string
}
