import { Check, Copy, Download, RotateCcw, Upload } from 'lucide-react';
import { useState } from 'react';
import { copyTextToClipboard, downloadTextFile } from '../../bridge/platformBridge';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { getLocalDateIso } from '../../utils/timeFormat';

interface BackupScreenProps {
  store: NeuroPaceStore;
}

export function BackupScreen({ store }: BackupScreenProps) {
  const [importText, setImportText] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleCopyJson = async () => {
    const json = store.exportBackupJson();
    const ok = await copyTextToClipboard(json);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownloadJson = () => {
    const json = store.exportBackupJson();
    downloadTextFile(
      `neuropace-backup-${getLocalDateIso()}.json`,
      json,
      'application/json;charset=utf-8'
    );
    setStatus('已保存备份文件');
  };

  const handleImport = () => {
    const ok = store.importBackupJson(importText.trim());
    if (ok) {
      setImportText('');
      setStatus('已恢复之前的作息习惯和日程');
    } else {
      setStatus('内容格式不对，请检查是否完整复制了备份文本');
    }
  };

  return (
    <div className="space-y-3.5 p-3.5">
      <section className="np-glass-card p-4">
        <h3 className="text-[14px] font-bold text-[#161615]">导出我的数据</h3>
        <p className="mt-1 mb-3 text-[12px] text-[#6E6C66]">
          把你的作息习惯、状态反馈记录和日程打包导出，换电脑或手机时可直接恢复。
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleDownloadJson}
            className="np-press inline-flex items-center gap-1.5 rounded-xl bg-[#161615] px-3.5 py-2 text-[12px] font-semibold text-[#FAF9F6]"
          >
            <Download className="h-3.5 w-3.5" />
            下载备份文件
          </button>
          <button
            type="button"
            onClick={handleCopyJson}
            className="np-press inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white/85 px-3.5 py-2 text-[12px] font-semibold text-[#161615]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#1F7A5C]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? '已复制文本' : '复制备份文本'}
          </button>
        </div>
      </section>

      <section className="np-glass-card p-4">
        <h3 className="text-[14px] font-bold text-[#161615]">从备份文本恢复</h3>
        <textarea
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          rows={4}
          placeholder="把之前复制的备份内容粘贴到这里..."
          className="mt-2.5 w-full rounded-xl border border-black/[0.08] bg-white/80 p-3 font-mono text-[11.5px] text-[#161615] focus:border-[#254EDB] focus:bg-white focus:outline-none"
        />
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleImport}
            disabled={!importText.trim()}
            className="np-press inline-flex items-center gap-1.5 rounded-xl bg-[#254EDB] px-3.5 py-2 text-[12px] font-semibold text-[#FAF9F6] disabled:opacity-40"
          >
            <Upload className="h-3.5 w-3.5" />
            恢复数据
          </button>
          {status && <span className="np-pop-in text-[11.5px] font-medium text-[#254EDB]">{status}</span>}
        </div>
      </section>

      <section className="np-glass-card border-[#FF4D00]/25 bg-[#FF4D00]/[0.05] p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-[13.5px] font-bold text-[#FF4D00]">恢复默认设置</h3>
            <p className="mt-0.5 text-[11.5px] text-[#6E6C66]">
              清空现有日程并重新开始记录作息习惯。
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              store.resetSandbox();
              setStatus('已恢复到初始默认状态');
            }}
            className="np-press inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#FF4D00]/40 bg-white/90 px-3 py-2 text-[12px] font-semibold text-[#FF4D00]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重置
          </button>
        </div>
      </section>
    </div>
  );
}
