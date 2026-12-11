import type { AIConfig, AIProviderPreset } from '@/types/models';

export interface ProviderPresetMeta {
  id: AIProviderPreset;
  label: string;
  defaultBaseUrl: string;
  defaultVisionModel: string;
  defaultTextModel: string;
  hint: string;
}

export const AI_PROVIDER_PRESETS: ProviderPresetMeta[] = [
  {
    id: 'openai',
    label: 'OpenAI / 兼容接口',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultVisionModel: 'gpt-4o-mini',
    defaultTextModel: 'gpt-4o-mini',
    hint: '兼容 OpenAI 格式的中转站、OneAPI、SiliconFlow 或本地 Ollama 均可选择此项',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultVisionModel: 'gemini-2.5-flash',
    defaultTextModel: 'gemini-2.5-flash',
    hint: '使用 Gemini 官方 OpenAI 兼容端点，直接填写 AI Studio API Key',
  },
  {
    id: 'qwen',
    label: '阿里百炼 (通义千问)',
    defaultBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultVisionModel: 'qwen-vl-plus',
    defaultTextModel: 'qwen-plus',
    hint: '国内网络直连稳定，视觉识别中文家庭日用品准确率高',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek (纯文本搜物)',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    defaultVisionModel: 'deepseek-chat',
    defaultTextModel: 'deepseek-chat',
    hint: '擅长自然语言搜物意图解析；如需拍照识物请搭配支持视觉的模型',
  },
  {
    id: 'custom',
    label: '自定义兼容端点',
    defaultBaseUrl: 'http://192.168.1.100:11434/v1',
    defaultVisionModel: 'qwen2.5vl:7b',
    defaultTextModel: 'qwen2.5:7b',
    hint: '适合家庭局域网自建 Ollama / vLLM / LM Studio 隐私部署',
  },
];

export const DEFAULT_AI_CONFIG: AIConfig = {
  enabled: false,
  preset: 'qwen',
  baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  apiKey: '',
  visionModel: 'qwen-vl-plus',
  textModel: 'qwen-plus',
};
