import { parseNLQueryIntentResponse, parseRecognizedItemsResponse } from '@/ai/parser';
import { NL_QUERY_SYSTEM_PROMPT, VISION_INVENTORY_SYSTEM_PROMPT } from '@/ai/prompts';
import type { AIConfig, NLQueryIntent, RecognizedItemDraft } from '@/types/models';

export type FetchLike = typeof fetch;

function buildChatCompletionsUrl(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');
  if (clean.endsWith('/chat/completions')) {
    return clean;
  }
  return `${clean}/chat/completions`;
}

function validateAIConfig(config: AIConfig, mode: 'vision' | 'text'): void {
  if (!config.enabled) {
    throw new Error('尚未启用 AI 功能');
  }
  if (!config.baseUrl.trim()) {
    throw new Error('请先填写大模型 API Base URL');
  }
  const model = mode === 'vision' ? config.visionModel : config.textModel;
  if (!model.trim()) {
    throw new Error(`请先填写${mode === 'vision' ? '视觉识别' : '自然语言'}模型名称`);
  }
}

async function callChatCompletion(
  config: AIConfig,
  model: string,
  messages: Array<{ role: 'system' | 'user'; content: unknown }>,
  fetchFn: FetchLike
): Promise<string> {
  const url = buildChatCompletionsUrl(config.baseUrl);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }

  const res = await fetchFn(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: model.trim(),
      temperature: 0.1,
      messages,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`大模型请求失败（HTTP ${res.status}）：${errText.slice(0, 180) || '请检查地址、Key 与模型名'}`);
  }

  const payload = (await res.json()) as {
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content.map((part) => part.text ?? '').join('\n');
  }
  throw new Error('大模型返回格式异常：未找到文本输出');
}

/**
 * Sends a downscaled base64 JPEG photo + container path to the user's configured VLM
 * and parses detected household items into editable drafts.
 */
export async function recognizeItemsFromImage(
  config: AIConfig,
  imageBase64: string,
  locationContextPath: string,
  fetchFn: FetchLike = fetch
): Promise<RecognizedItemDraft[]> {
  validateAIConfig(config, 'vision');

  const dataUri = imageBase64.startsWith('data:')
    ? imageBase64
    : `data:image/jpeg;base64,${imageBase64}`;

  const rawText = await callChatCompletion(
    config,
    config.visionModel,
    [
      { role: 'system', content: VISION_INVENTORY_SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: `当前收纳位置：${locationContextPath || '未指定容器'}。请识别图中所有可见物品并按规定 JSON 数组格式返回。`,
          },
          {
            type: 'image_url',
            image_url: { url: dataUri },
          },
        ],
      },
    ],
    fetchFn
  );

  return parseRecognizedItemsResponse(rawText);
}

/**
 * Privacy-preserving NL2Query: sends ONLY the user's search question (never local inventory)
 * to expand keywords and filters for local SQLite retrieval.
 */
export async function parseNaturalLanguageSearch(
  config: AIConfig,
  query: string,
  fetchFn: FetchLike = fetch
): Promise<NLQueryIntent> {
  validateAIConfig(config, 'text');
  const rawText = await callChatCompletion(
    config,
    config.textModel,
    [
      { role: 'system', content: NL_QUERY_SYSTEM_PROMPT },
      { role: 'user', content: query.trim() },
    ],
    fetchFn
  );

  return parseNLQueryIntentResponse(rawText, query);
}

export async function testAIConnection(
  config: AIConfig,
  fetchFn: FetchLike = fetch
): Promise<string> {
  const tempConfig: AIConfig = { ...config, enabled: true };
  validateAIConfig(tempConfig, 'text');
  const reply = await callChatCompletion(
    tempConfig,
    tempConfig.textModel,
    [
      { role: 'system', content: '你是一个连接测试助手，只需简短回复“连接成功”。' },
      { role: 'user', content: 'ping' },
    ],
    fetchFn
  );
  return reply.trim().slice(0, 60) || '连接成功';
}
