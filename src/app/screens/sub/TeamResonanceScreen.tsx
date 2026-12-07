import { Check, Copy, Plus, Trash2, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  type TeamLockedSlot,
  type TeamMemberProfile,
  computeTeamResonance,
  decodeResonanceCode,
  encodeResonanceCode,
} from '../../../core';
import { copyTextToClipboard } from '../../bridge/platformBridge';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { formatTimeSpan } from '../../utils/timeFormat';

const MEMBER_COLORS = ['#254EDB', '#1F7A5C', '#FF4D00', '#6E56CF', '#0E7490', '#B45309'];

type ChronotypeStyle = 'early' | 'normal' | 'late';

const CHRONO_STYLE_PRESETS: Record<
  ChronotypeStyle,
  { label: string; roleTag: string; phi: number; bedHour: number; halfLife: number }
> = {
  early: { label: '偏早睡 (约 22:30 睡)', roleTag: '偏早睡型', phi: 2.8, bedHour: 22.5, halfLife: 4.5 },
  normal: { label: '常规作息 (约 23:30 睡)', roleTag: '常规作息', phi: 4.1, bedHour: 23.5, halfLife: 5.0 },
  late: { label: '偏晚睡 (约 00:30 睡)', roleTag: '偏晚睡型', phi: 5.3, bedHour: 24.5, halfLife: 6.2 },
};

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
    const tonightSleep = input.sleepBlocks[1] ?? input.sleepBlocks[0];
    const phi = input.memoryStore.params.phi;
    const sleepStyle = phi <= 3.3 ? '偏早睡型' : phi >= 4.9 ? '偏晚睡型' : '常规作息';
    return {
      id: 'me-current',
      nickname: '我 (当前设备)',
      roleTag: sleepStyle,
      phi,
      halfLife: input.memoryStore.params.halfLife,
      bedHour: tonightSleep ? tonightSleep.start % 24 || 23.5 : 23.5,
      sleepDuration: tonightSleep ? tonightSleep.end - tonightSleep.start : 7.5,
      lockedSlots,
    };
  }, [input]);

  const myCode = useMemo(() => encodeResonanceCode(myProfile), [myProfile]);

  // 默认只包含当前用户自己，不塞固定的 4 人示例
  const [members, setMembers] = useState<TeamMemberProfile[]>(() => [myProfile]);
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState('');
  const [copied, setCopied] = useState(false);

  // 手动添加队友表单（无需分享码也能直接添加）
  const [mateName, setMateName] = useState('');
  const [mateStyle, setMateStyle] = useState<ChronotypeStyle>('normal');
  const [hasBusySlot, setHasBusySlot] = useState(false);
  const [busyDay, setBusyDay] = useState<0 | 1>(0);
  const [busyStartStr, setBusyStartStr] = useState('08:00');
  const [busyEndStr, setBusyEndStr] = useState('10:00');

  // 保持列表中的“我”同步最新作息
  const resolvedMembers = useMemo(
    () => members.map((m) => (m.id === 'me-current' ? myProfile : m)),
    [members, myProfile]
  );

  const report = useMemo(() => computeTeamResonance(resolvedMembers, 48), [resolvedMembers]);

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
    setMembers((prev) => [...prev, decoded]);
    setCodeInput('');
  };

  const parseClockToNum = (str: string): number => {
    const [h, m] = str.split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return 8;
    return h + m / 60;
  };

  const handleAddManualMember = (e: React.FormEvent) => {
    e.preventDefault();
    const nickname = mateName.trim() || `队友 ${resolvedMembers.length + 1}`;
    const preset = CHRONO_STYLE_PRESETS[mateStyle];
    const lockedSlots: TeamLockedSlot[] = [];
    if (hasBusySlot) {
      const s = busyDay * 24 + parseClockToNum(busyStartStr);
      const end = busyDay * 24 + parseClockToNum(busyEndStr);
      if (end > s) {
        lockedSlots.push({ startHour: s, endHour: Math.min(48, end), label: '忙碌时段' });
      }
    }
    const member: TeamMemberProfile = {
      id: `mate-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      nickname,
      roleTag: preset.roleTag,
      phi: preset.phi,
      halfLife: preset.halfLife,
      bedHour: preset.bedHour,
      sleepDuration: 7.5,
      lockedSlots,
    };
    setMembers((prev) => [...prev, member]);
    setMateName('');
    setHasBusySlot(false);
  };

  const summaryHeadline = useMemo(() => {
    if (resolvedMembers.length === 0) {
      return '还没有成员，先点击“加入我”或添加队友';
    }
    if (resolvedMembers.length === 1) {
      return '当前只有 1 人，再添加 1 位以上队友就能找出大家共同空闲的好时段';
    }
    if (report.goldenWindows.length > 0) {
      const top = report.goldenWindows[0];
      return `最适合一起开会 / 讨论：${formatTimeSpan(top.startHour, top.endHour)}（全员空闲，最低精力 ${top.minTeamAlertness}%）`;
    }
    return '未来两天暂无全员都处于高精力的共同空闲段，建议各自推进手头事务，选平稳时段短沟通';
  }, [resolvedMembers.length, report.goldenWindows]);

  // 图表尺寸
  const W = 560;
  const H = 152;
  const P = { top: 14, right: 12, bottom: 24, left: 30 };
  const PW = W - P.left - P.right;
  const PH = H - P.top - P.bottom;
  const tx = (t: number) => P.left + (t / 48) * PW;
  const ty = (a: number) => P.top + PH - (Math.max(0, Math.min(100, a)) / 100) * PH;

  return (
    <div className="space-y-3.5 p-3.5">
      {/* 成员管理与分享码 */}
      <section className="np-glass-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#254EDB]" />
            <h3 className="text-[14px] font-bold text-[#161615]">
              团队协作好时段（不泄露日程内容）
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            {!resolvedMembers.some((m) => m.id === 'me-current') && (
              <button
                type="button"
                onClick={() => setMembers((prev) => [myProfile, ...prev])}
                className="np-press rounded-full border border-black/[0.08] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#161615]"
              >
                + 加入我
              </button>
            )}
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

        {/* 粘贴队友分享码 */}
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            placeholder="有队友分享码可粘贴在这里..."
            className="min-w-[170px] flex-1 rounded-xl border border-black/[0.08] bg-white/85 px-3 py-1.5 text-[11.5px] focus:border-[#254EDB] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleAddByCode}
            disabled={!codeInput.trim()}
            className="np-press inline-flex items-center gap-1 rounded-xl bg-[#254EDB] px-3 py-1.5 text-[11.5px] font-semibold text-white disabled:opacity-45"
          >
            <Plus className="h-3.5 w-3.5" />
            用分享码添加
          </button>
        </div>
        {codeError && <div className="text-[11px] font-medium text-[#FF4D00]">{codeError}</div>}

        {/* 手动快速添加队友（不限量） */}
        <form
          onSubmit={handleAddManualMember}
          className="np-subcard space-y-2 p-3 text-[11.5px]"
        >
          <div className="font-semibold text-[#161615]">手动添加队友（不限人数）</div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={mateName}
              onChange={(e) => setMateName(e.target.value)}
              placeholder="队友称呼（如：小李）"
              className="min-w-[120px] flex-1 rounded-xl border border-black/[0.08] bg-white px-2.5 py-1.5 text-[11.5px]"
            />
            <select
              value={mateStyle}
              onChange={(e) => setMateStyle(e.target.value as ChronotypeStyle)}
              className="rounded-xl border border-black/[0.08] bg-white px-2.5 py-1.5 text-[11px]"
            >
              {(Object.keys(CHRONO_STYLE_PRESETS) as ChronotypeStyle[]).map((k) => (
                <option key={k} value={k}>
                  {CHRONO_STYLE_PRESETS[k].label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="np-press inline-flex items-center gap-1 rounded-xl bg-[#161615] px-3 py-1.5 text-[11.5px] font-semibold text-[#FAF9F6]"
            >
              <Plus className="h-3.5 w-3.5" />
              添加队友
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-[#6E6C66]">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={hasBusySlot}
                onChange={(e) => setHasBusySlot(e.target.checked)}
              />
              <span>顺便填一段他有课/没空的时间（可选）</span>
            </label>
            {hasBusySlot && (
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={busyDay}
                  onChange={(e) => setBusyDay(Number(e.target.value) as 0 | 1)}
                  className="rounded-lg border border-black/[0.08] bg-white px-2 py-1 text-[11px]"
                >
                  <option value={0}>今天</option>
                  <option value={1}>明天</option>
                </select>
                <input
                  type="time"
                  value={busyStartStr}
                  onChange={(e) => setBusyStartStr(e.target.value)}
                  className="rounded-lg border border-black/[0.08] bg-white px-2 py-1 text-[11px] tabular-nums"
                />
                <span>到</span>
                <input
                  type="time"
                  value={busyEndStr}
                  onChange={(e) => setBusyEndStr(e.target.value)}
                  className="rounded-lg border border-black/[0.08] bg-white px-2 py-1 text-[11px] tabular-nums"
                />
              </div>
            )}
          </div>
        </form>

        {/* 当前成员列表：任意数量，随时可删（不限制最低 2 人） */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-[#6E6C66]">
            <span>当前成员 ({resolvedMembers.length} 人)</span>
            {resolvedMembers.length > 0 && (
              <button
                type="button"
                onClick={() => setMembers([])}
                className="inline-flex items-center gap-1 text-[#8C8980] hover:text-[#FF4D00]"
              >
                <Trash2 className="h-3 w-3" />
                全部清空
              </button>
            )}
          </div>
          {resolvedMembers.length === 0 ? (
            <div className="np-subcard px-3 py-2 text-[11.5px] text-[#8C8980]">
              当前还没有成员，点击上方“+ 加入我”或添加队友即可开始对比。
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {resolvedMembers.map((m, idx) => (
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
                  <button
                    type="button"
                    onClick={() => setMembers((prev) => prev.filter((x) => x.id !== m.id))}
                    className="ml-0.5 text-[#8C8980] hover:text-[#FF4D00]"
                    aria-label={`移除 ${m.nickname}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 未来两天精力变化对比图 */}
      <section className="np-glass-card space-y-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-[13.5px] font-bold text-[#161615]">未来两天大家精力变化对比</h4>
          <span className="text-[11px] font-semibold text-[#1F7A5C]">{summaryHeadline}</span>
        </div>

        {resolvedMembers.length === 0 ? (
          <div className="np-subcard py-8 text-center text-[12px] text-[#8C8980]">
            添加至少 1 位成员后显示曲线图
          </div>
        ) : (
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
            {resolvedMembers.map((m, idx) => {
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
                  strokeWidth={1.6}
                  strokeOpacity={0.82}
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
                {h === 0
                  ? '今天 00:00'
                  : h === 24
                    ? '明天 00:00'
                    : h === 48
                      ? '后天 00:00'
                      : `${h % 24}:00`}
              </text>
            ))}
          </svg>
        )}
      </section>

      {/* 协作时段推荐 */}
      {resolvedMembers.length >= 2 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <section className="np-glass-card space-y-2 border-[#1F7A5C]/30 bg-[#1F7A5C]/[0.05] p-3.5">
            <div className="text-[12px] font-bold text-[#1F7A5C]">
              适合一起开会 / 讨论的时段（全员有空且精力 ≥70%）
            </div>
            {report.goldenWindows.length === 0 ? (
              <p className="text-[11px] text-[#6E6C66]">
                这段时间大家精力高峰错开了，可以先各自准备材料，再约短会同步。
              </p>
            ) : (
              report.goldenWindows.slice(0, 3).map((gw) => (
                <div key={gw.id} className="np-subcard p-2.5 text-[11px]">
                  <div className="flex justify-between font-bold text-[#161615] tabular-nums">
                    <span>{formatTimeSpan(gw.startHour, gw.endHour)}</span>
                    <span className="text-[#1F7A5C]">最低精力 {gw.minTeamAlertness}%</span>
                  </div>
                  <p className="mt-0.5 text-[10px] text-[#6E6C66]">
                    大家都没安排且精力在线，适合集中讨论和做重要决定。
                  </p>
                </div>
              ))
            )}
          </section>

          <section className="np-glass-card space-y-2 p-3.5">
            <div className="text-[12px] font-bold text-[#161615]">
              适合各自干活的时段（时间冲突或状态不一致）
            </div>
            {report.asyncWindows.length === 0 ? (
              <p className="text-[11px] text-[#6E6C66]">暂无明显冲突时段。</p>
            ) : (
              report.asyncWindows.slice(0, 2).map((aw) => (
                <div key={aw.id} className="np-subcard p-2.5 text-[11px]">
                  <div className="flex justify-between font-bold text-[#161615] tabular-nums">
                    <span>{formatTimeSpan(aw.startHour, aw.endHour)}</span>
                    <span className="text-[#FF4D00]">最低精力 {aw.minTeamAlertness}%</span>
                  </div>
                  <p className="mt-0.5 text-[10px] text-[#6E6C66]">
                    有人在忙或状态偏累，建议各自推进文档和零碎任务，别硬约全员开长会。
                  </p>
                </div>
              ))
            )}
          </section>
        </div>
      )}
    </div>
  );
}
