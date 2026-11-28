import type { Logger } from '@nestjs/common';


export interface DeepSeekToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}


export interface DeepSeekMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: DeepSeekToolCall[];
  tool_call_id?: string;
  reasoning_content?: string;
}


export interface DeepSeekChatCompletion {
  choices: Array<{
    message: DeepSeekMessage;
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
  };
}


export interface DeepSeekTool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters?: Record<string, unknown>;
  };
}


export interface DeepSeekChatRequest {
  model: string;
  messages: DeepSeekMessage[];
  tools?: DeepSeekTool[];
  tool_choice?: 'auto' | { type: 'function'; function: { name: string } };
  response_format?: { type: 'json_object' };
  thinking: { type: 'disabled' };
}


export class DeepSeekApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'DeepSeekApiError';
  }
}

const DEEPSEEK_CHAT_COMPLETIONS_URL = 'https://api.deepseek.com/chat/completions';
const MAX_ATTEMPTS = 3;
const INITIAL_RETRY_DELAY_MS = 1_000;


export async function requestDeepSeekChatCompletion( apiKey: string, request: DeepSeekChatRequest, logger: Logger,): Promise<DeepSeekChatCompletion> {

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    let response: Response;
    try {

      response = await fetch(DEEPSEEK_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      });
    } catch (error) {

      if (!(error instanceof TypeError)) throw error;

      const networkCode = getNetworkErrorCode(error);
      if (attempt < MAX_ATTEMPTS - 1) {

        const delayMs = INITIAL_RETRY_DELAY_MS * 2 ** attempt;
        logger.warn(
          `DeepSeek network request failed (${networkCode}); retrying in ${delayMs}ms (attempt ${attempt + 1}/${MAX_ATTEMPTS}).`,
        );
        await delay(delayMs);
        continue;
      }

      logger.warn(`DeepSeek network request failed after ${MAX_ATTEMPTS} attempts: ${networkCode}`);
      throw new DeepSeekApiError(
        'Backend không kết nối được tới DeepSeek API. Kiểm tra DNS, mạng Internet, firewall hoặc cấu hình proxy của máy chạy Backend.',
      );
    }


    const responseText = await response.text();
    const responseBody = parseResponseBody(responseText);
    if (!response.ok) {

      const providerMessage = getProviderErrorMessage(responseBody, responseText);
      const temporaryFailure = response.status === 429 || response.status >= 500;
      if (temporaryFailure && attempt < MAX_ATTEMPTS - 1) {

        const delayMs = INITIAL_RETRY_DELAY_MS * 2 ** attempt;
        logger.warn(
          `DeepSeek temporary failure HTTP ${response.status}: ${providerMessage}; retrying in ${delayMs}ms (attempt ${attempt + 1}/${MAX_ATTEMPTS}).`,
        );
        await delay(delayMs);
        continue;
      }

      if (temporaryFailure) {
        logger.warn(
          `DeepSeek temporary failure after ${MAX_ATTEMPTS} attempts, HTTP ${response.status}: ${providerMessage}`,
        );
      }
      throw new DeepSeekApiError(providerMessage, response.status);
    }


    return parseCompletion(responseBody);
  }


  throw new DeepSeekApiError('DeepSeek đang tạm thời không khả dụng. Vui lòng thử lại sau.');
}


function parseResponseBody(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}


function parseCompletion(value: unknown): DeepSeekChatCompletion {

  if (!isRecord(value) || !Array.isArray(value.choices) || !value.choices.length) {
    throw new DeepSeekApiError('DeepSeek trả về response không đúng định dạng.');
  }


  const firstChoice = value.choices[0];
  if (!isRecord(firstChoice) || !isRecord(firstChoice.message)) {
    throw new DeepSeekApiError('DeepSeek không trả về message hợp lệ.');
  }


  const message = firstChoice.message;
  if (message.role !== 'assistant') {
    throw new DeepSeekApiError('DeepSeek trả về nội dung message không hợp lệ.');
  }
  const content = message.content === null
    ? null
    : typeof message.content === 'string'
      ? message.content
      : undefined;
  if (content === undefined) {
    throw new DeepSeekApiError('DeepSeek trả về nội dung message không hợp lệ.');
  }


  let toolCalls: DeepSeekToolCall[] | undefined;
  if (message.tool_calls !== undefined) {
    if (!Array.isArray(message.tool_calls)) {
      throw new DeepSeekApiError('DeepSeek trả về danh sách công cụ không hợp lệ.');
    }
    toolCalls = message.tool_calls.map((toolCall) => {
      if (
        !isRecord(toolCall) ||
        typeof toolCall.id !== 'string' ||
        toolCall.type !== 'function' ||
        !isRecord(toolCall.function) ||
        typeof toolCall.function.name !== 'string' ||
        typeof toolCall.function.arguments !== 'string'
      ) {
        throw new DeepSeekApiError('DeepSeek trả về lệnh công cụ không hợp lệ.');
      }
      return {
        id: toolCall.id,
        type: 'function',
        function: {
          name: toolCall.function.name,
          arguments: toolCall.function.arguments,
        },
      };
    });
  }


  const usage = isRecord(value.usage) ? value.usage : undefined;
  return {
    choices: [
      {
        message: {
          role: 'assistant',
          content,
          ...(toolCalls ? { tool_calls: toolCalls } : {}),
          ...(typeof message.reasoning_content === 'string'
            ? { reasoning_content: message.reasoning_content }
            : {}),
        },
      },
    ],
    ...(usage
      ? {
          usage: {
            ...(typeof usage.prompt_tokens === 'number'
              ? { prompt_tokens: usage.prompt_tokens }
              : {}),
            ...(typeof usage.completion_tokens === 'number'
              ? { completion_tokens: usage.completion_tokens }
              : {}),
          },
        }
      : {}),
  };
}


function getProviderErrorMessage(value: unknown, responseText: string): string {
  if (isRecord(value) && isRecord(value.error) && typeof value.error.message === 'string') {
    return value.error.message.slice(0, 500);
  }
  return responseText.slice(0, 500) || 'DeepSeek API từ chối yêu cầu.';
}


function getNetworkErrorCode(error: TypeError): string {
  if (!('cause' in error) || !isRecord(error.cause)) return 'unknown network error';
  if ('code' in error.cause && typeof error.cause.code === 'string') return error.cause.code;
  if ('name' in error.cause && typeof error.cause.name === 'string') return error.cause.name;
  return 'unknown network error';
}


function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}


function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
