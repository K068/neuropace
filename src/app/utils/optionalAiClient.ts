import type { LlmTextCaller, PromptPayload } from '../../core/aiSandwich';

export type OptionalAiProvider = 'openai_compat' | 'gemini';

export interface OptionalAiConfig {
  enabled: boolean;
  provider: OptionalAiProvider;
  baseUrl: string;
  apiKey: string;
  model: string;
}

const STORAGE_KEY = 'neuropace_optional_ai_cfg_v1';

export function loadOptionalAiConfig(): OptionalAiConfig {
  try {
    const raw = globalThis.sessionStorage?.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<OptionalAiConfig>;
      return {
        enabled: Boolean(parsed.enabled && parsed.apiKey),
        provider: parsed.provider === 'gemini' ? 'gemini' : 'openai_compat',
        baseUrl:
          typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
            ? parsed.baseUrl.trim()
            : 'https://api.deepseek.com/v1',
        apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
        model:
          typeof parsed.model === 'string' && parsed.model.trim()
            ? parsed.model.trim()
            : 'deepseek-chat',
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    enabled: false,
    provider: 'openai_compat',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat',
  };
}

export function saveOptionalAiConfig(cfg: OptionalAiConfig): void {
  try {
    globalThis.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

/**
 * 零 Key 免翻车开关：未配置有效 Key 时返回 undefined，直接由本地确定性三明治引擎接管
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
        if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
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
          model: cfg.model.trim() || 'deepseek-chat',
          temperature: 0.2,
          messages: [
            { role: 'system', content: prompt.system },
            { role: 'user', content: prompt.user },
          ],
        }),
      });
      if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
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

/**
 * 可选端云 VLM 图片结构化提取：无 Key 或超时时安静返回 null，由本地预设/启发式无缝兜底
 */
export async function callOptionalVisionExtractor(
  cfg: OptionalAiConfig,
  imageDataUrl: string,
  mode: 'drink' | 'timetable'
): Promise<VisionExtractedDrink | VisionExtractedTimetable | null> {
  if (!cfg.enabled || !cfg.apiKey.trim() || !imageDataUrl.startsWith('data:image/')) {
    return null;
  }

  const promptText =
    mode === 'drink'
      ? '识别饮品杯贴图片中的品牌、饮品名、杯型与估算咖啡因(mg)，严格输出 JSON：{"kind":"drink","brand":"...","name":"...","sizeLabel":"...","mg":120,"timeHour":15.5,"note":"..."}'
      : '识别高校课表截图中的课程安排，严格输出 JSON：{"kind":"timetable","summary":"...","items":[{"title":"早八高数","dayOffset":1,"startHour":8.0,"durationMin":100,"cognitiveLoad":3}]}';

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 15000);
  try {
    let rawText = '';
    if (cfg.provider === 'gemini') {
      const m = imageDataUrl.match(/^data:(image\/[^;]+);base64,(.+)$/);
      if (!m) return null;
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
      if (!res.ok) return null;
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
          model: cfg.model.trim() || 'gpt-4o-mini',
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
      if (!res.ok) return null;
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
        kind: 'drink',
        brand: typeof parsed.brand === 'string' ? parsed.brand : '识别饮品',
        name: parsed.name,
        sizeLabel: typeof parsed.sizeLabel === 'string' ? parsed.sizeLabel : '标准杯',
        mg: typeof parsed.mg === 'number' ? Math.max(0, Math.min(400, parsed.mg)) : 110,
        timeHour:
          typeof parsed.timeHour === 'number' ? Math.max(6, Math.min(23.5, parsed.timeHour)) : 15.5,
        note: typeof parsed.note === 'string' ? parsed.note : 'VLM 视觉结构化提取',
      };
    }
    if (mode === 'timetable' && Array.isArray(parsed.items)) {
      return {
        kind: 'timetable',
        summary: typeof parsed.summary === 'string' ? parsed.summary : 'VLM 课表提取完成',
        items: parsed.items
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .slice(0, 8)
          .map((it) => ({
            title: typeof it.title === 'string' ? it.title : '锁定课程',
            dayOffset: (it.dayOffset === 0 || it.dayOffset === 1 || it.dayOffset === 2
              ? it.dayOffset
              : 1) as 0 | 1 | 2,
            startHour: typeof it.startHour === 'number' ? it.startHour : 8,
            durationMin: typeof it.durationMin === 'number' ? it.durationMin : 100,
            cognitiveLoad: (it.cognitiveLoad === 1 || it.cognitiveLoad === 3
              ? it.cognitiveLoad
              : 2) as 1 | 2 | 3,
          })),
      };
    }
    return null;
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timer);
  }
}
