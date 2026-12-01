import {
  CheckCircle2,
  Download,
  FileArchive,
  FileUp,
  Lock,
  Smartphone,
  Watch,
} from 'lucide-react';
import { useState } from 'react';
import {
  BUILTIN_WEARABLE_PROFILES,
  generateSampleAppleHealthXml,
  generateSampleAppleHealthZip,
  parseHealthFileStream,
} from '../core/healthParser';
import type { WearableNightRecord } from '../core/types';

interface WearableImportPanelProps {
  importedRecords: WearableNightRecord[];
  onApplyWearableRecords: (records: WearableNightRecord[], label: string) => void;
}

export function WearableImportPanel({
  importedRecords,
  onApplyWearableRecords,
}: WearableImportPanelProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [parseReport, setParseReport] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setErrorMsg(null);
    setProgress(5);
    try {
      const res = await parseHealthFileStream(file, (pct) => setProgress(pct));
      if (res.records.length === 0) {
        setErrorMsg('未识别到有效睡眠记录，请确认包含 SleepAnalysis ZIP / XML / CSV / JSON 字段。');
        setProgress(null);
        return;
      }
      setParseReport(
        `端侧流式解析完成 (${res.format} · ${(res.bytesRead / 1024).toFixed(1)} KB · 耗时 ${res.elapsedMs}ms · 提取 ${res.records.length} 晚睡眠结构)`
      );
      onApplyWearableRecords(res.records, res.format);
      setTimeout(() => setProgress(null), 800);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '文件解析失败');
      setProgress(null);
    }
  };

  const downloadSampleXml = () => {
    const xml = generateSampleAppleHealthXml();
    const blob = new Blob([xml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'apple_health_sleep_sample.xml';
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadSampleZip = () => {
    const zipBytes = generateSampleAppleHealthZip();
    const copy = new Uint8Array(zipBytes.length);
    copy.set(zipBytes);
    const blob = new Blob([copy.buffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'apple_health_export_sample.zip';
    a.click();
    URL.revokeObjectURL(url);
  };

  const avgDeep =
    importedRecords.length > 0
      ? (importedRecords.reduce((s, r) => s + r.deepRatio, 0) / importedRecords.length) * 100
      : 0;
  const avgRem =
    importedRecords.length > 0
      ? (importedRecords.reduce((s, r) => s + r.remRatio, 0) / importedRecords.length) * 100
      : 0;
  const avgDur =
    importedRecords.length > 0
      ? importedRecords.reduce((s, r) => s + r.durationHours, 0) / importedRecords.length
      : 0;

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-indigo-500/30 bg-indigo-950/25 px-3 py-2 text-[10.5px] text-indigo-100">
        没有智能手表完全不影响使用——NeuroPace 已内置<strong>零手表纯体感 + 晨起自报 + 屏幕 15 秒 Mini-PVT</strong>全闭环；如有手表/手环导出可在此叠加加速收敛。
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-500/25 bg-cyan-950/20 px-3 py-2 text-[10.5px]">
        <span className="inline-flex items-center gap-1.5 font-medium text-cyan-200">
          <Lock className="h-3.5 w-3.5 text-emerald-400" />
          流式解压 + 4MB 分块解析 · 数据不出本地
        </span>
        <span className="inline-flex items-center gap-1 text-slate-400">
          <Smartphone className="h-3 w-3" />
          预留 HealthKit / Health Connect
        </span>
      </div>

      {/* Dropzone */}
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void handleFile(f);
        }}
        className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-4 text-center transition cursor-pointer ${
          isDragging
            ? 'border-cyan-400 bg-cyan-500/10'
            : 'border-slate-700 bg-slate-950/60 hover:border-cyan-500/50'
        }`}
      >
        <FileUp className="mb-1.5 h-6 w-6 text-cyan-400" />
        <div className="text-xs font-semibold text-slate-200">
          直接拖入 Apple <code className="text-cyan-300">export.zip</code> / <code className="text-cyan-300">export.xml</code> / 小米 CSV / 华为 JSON
        </div>
        <div className="mt-0.5 text-[10.5px] text-slate-400">
          支持 iPhone 原始压缩包零解压直读，动态修正恢复常数 τ_d
        </div>
        <input
          type="file"
          accept=".zip,.xml,.csv,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
          }}
        />
      </label>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-slate-300">
          或一键加载脱敏样本：
        </span>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={downloadSampleZip}
            className="inline-flex items-center gap-1 text-[10.5px] text-emerald-300 hover:text-emerald-200 cursor-pointer"
          >
            <FileArchive className="h-3 w-3" />
            下载测试 export.zip
          </button>
          <button
            type="button"
            onClick={downloadSampleXml}
            className="inline-flex items-center gap-1 text-[10.5px] text-cyan-300 hover:text-cyan-200 cursor-pointer"
          >
            <Download className="h-3 w-3" />
            下载 XML
          </button>
        </div>
      </div>

      <div className="grid gap-2">
        {(Object.keys(BUILTIN_WEARABLE_PROFILES) as Array<keyof typeof BUILTIN_WEARABLE_PROFILES>).map(
          (key) => {
            const prof = BUILTIN_WEARABLE_PROFILES[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setParseReport(`已加载「${prof.name}」${prof.records.length} 晚睡眠结构并动态校准 τ_d`);
                  onApplyWearableRecords(prof.records, prof.name);
                }}
                className="flex items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/75 p-2.5 text-left transition hover:border-cyan-500/45 hover:bg-slate-900 cursor-pointer"
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                    <Watch className="h-3.5 w-3.5 text-indigo-400" />
                    {prof.name}
                  </div>
                  <div className="mt-0.5 text-[10.5px] text-slate-400">{prof.description}</div>
                </div>
                <span className="shrink-0 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
                  {prof.badge}
                </span>
              </button>
            );
          }
        )}
      </div>

      {progress !== null && (
        <div className="space-y-1">
          <div className="flex justify-between text-[10.5px] text-cyan-300 tabular-nums">
            <span>端侧流式解析中...</span>
            <span>{progress}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-cyan-400 transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-[11px] text-rose-200">
          {errorMsg}
        </div>
      )}

      {parseReport && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/30 px-3 py-2 text-[11px] text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{parseReport}</span>
        </div>
      )}

      {importedRecords.length > 0 && (
        <div className="rounded-xl border border-indigo-500/25 bg-slate-950/75 p-3">
          <div className="mb-2 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-indigo-200">
              已解析睡眠结构均值 ({importedRecords.length} 晚 · {importedRecords[0].source})
            </span>
            <span className="text-cyan-300 tabular-nums">日均 {avgDur.toFixed(1)}h</span>
          </div>
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-800">
            <div style={{ width: `${avgDeep}%` }} className="bg-indigo-500" />
            <div style={{ width: `${avgRem}%` }} className="bg-cyan-400" />
            <div style={{ width: `${Math.max(0, 100 - avgDeep - avgRem)}%` }} className="bg-slate-600" />
          </div>
          <div className="mt-1.5 flex justify-between text-[10px] text-slate-400 tabular-nums">
            <span className="text-indigo-300">● 深睡 N3: {avgDeep.toFixed(1)}%</span>
            <span className="text-cyan-300">● REM: {avgRem.toFixed(1)}%</span>
            <span>● 浅睡 Core: {(100 - avgDeep - avgRem).toFixed(1)}%</span>
          </div>
        </div>
      )}
    </div>
  );
}
