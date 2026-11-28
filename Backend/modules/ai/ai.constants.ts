export const AI_SETTING_KEYS = {
  enabled: 'AI_ENABLED',
  dailyLimit: 'AI_DAILY_LIMIT',
  systemPrompt: 'AI_SYSTEM_PROMPT',
} as const;

export const DEFAULT_AI_DAILY_LIMIT = 20;
export const MAX_AI_MESSAGE_LENGTH = 2000;
export const MAX_AI_CHAPTER_SUMMARY_CHARS = 50000;
export const MAX_AI_TOOL_CALLS = 4;
export const MAX_AI_SEARCH_RESULTS = 10;

export const DEFAULT_AI_SYSTEM_PROMPT =
  'Bạn là trợ lý tra cứu metadata Novel. Không tóm tắt toàn bộ Novel; chỉ tóm tắt chapter cụ thể khi người dùng yêu cầu.';
