export type Role = 'user' | 'assistant' | 'system' | 'tool';

export interface Message {
  role: Role;
  content: string;
  model?: string;
}

export interface Conversation {
  id: string;
  title?: string;
  messages: Message[];
}

/** One reply of the model we want to bring back, with the user message that led to it. */
export interface Exchange {
  conversationId: string;
  context: string;
  reply: string;
}

export type PiiType = 'EMAIL' | 'PHONE' | 'CARD' | 'IP' | 'URL' | 'NAME';
export type PiiCounts = Record<PiiType, number>;

export type Format = 'chatgpt' | 'json-array' | 'csv' | 'unknown';

export class ImportError extends Error {
  readonly expected = ['ChatGPT export (conversations.json)', 'JSON array of conversations', 'CSV with conversation_id, role, content'];
  constructor(message: string) {
    super(message);
    this.name = 'ImportError';
  }
}

export const UNKNOWN_MODEL = 'unknown model';
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
