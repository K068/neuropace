import type { LlmTextCaller, PromptPayload } from '../../core/aiSandwich';

export type OptionalAiProvider = 'openai_compat' | 'gemini';

export interface OptionalAiConfig {
  enabled: boolean;
  provider: OptionalAiProvider;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface VisionProviderPreset {
  id: 'qwen_vl' | 'glm_4v' | 'openai' | 'gemini';
  label: string;
  provider: OptionalAiProvider;
  baseUrl: string;
  model: string;
}

export const VISION_PROVIDER_PRESETS: VisionProviderPreset[] = [
  {
    id: 'qwen_vl',
    label: '通义千问视觉',
    provider: 'openai_compat',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-vl-plus',
  },
  {
    id: 'glm_4v',
    label: '智谱清言视觉',
    provider: 'openai_compat',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4v-flash',
  },
  {
    id: 'openai',
    label: 'GPT-4o-mini',
    provider: 'openai_compat',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  {
    id: 'gemini',
    label: 'Gemini 2.5',
    provider: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
  },
];

const STORAGE_KEY = 'neuropace_optional_ai_cfg_v1';

export function loadOptionalAiConfig(): OptionalAiConfig {
  try {
    const raw =
      globalThis.localStorage?.getItem(STORAGE_KEY) ??
      globalThis.sessionStorage?.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<OptionalAiConfig>;
      return {
        enabled: Boolean(parsed.enabled && parsed.apiKey),
        provider: parsed.provider === 'gemini' ? 'gemini' : 'openai_compat',
        baseUrl:
          typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
            ? parsed.baseUrl.trim()
            : 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
        model:
          typeof parsed.model === 'string' && parsed.model.trim()
            ? parsed.model.trim()
            : 'qwen-vl-plus',
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    enabled: false,
    provider: 'openai_compat',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKey: '',
    model: 'qwen-vl-plus',
  };
}

export function saveOptionalAiConfig(cfg: OptionalAiConfig): void {
  const serialized = JSON.stringify(cfg);
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, serialized);
  } catch {
    // ignore storage errors
  }
  try {
    globalThis.sessionStorage?.setItem(STORAGE_KEY, serialized);
  } catch {
    // ignore storage errors
  }
}

/**
 * 未配置有效密钥时返回 undefined，直接由本地解析接管
 */
export function createOptionalLlmCaller(cfg: OptionalAiConfig): LlmTextCaller | undefined {
  if (!cfg.enabled || !cfg.apiKey.trim()) return undefined;
  const apiKey = cfg.apiKey.trim();

  return async (prompt: PromptPayload): Promise<string> => {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 12000);
    try {
      if (cfg.provider === 'gemini') {
        const model = cfg.model.trim() || 'gemini-2.5-flash';
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: prompt.system }] },
            contents: [{ role: 'user', parts: [{ text: prompt.user }] }],
            generationConfig: { temperature: 0.2 },
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      }

      const base = cfg.baseUrl.replace(/\/+$/, '');
      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: cfg.model.trim() || 'qwen-vl-plus',
          temperature: 0.2,
          messages: [
            { role: 'system', content: prompt.system },
            { role: 'user', content: prompt.user },
          ],
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return data.choices?.[0]?.message?.content ?? '';
    } finally {
      globalThis.clearTimeout(timer);
    }
  };
}

export interface VisionExtractedDrink {
  kind: 'drink';
  brand: string;
  name: string;
  sizeLabel: string;
  mg: number;
  timeHour: number;
  note: string;
}

export interface VisionExtractedTimetable {
  kind: 'timetable';
  items: Array<{
    title: string;
    dayOffset: 0 | 1 | 2;
    startHour: number;
    durationMin: number;
    cognitiveLoad: 1 | 2 | 3;
  }>;
  summary: string;
}

export type VisionExtractResult =
  | { ok: true; data: VisionExtractedDrink | VisionExtractedTimetable }
  | {
      ok: false;
      reason: 'no_key' | 'unsupported_model' | 'api_error' | 'parse_error';
      message: string;
    };

/**
 * 多模态图片识别：明确区分“未配置”“纯文本模型不支持看图”“接口失败”，避免静默失效
 */
