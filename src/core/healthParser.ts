import { strToU8, Unzip, UnzipInflate, zipSync } from 'fflate';
import { clamp } from './physiology';
import type { WearableNightRecord } from './types';

function extractAttr(tag: string, attr: string): string | null {
  const regex = new RegExp(`${attr}="([^"]*?)"`, 'i');
  const m = tag.match(regex);
  return m ? m[1] : null;
}

function parseAppleDateToMs(dateStr: string): number {
  const normalized = dateStr.trim().replace(' ', 'T').replace(/\s+([+-]\d{2})(\d{2})$/, '$1:$2');
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? Date.parse(dateStr) : ms;
}

interface RawSleepSegment {
  startMs: number;
  endMs: number;
  stage: 'deep' | 'rem' | 'core' | 'awake';
  source: WearableNightRecord['source'];
}

interface RawHrSample {
  dateKey: string;
  hour: number;
  bpm: number;
}

interface RawHrvSample {
  dateKey: string;
  sdnnMs: number;
}

function aggregateSegmentsToNights(
  segments: RawSleepSegment[],
  hrSamples: RawHrSample[],
  hrvSamples: RawHrvSample[]
): WearableNightRecord[] {
  if (segments.length === 0) return [];
  const sorted = [...segments]
    .filter((s) => s.stage !== 'awake' && s.endMs > s.startMs)
    .sort((a, b) => a.startMs - b.startMs);
  if (sorted.length === 0) return [];

  const clusters: RawSleepSegment[][] = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const prevCluster = clusters[clusters.length - 1];
    const prevEnd = Math.max(...prevCluster.map((x) => x.endMs));
    if (sorted[i].startMs - prevEnd < 3.5 * 3600 * 1000) {
      prevCluster.push(sorted[i]);
    } else {
      clusters.push([sorted[i]]);
    }
  }

  return clusters
    .map((cluster) => {
      const minStart = Math.min(...cluster.map((c) => c.startMs));
      const maxEnd = Math.max(...cluster.map((c) => c.endMs));
      const totalHrs = (maxEnd - minStart) / 3600000;
      let asleepHrs = 0;
      let deepHrs = 0;
      let remHrs = 0;

      for (const seg of cluster) {
        const hrs = (seg.endMs - seg.startMs) / 3600000;
        asleepHrs += hrs;
        if (seg.stage === 'deep') deepHrs += hrs;
        else if (seg.stage === 'rem') remHrs += hrs;
      }

      const denom = Math.max(0.5, asleepHrs);
      const startDt = new Date(minStart);
      const bedHour = startDt.getHours() + startDt.getMinutes() / 60;
      const wakeDt = new Date(maxEnd);
      const wakeHour = wakeDt.getHours() + wakeDt.getMinutes() / 60;
      const dateKey = wakeDt.toISOString().slice(0, 10);

      const hasStageDetail = deepHrs > 0 || remHrs > 0;
      const deepRatio = hasStageDetail ? clamp(deepHrs / denom, 0.05, 0.45) : 0.19;
      const remRatio = hasStageDetail ? clamp(remHrs / denom, 0.05, 0.4) : 0.21;

      // 匹配同一日期夜间 (00:00-07:30) 心率最低谷时刻
      const nightHrs = hrSamples.filter(
        (h) => h.dateKey === dateKey && h.hour >= 0 && h.hour <= 7.5
      );
      let hrNadirHour: number | undefined;
      if (nightHrs.length > 0) {
        let minBpm = Infinity;
        for (const h of nightHrs) {
          if (h.bpm < minBpm) {
            minBpm = h.bpm;
            hrNadirHour = Number(h.hour.toFixed(2));
          }
        }
      }

      const nightHrvs = hrvSamples.filter((v) => v.dateKey === dateKey);
      const hrvSdnnMs =
        nightHrvs.length > 0
          ? Math.round(nightHrvs.reduce((s, v) => s + v.sdnnMs, 0) / nightHrvs.length)
          : undefined;

      return {
        date: dateKey,
        bedHour: Number(bedHour.toFixed(2)),
        wakeHour: Number(wakeHour.toFixed(2)),
        durationHours: Number(clamp(totalHrs, 1.5, 14).toFixed(2)),
        deepRatio: Number(deepRatio.toFixed(3)),
        remRatio: Number(remRatio.toFixed(3)),
        hrNadirHour,
        hrvSdnnMs,
        source: cluster[0].source,
      };
    })
    .filter((n) => n.durationHours >= 2.0)
    .slice(-14);
}

