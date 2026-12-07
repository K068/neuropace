import { Check, Copy, Plus, Sparkles, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  HUST_DEMO_TEAM,
  type TeamMemberProfile,
  computeTeamResonance,
  decodeResonanceCode,
  encodeResonanceCode,
} from '../../../core';
import { copyTextToClipboard } from '../../bridge/platformBridge';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { sanitizeUiText } from '../../utils/plainCopy';

const MEMBER_COLORS = ['#254EDB', '#1F7A5C', '#FF4D00', '#6E56CF', '#0E7490'];

interface TeamResonanceScreenProps {
  store: NeuroPaceStore;
}

export function TeamResonanceScreen({ store }: TeamResonanceScreenProps) {
  const { input } = store;

  const myProfile = useMemo<TeamMemberProfile>(() => {
    const lockedSlots = input.tasks
      .filter((t) => t.is_fixed && t.start_time !== undefined && t.start_time < 48)
      .map((t) => ({
        startHour: t.start_time as number,
        endHour: Math.min(48, (t.start_time as number) + t.duration_min / 60),
        label: t.title,
      }));
    const firstSleep = input.sleepBlocks[0];
    const phi = input.memoryStore.params.phi;
    const sleepStyle = phi <= 3.3 ? '偏早睡型' : phi >= 4.9 ? '偏晚睡型' : '常规作息';
    return {
      id: 'me-current',
      nickname: '我 (当前设备)',
      roleTag: sleepStyle,
      phi,
      halfLife: input.memoryStore.params.halfLife,
      bedHour: firstSleep ? firstSleep.start % 24 || 23.5 : 23.5,
      sleepDuration: firstSleep ? firstSleep.end - firstSleep.start : 7.5,
      lockedSlots,
    };
  }, [input]);

  const myCode = useMemo(() => encodeResonanceCode(myProfile), [myProfile]);
  const [members, setMembers] = useState<TeamMemberProfile[]>(() => HUST_DEMO_TEAM);
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState('');
  const [copied, setCopied] = useState(false);

  const report = useMemo(() => computeTeamResonance(members, 48), [members]);

  const handleCopyCode = async () => {
    const ok = await copyTextToClipboard(myCode);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleAddByCode = () => {
    const decoded = decodeResonanceCode(codeInput);
    if (!decoded) {
      setCodeError('分享码格式不对，请粘贴队友复制的完整分享码');
      return;
    }
    setCodeError('');
    setMembers((prev) => [...prev.slice(0, 4), decoded]);
    setCodeInput('');
  };

  // SVG Resonance chart dimensions
  const W = 560;
  const H = 152;
  const P = { top: 14, right: 12, bottom: 24, left: 30 };
  const PW = W - P.left - P.right;
  const PH = H - P.top - P.bottom;
  const tx = (t: number) => P.left + (t / 48) * PW;
  const ty = (a: number) => P.top + PH - (Math.max(0, Math.min(100, a)) / 100) * PH;

  return (
    <div className="space-y-3.5 p-3.5">
      {/* My Privacy-Safe Resonance Code */}
      <section className="np-glass-card space-y-2.5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#254EDB]" />
            <h3 className="text-[14px] font-bold text-[#161615]">团队协作好时段（不泄露日程内容）</h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setMembers((prev) =>
                  prev.some((m) => m.id === 'me-current') ? prev : [myProfile, ...prev.slice(0, 4)]
                )
              }
              className="np-press rounded-full border border-black/[0.08] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#161615]"
            >
              + 加入我
            </button>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="np-press inline-flex items-center gap-1 rounded-full bg-[#161615] px-2.5 py-1 text-[10.5px] font-semibold text-[#FAF9F6]"
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copied ? '已复制分享码' : '复制我的分享码'}
            </button>
          </div>
        </div>

        <div className="np-subcard truncate px-3 py-1.5 text-[10.5px] text-[#585650]">
          {myCode}
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            placeholder="粘贴队友发来的作息分享码"
            className="min-w-[170px] flex-1 rounded-xl border border-black/[0.08] bg-white/85 px-3 py-1.5 text-[11px] focus:border-[#254EDB] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleAddByCode}
            className="np-press inline-flex items-center gap-1 rounded-xl bg-[#254EDB] px-3 py-1.5 text-[11px] font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            添加队友
          </button>
          <button
            type="button"
            onClick={() => setMembers(HUST_DEMO_TEAM)}
            className="np-press inline-flex items-center gap-1 rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#161615]"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#254EDB]" />
            示例：4 人小组
          </button>
        </div>
        {codeError && <div className="text-[11px] font-medium text-[#FF4D00]">{codeError}</div>}

        <div className="flex flex-wrap gap-1.5 pt-1">
          {members.map((m, idx) => (
            <span
              key={m.id}
              className="np-subcard inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px]"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: MEMBER_COLORS[idx % MEMBER_COLORS.length] }}
              />
              <strong className="text-[#161615]">{m.nickname}</strong>
              <span className="text-[#6E6C66]">{m.roleTag}</span>
              {members.length > 2 && (
                <button
                  type="button"
                  onClick={() => setMembers((prev) => prev.filter((x) => x.id !== m.id))}
                  className="ml-0.5 text-[#8C8980] hover:text-[#FF4D00]"
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
      </section>

      {/* 48h Resonance Chart */}
      <section className="np-glass-card space-y-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-[13.5px] font-bold text-[#161615]">未来两天大家精力都不错的时段</h4>
          <span className="text-[11px] font-semibold text-[#1F7A5C]">{sanitizeUiText(report.bestWindowSummary)}</span>
        </div>

        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full">
          {report.goldenWindows.map((gw) => (
            <rect
              key={gw.id}
              x={tx(gw.startHour)}
              y={P.top}
              width={Math.max(4, tx(gw.endHour) - tx(gw.startHour))}
              height={PH}
              fill="rgba(31,122,92,0.16)"
            />
          ))}
          <line
            x1={P.left}
            x2={W - P.right}
            y1={ty(70)}
            y2={ty(70)}
            stroke="#1F7A5C"
            strokeDasharray="3 3"
            strokeOpacity={0.7}
          />
          <text x={P.left - 4} y={ty(70) + 3} textAnchor="end" fontSize={8.5} fill="#1F7A5C">
            70%
          </text>
          {members.map((m, idx) => {
            const d = report.timeline
              .map(
                (pt, i) =>
                  `${i === 0 ? 'M' : 'L'} ${tx(pt.t).toFixed(1)} ${ty(
                    pt.memberAlertness[m.id] ?? 50
                  ).toFixed(1)}`
              )
              .join(' ');
            return (
              <path
                key={m.id}
                d={d}
                fill="none"
                stroke={MEMBER_COLORS[idx % MEMBER_COLORS.length]}
                strokeWidth={1.45}
                strokeOpacity={0.78}
              />
            );
          })}
          {[0, 12, 24, 36, 48].map((h) => (
            <text
              key={h}
              x={tx(h)}
              y={H - 6}
              textAnchor={h === 0 ? 'start' : h === 48 ? 'end' : 'middle'}
              fontSize={8.5}
              fill="#6E6C66"
              className="tabular-nums"
            >
              {h === 0 ? '今天 00:00' : h === 24 ? '明天 00:00' : h === 48 ? '后天 00:00' : `${h % 24}:00`}
            </text>
          ))}
        </svg>
      </section>

      {/* Golden vs Async Recommendations */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <section className="np-glass-card space-y-2 border-[#1F7A5C]/30 bg-[#1F7A5C]/[0.05] p-3.5">
          <div className="text-[12px] font-bold text-[#1F7A5C]">
            适合一起开会 / 讨论的时段（全员有空且精力 ≥70%）
          </div>
          {report.goldenWindows.slice(0, 3).map((gw) => (
            <div key={gw.id} className="np-subcard p-2.5 text-[11px]">
              <div className="flex justify-between font-bold text-[#161615] tabular-nums">
                <span>{sanitizeUiText(gw.label)}</span>
                <span className="text-[#1F7A5C]">最低精力 {gw.minTeamAlertness}%</span>
              </div>
              <p className="mt-0.5 text-[10px] text-[#6E6C66]">{sanitizeUiText(gw.recommendation)}</p>
            </div>
          ))}
        </section>

        <section className="np-glass-card space-y-2 p-3.5">
          <div className="text-[12px] font-bold text-[#161615]">
            适合各自干活的时段（时间冲突或状态不一致）
          </div>
          {report.asyncWindows.slice(0, 2).map((aw) => (
            <div key={aw.id} className="np-subcard p-2.5 text-[11px]">
              <div className="flex justify-between font-bold text-[#161615] tabular-nums">
                <span>{sanitizeUiText(aw.label)}</span>
                <span className="text-[#FF4D00]">最低精力 {aw.minTeamAlertness}%</span>
              </div>
              <p className="mt-0.5 text-[10px] text-[#6E6C66]">{sanitizeUiText(aw.recommendation)}</p>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