export async function callOptionalVisionExtractor(
  cfg: OptionalAiConfig,
  imageDataUrl: string,
  mode: 'drink' | 'timetable'
): Promise<VisionExtractResult> {
  if (!cfg.enabled || !cfg.apiKey.trim()) {
    return {
      ok: false,
      reason: 'no_key',
      message: '尚未配置云端识图模型，可直接在下方手动选择或搜索记录',
    };
  }
  if (!imageDataUrl.startsWith('data:image/')) {
    return {
      ok: false,
      reason: 'parse_error',
      message: '图片格式无法读取，请重新选择常见照片格式（JPG / PNG）',
    };
  }
  if (
    cfg.provider === 'openai_compat' &&
    /deepseek-chat|deepseek-reasoner/i.test(cfg.model)
  ) {
    return {
      ok: false,
      reason: 'unsupported_model',
      message:
        '当前模型仅支持纯文字，不支持看图；请切换为通义千问视觉、智谱 GLM-4V、GPT-4o-mini 或 Gemini',
    };
  }

  const promptText =
    mode === 'drink'
      ? '识别饮品杯贴或菜单图片中的品牌、饮品名、杯型与估算咖啡因(mg)，只输出严格 JSON：{"kind":"drink","brand":"...","name":"...","sizeLabel":"...","mg":120,"timeHour":15.5,"note":"..."}'
      : '识别高校课表截图中的课程安排，只输出严格 JSON：{"kind":"timetable","summary":"...","items":[{"title":"早八高数","dayOffset":1,"startHour":8.0,"durationMin":100,"cognitiveLoad":3}]}';

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 18000);
  try {
    let rawText = '';
    if (cfg.provider === 'gemini') {
      const m = imageDataUrl.match(/^data:(image\/[^;]+);base64,(.+)$/);
      if (!m) {
        return {
          ok: false,
          reason: 'parse_error',
          message: '图片编码读取失败，请重新拍照或选择图片',
        };
      }
      const model = cfg.model.trim() || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(cfg.apiKey.trim())}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: promptText },
                { inlineData: { mimeType: m[1], data: m[2] } },
              ],
            },
          ],
          generationConfig: { temperature: 0.1 },
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          reason: 'api_error',
          message: `识图接口返回异常（${res.status}），请检查密钥与网络或改用下方手动录入`,
        };
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    } else {
      const base = cfg.baseUrl.replace(/\/+$/, '');
      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey.trim()}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: cfg.model.trim() || 'qwen-vl-plus',
          temperature: 0.1,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: promptText },
                { type: 'image_url', image_url: { url: imageDataUrl } },
              ],
            },
          ],
        }),
      });
      if (!res.ok) {
        return {
          ok: false,
          reason: 'api_error',
          message: `识图接口返回异常（${res.status}），请检查密钥、接口地址或改用下方手动录入`,
        };
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawText = data.choices?.[0]?.message?.content ?? '';
    }

    const fenced = rawText.trim().match(/```(?:json)?\s*([\s\S]*?)```/i);
    const parsed = JSON.parse(fenced ? fenced[1].trim() : rawText.trim()) as Record<
      string,
      unknown
    >;
    if (mode === 'drink' && typeof parsed.name === 'string') {
      return {
        ok: true,
        data: {
          kind: 'drink',
          brand: typeof parsed.brand === 'string' ? parsed.brand : '识别饮品',
          name: parsed.name,
          sizeLabel: typeof parsed.sizeLabel === 'string' ? parsed.sizeLabel : '标准杯',
          mg: typeof parsed.mg === 'number' ? Math.max(0, Math.min(400, parsed.mg)) : 110,
          timeHour:
            typeof parsed.timeHour === 'number'
              ? Math.max(6, Math.min(23.5, parsed.timeHour))
              : 15.5,
          note: typeof parsed.note === 'string' ? parsed.note : '图片识别',
        },
      };
    }
    if (mode === 'timetable' && Array.isArray(parsed.items)) {
      const items = parsed.items
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .slice(0, 8)
        .map((it) => ({
          title: typeof it.title === 'string' ? it.title : '固定课程',
          dayOffset: (it.dayOffset === 0 || it.dayOffset === 1 || it.dayOffset === 2
            ? it.dayOffset
            : 1) as 0 | 1 | 2,
          startHour: typeof it.startHour === 'number' ? it.startHour : 8,
          durationMin: typeof it.durationMin === 'number' ? it.durationMin : 100,
          cognitiveLoad: (it.cognitiveLoad === 1 || it.cognitiveLoad === 3
            ? it.cognitiveLoad
            : 2) as 1 | 2 | 3,
        }));
      if (items.length > 0) {
        return {
          ok: true,
          data: {
            kind: 'timetable',
            summary: typeof parsed.summary === 'string' ? parsed.summary : '课表识别完成',
            items,
          },
        };
      }
    }
    return {
      ok: false,
      reason: 'parse_error',
      message: '识图模型未能解析出有效条目，请对照上方照片在下方手动录入',
    };
  } catch {
    return {
      ok: false,
      reason: 'api_error',
      message: '识图请求超时或网络不可用，请改用下方搜索与手动录入',
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}