/**
 * 单遍流式扫描 State Machine：同步抽取 SleepAnalysis、HeartRate（夜间最低谷）与 HRV SDNN
 */
export function createAppleHealthXmlStreamScanner() {
  const segments: RawSleepSegment[] = [];
  const hrSamples: RawHrSample[] = [];
  const hrvSamples: RawHrvSample[] = [];
  const recordRegex =
    /<Record\s+([^>]*?)type="(HKCategoryTypeIdentifierSleepAnalysis|HKQuantityTypeIdentifierHeartRate|HKQuantityTypeIdentifierHeartRateVariabilitySDNN)"([^>]*?)\/?>/g;
  let tail = '';

  return {
    pushChunk(chunk: string) {
      const combined = tail + chunk;
      const lastOpen = combined.lastIndexOf('<Record');
      let processable = combined;

      if (lastOpen !== -1) {
        const closingAfterLast = combined.indexOf('>', lastOpen);
        if (closingAfterLast === -1) {
          processable = combined.slice(0, lastOpen);
          tail = combined.slice(lastOpen);
        } else {
          tail = '';
        }
      } else {
        tail = '';
      }

      recordRegex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = recordRegex.exec(processable)) !== null) {
        const tag = match[0];
        const type = match[2];
        const val = extractAttr(tag, 'value') ?? '';
        const startStr = extractAttr(tag, 'startDate');
        const endStr = extractAttr(tag, 'endDate');
        if (!startStr) continue;

        const startMs = parseAppleDateToMs(startStr);
        if (Number.isNaN(startMs)) continue;

        if (type === 'HKCategoryTypeIdentifierSleepAnalysis') {
          if (!endStr) continue;
          const endMs = parseAppleDateToMs(endStr);
          if (Number.isNaN(endMs) || endMs <= startMs) continue;

          let stage: RawSleepSegment['stage'] = 'core';
          if (val.includes('Deep')) stage = 'deep';
          else if (val.includes('REM')) stage = 'rem';
          else if (val.includes('Awake')) stage = 'awake';
          else if (val.includes('InBed')) continue;

          segments.push({
            startMs,
            endMs,
            stage,
            source: 'Apple Health',
          });
        } else if (type === 'HKQuantityTypeIdentifierHeartRate') {
          const bpm = Number(val);
          if (!Number.isFinite(bpm) || bpm < 30 || bpm > 210) continue;
          const dt = new Date(startMs);
          hrSamples.push({
            dateKey: dt.toISOString().slice(0, 10),
            hour: dt.getHours() + dt.getMinutes() / 60,
            bpm,
          });
        } else if (type === 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN') {
          const sdnnMs = Number(val);
          if (!Number.isFinite(sdnnMs) || sdnnMs < 5 || sdnnMs > 250) continue;
          const dt = new Date(startMs);
          hrvSamples.push({
            dateKey: dt.toISOString().slice(0, 10),
            sdnnMs,
          });
        }
      }
    },
    finish(): WearableNightRecord[] {
      return aggregateSegmentsToNights(segments, hrSamples, hrvSamples);
    },
  };
}

export function parseAppleHealthXmlChunks(chunks: string[]): WearableNightRecord[] {
  const scanner = createAppleHealthXmlStreamScanner();
  for (const c of chunks) scanner.pushChunk(c);
  return scanner.finish();
}

