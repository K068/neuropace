import { CheckCircle2, Siren } from 'lucide-react';
import { useMemo, useState } from 'react';
import { computeAllNighterRescueProtocol } from '../../../core';
import { ScienceBadge } from '../../components/shared/ScienceBadge';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';

interface IcuRescueScreenProps {
  store: NeuroPaceStore;
}

export function IcuRescueScreen({ store }: IcuRescueScreenProps) {
  const { input } = store;
  const [lastBedHour, setLastBedHour] = useState(26.5);
  const [lastSleepHours, setLastSleepHours] = useState(4.0);
  const [napApplied, setNapApplied] = useState(false);

  const lockedBlocks = useMemo(() => {
    const fixed = input.tasks
      .filter((t) => t.is_fixed && t.start_time !== undefined)
      .slice(0, 4)
      .map((t) => ({
        id: t.id,
        title: t.title,
        startHour: t.start_time as number,
        endHour: Math.min(72, (t.start_time as number) + t.duration_min / 60),
        load: t.cognitive_load,
      }));
    return fixed.length > 0 ? fixed : undefined;
  }, [input.tasks]);

  const rescue = useMemo(
    () =>
      computeAllNighterRescueProtocol({
        params: input.memoryStore.params,
        uncertainty: input.memoryStore.uncertainty,
        lastNightBedHour: lastBedHour,
        lastNightSleepHours: lastSleepHours,
        lockedBlocks,
      }),
    [input.memoryStore.params, input.memoryStore.uncertainty, lastBedHour, lastSleepHours, lockedBlocks]
  );

  // SVG Dual-Curve Chart Dimensions
  const W = 560;
  const H = 186;
  const P = { top: 20, right: 14, bottom: 26, left: 32 };
  const PW = W - P.left - P.right;
  const PH = H - P.top - P.bottom;
  const tx = (t: number) => P.left + (t / 72) * PW;
  const ty = (a: number) => P.top + PH - (Math.max(0, Math.min(100, a)) / 100) * PH;

  const { basePath, rescuePath, ribbonPath } = useMemo(() => {
    const bPts = rescue.baselineSim.points;
    const rPts = rescue.rescueSim.points;
    const bPath = bPts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${tx(p.t).toFixed(1)} ${ty(p.alertness).toFixed(1)}`)
      .join(' ');
    const rPath = rPts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${tx(p.t).toFixed(1)} ${ty(p.alertness).toFixed(1)}`)
      .join(' ');
    const up = rPts.map((p) => `${tx(p.t).toFixed(1)},${ty(p.alertness).toFixed(1)}`);
    const lo = [...bPts].reverse().map((p) => `${tx(p.t).toFixed(1)},${ty(p.alertness).toFixed(1)}`);
    return {
      basePath: bPath,
      rescuePath: rPath,
      ribbonPath: up.length > 0 && lo.length > 0 ? `M ${up.join(' L ')} L ${lo.join(' L ')} Z` : '',
    };
  }, [rescue]);

  return (
    <div className="space-y-3.5 p-3.5">
      {/* Header & Controls */}
      <section className="np-glass-card space-y-3 border-[#FF4D00]/25 bg-[#FF4D00]/[0.04] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#FF4D00] text-white">
              <Siren className="h-4 w-4" />
            </span>
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-[14px] font-bold text-[#161615]">
                  凌晨熬夜破防 ICU 急救协议
                </h3>
                <ScienceBadge refKey="fsrs5" compact />
              </div>
              <p className="text-[11px] text-[#6E6C66]">平行宇宙双线对比：盲目硬扛 vs 科学止损</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="np-subcard flex items-center gap-1 px-2.5 py-1.5 text-[11px]">
            <span className="text-[#6E6C66]">昨晚入睡</span>
            {[26.0, 26.5, 27.5].map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setLastBedHour(h)}
                className={`np-press rounded-lg px-2 py-0.5 font-mono font-semibold tabular-nums ${
                  Math.abs(lastBedHour - h) < 0.1
                    ? 'bg-[#161615] text-[#FAF9F6]'
                    : 'text-[#585650]'
                }`}
              >
                0{Math.floor(h - 24)}:{h % 1 === 0.5 ? '30' : '00'}
              </button>
            ))}
          </div>

          <div className="np-subcard flex items-center gap-1 px-2.5 py-1.5 text-[11px]">
            <span className="text-[#6E6C66]">实睡时长</span>
            {[3.5, 4.0, 4.5].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setLastSleepHours(d)}
                className={`np-press rounded-lg px-2 py-0.5 font-mono font-semibold tabular-nums ${
                  Math.abs(lastSleepHours - d) < 0.1
                    ? 'bg-[#161615] text-[#FAF9F6]'
                    : 'text-[#585650]'
                }`}
              >
                {d.toFixed(1)}h
              </button>
            ))}
          </div>
        </div>

        {/* 3 KPI Delta Cards */}
        <div className="grid grid-cols-3 gap-2">
          <div className="np-subcard p-2.5">
            <div className="text-[10px] text-[#6E6C66]">关键节点算力</div>
            <div className="mt-0.5 text-[16px] font-bold text-[#254EDB] tabular-nums">
              +{rescue.keyHourAlertnessGainPct.toFixed(1)}%
            </div>
            <div className="text-[9.5px] text-[#78756E] tabular-nums">
              {rescue.keyHourAlertnessBaseline}% → {rescue.keyHourAlertnessRescue}%
            </div>
          </div>
          <div className="np-subcard p-2.5">
            <div className="text-[10px] text-[#6E6C66]">少崩溃时长</div>
            <div className="mt-0.5 text-[16px] font-bold text-[#1F7A5C] tabular-nums">
              -{rescue.crashMinutesAvoided}m
            </div>
            <div className="text-[9.5px] text-[#78756E]">避开 55m 惰性</div>
          </div>
          <div className="np-subcard p-2.5">
            <div className="text-[10px] text-[#6E6C66]">FSRS 记忆留存</div>
            <div className="mt-0.5 text-[16px] font-bold text-[#1F7A5C] tabular-nums">
              +{rescue.fsrsRetentionGainPct.toFixed(1)}%
            </div>
            <div className="text-[9.5px] text-[#78756E] tabular-nums">
              {rescue.fsrsRetentionBaseline}% → {rescue.fsrsRetentionRescue}%
            </div>
          </div>
        </div>
      </section>

      {/* Parallel-Universe Dual-Curve Chart */}
      <section className="np-glass-card space-y-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <strong className="text-[13px] font-bold text-[#161615]">平行宇宙 72h 脑力对照曲线</strong>
          <div className="flex flex-wrap items-center gap-3 text-[10.5px] text-[#6E6C66]">
            <span className="inline-flex items-center gap-1">
              <span className="w-3 border-t-2 border-dashed border-[#FF4D00]" />
              盲目硬扛对照组
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-[2.5px] w-3 bg-[#254EDB]" />
              ICU 止损曲线
            </span>
          </div>
        </div>

        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full">
          {[25, 50, 75].map((v) => (
            <g key={v}>
              <line
                x1={P.left}
                x2={W - P.right}
                y1={ty(v)}
                y2={ty(v)}
                stroke="rgba(22,22,21,0.08)"
              />
              <text
                x={P.left - 5}
                y={ty(v) + 3}
                textAnchor="end"
                fontSize={8.5}
                fill="#8C8980"
                className="tabular-nums"
              >
                {v}
              </text>
            </g>
          ))}
          {ribbonPath && <path d={ribbonPath} fill="rgba(37,78,219,0.12)" />}
          <path
            d={basePath}
            fill="none"
            stroke="#FF4D00"
            strokeWidth={1.8}
            strokeDasharray="5 4"
            strokeLinecap="round"
          />
          <path
            d={rescuePath}
            fill="none"
            stroke="#254EDB"
            strokeWidth={2.4}
            strokeLinecap="round"
          />
          <g transform={`translate(${tx(rescue.lightHour)}, ${P.top})`}>
            <line x1={0} x2={0} y1={0} y2={PH} stroke="#1F7A5C" strokeDasharray="2 3" />
            <rect x={-28} y={2} width={56} height={14} rx={3} fill="#1F7A5C" />
            <text x={0} y={12} textAnchor="middle" fill="#FAF9F6" fontSize={8} fontWeight={600}>
              ☀ 晨光锁相
            </text>
          </g>
          <g transform={`translate(${tx(rescue.napHour)}, ${P.top})`}>
            <line x1={0} x2={0} y1={0} y2={PH} stroke="#254EDB" strokeDasharray="2 3" />
            <rect x={-28} y={18} width={56} height={14} rx={3} fill="#254EDB" />
            <text x={0} y={28} textAnchor="middle" fill="#FAF9F6" fontSize={8} fontWeight={600}>
              😴 20m泄压
            </text>
          </g>
          {[0, 24, 48, 72].map((h) => (
            <text
              key={h}
              x={tx(h)}
              y={H - 6}
              textAnchor={h === 0 ? 'start' : h === 72 ? 'end' : 'middle'}
              fontSize={9}
              fill="#6E6C66"
              className="tabular-nums"
            >
              {h === 0 ? 'D1 00:00' : h === 24 ? 'D2 00:00' : h === 48 ? 'D3 00:00' : 'D3 24:00'}
            </text>
          ))}
        </svg>
      </section>

      {/* 4-Step Action Cards */}
      <section className="np-glass-card space-y-2.5 p-4">
        <div className="flex items-center justify-between">
          <h4 className="text-[13.5px] font-bold text-[#161615]">4 步止损行动处方</h4>
          <button
            type="button"
            onClick={() => {
              store.addNap(rescue.napHour, 20, 'ICU 20m 浅睡泄压');
              setNapApplied(true);
            }}
            className="np-press inline-flex items-center gap-1 rounded-full bg-[#254EDB] px-3 py-1 text-[11px] font-semibold text-white"
          >
            {napApplied ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
            {napApplied ? '已加入 20m 补丁' : '+ 注入今日 20m 小睡补丁'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {rescue.steps.map((st) => (
            <div key={st.id} className="np-subcard p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10.5px] font-bold text-[#254EDB] tabular-nums">
                  {st.clockLabel}
                </span>
                <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[9.5px] font-semibold text-[#585650]">
                  {st.badge}
                </span>
              </div>
              <div className="mt-1 text-[12px] font-bold text-[#161615]">{st.title}</div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#6E6C66]">{st.detail}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