export async function parseAppleHealthZipBytes(
  bytes: Uint8Array,
  onProgress?: (pct: number) => void
): Promise<WearableNightRecord[]> {
  const scanner = createAppleHealthXmlStreamScanner();
  const decoder = new TextDecoder('utf-8');

  const unzip = new Unzip((file) => {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('export.xml') && !lower.endsWith('.xml')) return;
    file.ondata = (err, data, final) => {
      if (err) throw err;
      if (data && data.length > 0) {
        scanner.pushChunk(decoder.decode(data, { stream: !final }));
      } else if (final) {
        scanner.pushChunk(decoder.decode(new Uint8Array(0), { stream: false }));
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);

  const CHUNK_SIZE = 2 * 1024 * 1024;
  for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
    const end = Math.min(bytes.length, offset + CHUNK_SIZE);
    const slice = bytes.subarray(offset, end);
    const isFinal = end >= bytes.length;
    unzip.push(slice, isFinal);
    onProgress?.(Math.min(100, Math.round((end / Math.max(1, bytes.length)) * 100)));
  }

  return scanner.finish();
}

export function parseSleepCsvText(csvText: string): WearableNightRecord[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = lines[0].toLowerCase().split(',').map((h) => h.trim());
  const idxDate = headers.findIndex((h) => h.includes('date') || h.includes('day'));
  const idxBed = headers.findIndex((h) => h.includes('bed') || h.includes('start'));
  const idxWake = headers.findIndex((h) => h.includes('wake') || h.includes('end'));
  const idxDur = headers.findIndex((h) => h.includes('duration') || h.includes('total'));
  const idxDeep = headers.findIndex((h) => h.includes('deep'));
  const idxRem = headers.findIndex((h) => h.includes('rem'));

  const records: WearableNightRecord[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim());
    if (cols.length < 3) continue;

    const parseHour = (raw: string | undefined, fallback: number): number => {
      if (!raw) return fallback;
      if (raw.includes(':')) {
        const parts = raw.split(':');
        return Number(parts[0]) + Number(parts[1]) / 60;
      }
      const num = Number(raw);
      return Number.isFinite(num) ? num : fallback;
    };

    const bedHour = parseHour(idxBed >= 0 ? cols[idxBed] : cols[1], 1.0);
    const wakeHour = parseHour(idxWake >= 0 ? cols[idxWake] : cols[2], 7.5);
    let duration = idxDur >= 0 ? Number(cols[idxDur]) : wakeHour - bedHour;
    if (duration <= 0) duration += 24;
    if (duration > 24) duration /= 60;

    let deepRatio = idxDeep >= 0 ? Number(cols[idxDeep]) : 0.18;
    let remRatio = idxRem >= 0 ? Number(cols[idxRem]) : 0.2;
    if (deepRatio > 1 && duration > 0) deepRatio = deepRatio / (duration * 60);
    if (remRatio > 1 && duration > 0) remRatio = remRatio / (duration * 60);

    records.push({
      date: idxDate >= 0 ? cols[idxDate] : `2026-11-${String(20 + i).padStart(2, '0')}`,
      bedHour: Number(bedHour.toFixed(2)),
      wakeHour: Number(wakeHour.toFixed(2)),
      durationHours: Number(clamp(duration, 2, 13).toFixed(2)),
      deepRatio: Number(clamp(deepRatio, 0.05, 0.45).toFixed(3)),
      remRatio: Number(clamp(remRatio, 0.05, 0.4).toFixed(3)),
      source: '小米运动健康',
    });
  }
  return records;
}

export function parseSleepJsonText(jsonText: string): WearableNightRecord[] {
  const parsed = JSON.parse(jsonText) as unknown;
  const list = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { sleepRecords?: unknown[] }).sleepRecords)
      ? (parsed as { sleepRecords: unknown[] }).sleepRecords
      : [];

  return list
    .map((item, idx): WearableNightRecord | null => {
      if (typeof item !== 'object' || item === null) return null;
      const obj = item as Record<string, unknown>;
      const bedHour = Number(obj.bedHour ?? 1.2);
      const wakeHour = Number(obj.wakeHour ?? 7.8);
      const durationHours = Number(
        obj.durationHours ?? (wakeHour > bedHour ? wakeHour - bedHour : wakeHour - bedHour + 24)
      );
      const deepRatio = Number(obj.deepRatio ?? 0.18);
      const remRatio = Number(obj.remRatio ?? 0.2);

      return {
        date: String(obj.date ?? `2026-11-${String(21 + idx).padStart(2, '0')}`),
        bedHour: Number(clamp(bedHour, 0, 23.99).toFixed(2)),
        wakeHour: Number(clamp(wakeHour, 0, 23.99).toFixed(2)),
        durationHours: Number(clamp(durationHours, 2, 13).toFixed(2)),
        deepRatio: Number(clamp(deepRatio, 0.05, 0.45).toFixed(3)),
        remRatio: Number(clamp(remRatio, 0.05, 0.4).toFixed(3)),
        hrNadirHour: obj.hrNadirHour !== undefined ? Number(obj.hrNadirHour) : undefined,
        hrvSdnnMs: obj.hrvSdnnMs !== undefined ? Number(obj.hrvSdnnMs) : undefined,
        source: (obj.source as WearableNightRecord['source']) ?? '华为运动健康',
      };
    })
    .filter((r): r is WearableNightRecord => r !== null);
}

export async function parseHealthFileStream(
  file: File,
  onProgress?: (pct: number) => void
): Promise<{
  records: WearableNightRecord[];
  bytesRead: number;
  elapsedMs: number;
  format: 'Apple ZIP' | 'Apple XML' | '小米 CSV' | '华为/标准 JSON';
}> {
  const startedAt = performance.now();
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.zip')) {
    const scanner = createAppleHealthXmlStreamScanner();
    const decoder = new TextDecoder('utf-8');
    const unzip = new Unzip((entry) => {
      const entryLower = entry.name.toLowerCase();
      if (!entryLower.endsWith('export.xml') && !entryLower.endsWith('.xml')) return;
      entry.ondata = (err, data, final) => {
        if (err) throw err;
        if (data && data.length > 0) {
          scanner.pushChunk(decoder.decode(data, { stream: !final }));
        } else if (final) {
          scanner.pushChunk(decoder.decode(new Uint8Array(0), { stream: false }));
        }
      };
      entry.start();
    });
    unzip.register(UnzipInflate);

    const CHUNK_SIZE = 4 * 1024 * 1024;
    let offset = 0;
    while (offset < file.size) {
      const slice = file.slice(offset, offset + CHUNK_SIZE);
      const buf = new Uint8Array(await slice.arrayBuffer());
      const isLast = offset + CHUNK_SIZE >= file.size;
      unzip.push(buf, isLast);
      offset += CHUNK_SIZE;
      onProgress?.(Math.min(100, Math.round((offset / Math.max(1, file.size)) * 100)));
    }
    return {
      records: scanner.finish(),
      bytesRead: file.size,
      elapsedMs: Math.round(performance.now() - startedAt),
      format: 'Apple ZIP',
    };
  }

  if (lower.endsWith('.json')) {
    const text = await file.text();
    onProgress?.(100);
    return {
      records: parseSleepJsonText(text),
      bytesRead: file.size,
      elapsedMs: Math.round(performance.now() - startedAt),
      format: '华为/标准 JSON',
    };
  }

  if (lower.endsWith('.csv')) {
    const text = await file.text();
    onProgress?.(100);
    return {
      records: parseSleepCsvText(text),
      bytesRead: file.size,
      elapsedMs: Math.round(performance.now() - startedAt),
      format: '小米 CSV',
    };
  }

  const CHUNK_SIZE = 4 * 1024 * 1024;
  const decoder = new TextDecoder('utf-8');
  let offset = 0;
  const scanner = createAppleHealthXmlStreamScanner();

  while (offset < file.size) {
    const slice = file.slice(offset, offset + CHUNK_SIZE);
    const buffer = await slice.arrayBuffer();
    const isLast = offset + CHUNK_SIZE >= file.size;
    scanner.pushChunk(decoder.decode(buffer, { stream: !isLast }));
    offset += CHUNK_SIZE;
    onProgress?.(Math.min(100, Math.round((offset / Math.max(1, file.size)) * 100)));
  }

  onProgress?.(100);
  return {
    records: scanner.finish(),
    bytesRead: file.size,
    elapsedMs: Math.round(performance.now() - startedAt),
    format: 'Apple XML',
  };
}

export const BUILTIN_WEARABLE_PROFILES: Record<
  'cramming' | 'commuter' | 'lark',
  {
    name: string;
    badge: string;
    description: string;
    records: WearableNightRecord[];
  }
> = {
  cramming: {
    name: 'DDL 熬夜重度咖啡型',
    badge: '深睡 13% · HRV 34ms',
    description: '近5晚凌晨2点后入睡、深睡偏低且 HRV 偏低 (τ_d 偏长)，高度易受夜间反噬',
    records: [
      { date: '2026-11-25', bedHour: 2.1, wakeHour: 7.5, durationHours: 5.4, deepRatio: 0.13, remRatio: 0.18, hrNadirHour: 4.9, hrvSdnnMs: 35, source: 'Apple Health' },
      { date: '2026-11-26', bedHour: 2.6, wakeHour: 7.4, durationHours: 4.8, deepRatio: 0.11, remRatio: 0.17, hrNadirHour: 5.1, hrvSdnnMs: 32, source: 'Apple Health' },
      { date: '2026-11-27', bedHour: 1.9, wakeHour: 7.8, durationHours: 5.9, deepRatio: 0.14, remRatio: 0.19, hrNadirHour: 4.7, hrvSdnnMs: 36, source: 'Apple Health' },
      { date: '2026-11-28', bedHour: 2.8, wakeHour: 8.1, durationHours: 5.3, deepRatio: 0.12, remRatio: 0.16, hrNadirHour: 5.0, hrvSdnnMs: 33, source: 'Apple Health' },
      { date: '2026-11-29', bedHour: 2.4, wakeHour: 7.6, durationHours: 5.2, deepRatio: 0.13, remRatio: 0.18, hrNadirHour: 4.8, hrvSdnnMs: 34, source: 'Apple Health' },
    ],
  },
  commuter: {
    name: '晚睡早起睡眠债型',
    badge: '早八遮蔽 · 缺觉债',
    description: '内源性夜猫节律被迫早八打卡，HR 最低谷仍停留在凌晨 04:40 左右',
    records: [
      { date: '2026-11-25', bedHour: 1.4, wakeHour: 7.1, durationHours: 5.7, deepRatio: 0.19, remRatio: 0.21, hrNadirHour: 4.6, hrvSdnnMs: 46, source: '小米运动健康' },
      { date: '2026-11-26', bedHour: 1.5, wakeHour: 7.0, durationHours: 5.5, deepRatio: 0.18, remRatio: 0.2, hrNadirHour: 4.7, hrvSdnnMs: 44, source: '小米运动健康' },
      { date: '2026-11-27', bedHour: 1.3, wakeHour: 7.2, durationHours: 5.9, deepRatio: 0.2, remRatio: 0.22, hrNadirHour: 4.5, hrvSdnnMs: 47, source: '小米运动健康' },
      { date: '2026-11-28', bedHour: 1.8, wakeHour: 10.2, durationHours: 8.4, deepRatio: 0.21, remRatio: 0.23, hrNadirHour: 4.8, hrvSdnnMs: 53, source: '小米运动健康' },
      { date: '2026-11-29', bedHour: 1.6, wakeHour: 9.8, durationHours: 8.2, deepRatio: 0.2, remRatio: 0.22, hrNadirHour: 4.7, hrvSdnnMs: 52, source: '小米运动健康' },
    ],
  },
  lark: {
    name: '规律早鸟高效型',
    badge: '深睡 46% · HRV 64ms',
    description: '23:15前入睡、深睡与REM结构饱满且 HRV 充沛，昼夜相位超前',
    records: [
      { date: '2026-11-25', bedHour: 23.2, wakeHour: 6.8, durationHours: 7.6, deepRatio: 0.24, remRatio: 0.23, hrNadirHour: 3.1, hrvSdnnMs: 65, source: '华为运动健康' },
      { date: '2026-11-26', bedHour: 23.0, wakeHour: 6.7, durationHours: 7.7, deepRatio: 0.25, remRatio: 0.22, hrNadirHour: 3.0, hrvSdnnMs: 66, source: '华为运动健康' },
      { date: '2026-11-27', bedHour: 23.4, wakeHour: 6.9, durationHours: 7.5, deepRatio: 0.23, remRatio: 0.24, hrNadirHour: 3.2, hrvSdnnMs: 62, source: '华为运动健康' },
      { date: '2026-11-28', bedHour: 23.1, wakeHour: 7.0, durationHours: 7.9, deepRatio: 0.24, remRatio: 0.23, hrNadirHour: 3.1, hrvSdnnMs: 64, source: '华为运动健康' },
      { date: '2026-11-29', bedHour: 23.3, wakeHour: 6.8, durationHours: 7.5, deepRatio: 0.24, remRatio: 0.22, hrNadirHour: 3.2, hrvSdnnMs: 63, source: '华为运动健康' },
    ],
  },
};

export function generateSampleAppleHealthXml(): string {
  const nights = [
    { d2: '2026-11-27', b: '01:40:00', c1: '02:55:00', d: '04:05:00', r: '05:35:00', e: '07:20:00', nadir: '04:30:00', bpm: 51, hrv: 42 },
    { d2: '2026-11-28', b: '02:10:00', c1: '03:20:00', d: '04:15:00', r: '05:40:00', e: '07:35:00', nadir: '04:45:00', bpm: 49, hrv: 39 },
    { d2: '2026-11-29', b: '01:50:00', c1: '03:10:00', d: '04:20:00', r: '05:55:00', e: '07:45:00', nadir: '04:35:00', bpm: 50, hrv: 41 },
  ];

  const rows = nights
    .map(
      (n) => `  <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Apple Watch" value="HKCategoryValueSleepAnalysisAsleepCore" startDate="${n.d2} ${n.b} +0800" endDate="${n.d2} ${n.c1} +0800"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Apple Watch" value="HKCategoryValueSleepAnalysisAsleepDeep" startDate="${n.d2} ${n.c1} +0800" endDate="${n.d2} ${n.d} +0800"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Apple Watch" value="HKCategoryValueSleepAnalysisAsleepREM" startDate="${n.d2} ${n.d} +0800" endDate="${n.d2} ${n.r} +0800"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Apple Watch" value="HKCategoryValueSleepAnalysisAsleepCore" startDate="${n.d2} ${n.r} +0800" endDate="${n.d2} ${n.e} +0800"/>
  <Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Apple Watch" unit="count/min" value="62" startDate="${n.d2} ${n.b} +0800" endDate="${n.d2} ${n.b} +0800"/>
  <Record type="HKQuantityTypeIdentifierHeartRate" sourceName="Apple Watch" unit="count/min" value="${n.bpm}" startDate="${n.d2} ${n.nadir} +0800" endDate="${n.d2} ${n.nadir} +0800"/>
  <Record type="HKQuantityTypeIdentifierHeartRateVariabilitySDNN" sourceName="Apple Watch" unit="ms" value="${n.hrv}" startDate="${n.d2} ${n.nadir} +0800" endDate="${n.d2} ${n.nadir} +0800"/>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<HealthData locale="zh_CN">
  <ExportDate value="2026-11-30 14:00:00 +0800"/>
  <Me HKCharacteristicTypeIdentifierDateOfBirth="2004-05-12"/>
${rows}
</HealthData>
`;
}

export function generateSampleAppleHealthZip(): Uint8Array {
  const xml = generateSampleAppleHealthXml();
  return zipSync({
    'apple_health_export/export.xml': strToU8(xml),
  });
}
