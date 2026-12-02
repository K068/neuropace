import { ArrowLeft, ArrowRight, RotateCcw, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CircadianDial } from './CircadianDial';
import { HardwareFader } from './HardwareFader';
import {
  CHRONOTYPE_PRESETS,
  METABOLISM_PRESETS,
  type ResolvedCoffeeEvent,
  computePersonalizedCutoff,
  formatBedClock,
  formatHourClock,
  getChronotypePreset,
  getMetabolismPreset,
} from './mockData';
import { useDeviceMode } from './useDeviceMode';

export type OnboardingGoalId = 'delivery' | 'afternoon' | 'recovery';

export interface OnboardingResult {
  phi: number;
  halfLife: number;
  chronotypeLabel: string;
  bedHour: number;
  sleepDuration: number;
  goal: OnboardingGoalId;
}

interface OnboardingExperienceProps {
  initialPhi?: number;
  initialHalfLife?: number;
  onComplete: (result: OnboardingResult) => void;
  onSkip: () => void;
}

const GOALS: Array<{ id: OnboardingGoalId; title: string; sub: string; tag: string }> = [
  {
    id: 'delivery',
    title: '未来 72h 有重要交付',
    sub: '把清醒高峰留给核心难题，守住关键节点精力',
    tag: '交付攻坚',
  },
  {
    id: 'afternoon',
    title: '告别下午犯困低谷',
    sub: '找准专属咖啡时机与剂量，提神又不误深睡',
    tag: '咖啡提神',
  },
  {
    id: 'recovery',
    title: '修补熬夜与作息债',
    sub: '先看优化建议对比，温和拉回你的自然节律',
    tag: '作息修复',
  },
];

function CornerCrosshairs() {
  return (
    <>
      <span className="ch-mark top-1.5 left-1.5" aria-hidden="true" />
      <span className="ch-mark top-1.5 right-1.5" aria-hidden="true" />
      <span className="ch-mark bottom-1.5 left-1.5" aria-hidden="true" />
      <span className="ch-mark right-1.5 bottom-1.5" aria-hidden="true" />
    </>
  );
}

/** Synthesizes a clean 24h preview curve comparing personalized profile vs population mean with a 16:00 test Americano */
function buildPreviewWave(bedHour: number, sleepDuration: number, phi: number, halfLife: number) {
  const pts: Array<{ h: number; mine: number; pop: number; caf: number }> = [];
  const testCupHour = 16.0;
  const testDose = 120;
  const sleepStartMod = ((bedHour % 24) + 24) % 24;

  const evalCurve = (h: number, pPhi: number, pHl: number, pBed: number) => {
    const tFromWake = ((h - (pBed + sleepDuration)) % 24 + 24) % 24;
    const isSleep = tFromWake >= 24 - sleepDuration;
    const pressure = isSleep
      ? 0.25 + 0.55 * (1 - (tFromWake - (24 - sleepDuration)) / Math.max(1, sleepDuration))
      : 0.16 + 0.72 * Math.min(1, tFromWake / Math.max(10, 24 - sleepDuration));
    const phase = ((h - (pPhi + 11.5)) / 24) * 2 * Math.PI;
    const circ = 0.5 + 0.5 * Math.cos(phase);
    const dip = 0.085 * Math.exp(-Math.pow((h - (10.5 + pPhi)) / 1.9, 2));
    const dtC = h >= testCupHour ? h - testCupHour : h + 24 - testCupHour;
    const cafMg =
      dtC <= 18
        ? testDose * (1 - Math.exp(-dtC / 0.45)) * Math.exp((-Math.LN2 * dtC) / pHl)
        : 0;
    const raw =
      36 + (1 - pressure) * 44 + (circ - dip) * 24 + Math.min(16, (cafMg / 40) * 4.2);
    return { val: Math.max(18, Math.min(95, isSleep ? raw * 0.58 + 14 : raw)), cafMg };
  };

  for (let i = 0; i <= 48; i++) {
    const h = 6 + i * 0.5; // 06:00 -> next day 06:00 (24h span)
    const hMod = h % 24;
    const mine = evalCurve(hMod, phi, halfLife, sleepStartMod);
    const pop = evalCurve(hMod, 4.0, 5.0, 23.5);
    pts.push({ h, mine: mine.val, pop: pop.val, caf: mine.cafMg });
  }
  return pts;
}

function toSmoothSvgPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return '';
  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1];
    const curr = coords[i];
    const mx = (prev.x + curr.x) / 2;
    const my = (prev.y + curr.y) / 2;
    d +=
      i === 1
        ? ` L ${mx.toFixed(1)} ${my.toFixed(1)}`
        : ` Q ${prev.x.toFixed(1)} ${prev.y.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const last = coords[coords.length - 1];
  return `${d} L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
}

export function OnboardingExperience({
  initialPhi = 5.5,
  initialHalfLife = 7.0,
  onComplete,
  onSkip,
}: OnboardingExperienceProps) {
  const { isMobile } = useDeviceMode();
  // Beat 1: 'cover' (Scheme B minimalist oscilloscope cover) -> Beat 2: 'calibrate' (Scheme A interactive ceremony)
  const [phase, setPhase] = useState<'cover' | 'calibrate'>('cover');

  const initBed = Math.max(22.0, Math.min(27.0, Math.round((initialPhi + 20.0) * 2) / 2));
  const [bedHour, setBedHour] = useState<number>(initBed);
  const [wakeHour, setWakeHour] = useState<number>(
    Math.max(6.0, Math.min(12.0, Math.round(((initBed + 7.5) % 24) * 2) / 2))
  );
  const [halfLife, setHalfLife] = useState<number>(initialHalfLife);
  const [goal, setGoal] = useState<OnboardingGoalId>('delivery');

  const sleepDuration = useMemo(() => {
    const raw = (wakeHour + 24 - (bedHour % 24)) % 24;
    return Math.max(4.5, Math.min(9.5, Math.round(raw * 2) / 2));
  }, [bedHour, wakeHour]);

  const estimatedPhi = useMemo(() => {
    const mid = (bedHour + sleepDuration / 2) % 24;
    return Math.max(2.3, Math.min(6.0, Number(mid.toFixed(2))));
  }, [bedHour, sleepDuration]);

  const chrono = getChronotypePreset(estimatedPhi);
  const metab = getMetabolismPreset(halfLife);
  const cutoffHour = useMemo(
    () => computePersonalizedCutoff(bedHour, estimatedPhi, halfLife),
    [bedHour, estimatedPhi, halfLife]
  );

  const testCupLate = 16.0 > cutoffHour;
  const residualAtBed = useMemo(() => {
    const dt = Math.max(0.5, bedHour - 16.0);
    return Math.round(120 * (1 - Math.exp(-dt / 0.45)) * Math.exp((-Math.LN2 * dt) / halfLife));
  }, [bedHour, halfLife]);

  const savedDeepMin = testCupLate
    ? Math.max(24, Math.min(62, Math.round((residualAtBed / 1.9) * (halfLife / 5.5))))
    : 0;

  const peakStart = (estimatedPhi + 5.0) % 24;
  const peakEnd = (peakStart + 3.5) % 24;

  const previewTestCup: ResolvedCoffeeEvent[] = useMemo(
    () => [
      {
        id: 'preview-cup',
        dayIndex: 0,
        hour: 16.0,
        absHour: 16.0,
        doseMg: 120,
        type: 'americano',
        typeLabel: '美式',
        isLate: testCupLate,
      },
    ],
    [testCupLate]
  );

  // Live 24h waveform (06:00 -> next day 06:00)
  const wave = useMemo(
    () => buildPreviewWave(bedHour, sleepDuration, estimatedPhi, halfLife),
    [bedHour, sleepDuration, estimatedPhi, halfLife]
  );

  const coverWave = useMemo(() => buildPreviewWave(25.0, 6.0, 5.5, 7.0), []);

  const renderMiniWaveSvg = (
    data: typeof wave,
    cutH: number,
    bedH: number,
    durH: number,
    isLate: boolean,
    compact = false
  ) => {
    const W = 560;
    const H = compact ? 132 : 168;
    const pad = { top: 24, right: 16, bottom: 26, left: 16 };
    const pw = W - pad.left - pad.right;
    const ph = H - pad.top - pad.bottom;
    const xAt = (h: number) => pad.left + ((h - 6) / 24) * pw;
    const yAt = (v: number) => pad.top + ph - ((v - 15) / 85) * ph;

    const mineCoords = data.map((d) => ({ x: xAt(d.h), y: yAt(d.mine) }));
    const popCoords = data.map((d) => ({ x: xAt(d.h), y: yAt(d.pop) }));
    const minePath = toSmoothSvgPath(mineCoords);
    const popPath = toSmoothSvgPath(popCoords);
    const areaPath = `${minePath} L ${mineCoords[mineCoords.length - 1].x.toFixed(1)} ${(pad.top + ph).toFixed(1)} L ${mineCoords[0].x.toFixed(1)} ${(pad.top + ph).toFixed(1)} Z`;

    const slpStart = bedH < 6 ? bedH + 24 : bedH;
    const slpEnd = Math.min(30, slpStart + durH);
    const slpX1 = xAt(Math.max(6, slpStart));
    const slpX2 = xAt(slpEnd);

    const cutX = xAt(Math.max(8, Math.min(22, cutH)));
    const cupX = xAt(16.0);
    const cupPt = data.find((d) => Math.abs(d.h - 16.0) < 0.3) ?? data[20];
    const cupY = yAt(cupPt.mine);

    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full select-none" aria-label="24小时精力曲线预览">
        <defs>
          <linearGradient id="ob-cobalt" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#254EDB" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#254EDB" stopOpacity="0" />
          </linearGradient>
          <pattern
            id="ob-hatch"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" fill="rgba(255,77,0,0.08)" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(255,77,0,0.36)" strokeWidth="1.2" />
          </pattern>
        </defs>

        {/* Horizontal subtle rails */}
        {[25, 55, 85].map((v) => (
          <line
            key={v}
            x1={pad.left}
            x2={W - pad.right}
            y1={yAt(v)}
            y2={yAt(v)}
            stroke="#ECEAE3"
            strokeWidth={1}
          />
        ))}

        {/* Tonight's sleep window */}
        {slpX2 > slpX1 && (
          <g>
            <rect
              x={slpX1}
              y={pad.top}
              width={slpX2 - slpX1}
              height={ph}
              fill={isLate ? 'url(#ob-hatch)' : 'rgba(22,22,21,0.045)'}
            />
            <rect
              x={slpX1}
              y={pad.top}
              width={slpX2 - slpX1}
              height={2}
              fill={isLate ? '#FF4D00' : '#161615'}
            />
            <text
              x={(slpX1 + slpX2) / 2}
              y={pad.top + 13}
              textAnchor="middle"
              fontSize={9}
              fontWeight={600}
              fill={isLate ? '#CC3D00' : '#78756E'}
              className="tabular-nums"
            >
              {isLate ? '深睡受扰' : '深睡恢复'}
            </text>
          </g>
        )}

        {/* Dynamic personalized safety cutoff line */}
        <g
          style={{
            transform: `translateX(${cutX.toFixed(1)}px)`,
            transition: 'transform 280ms cubic-bezier(0.23, 1, 0.32, 1)',
          }}
        >
          <line
            x1={0}
            x2={0}
            y1={pad.top}
            y2={pad.top + ph}
            stroke="#FF4D00"
            strokeWidth={1.3}
            strokeDasharray="3 3"
          />
          <text
            x={0}
            y={pad.top - 7}
            textAnchor="middle"
            fontSize={9.5}
            fontWeight={600}
            fill="#FF4D00"
            className="tabular-nums"
          >
            专属截止 {formatHourClock(cutH)}
          </text>
        </g>

        {/* Population Mean dashed reference */}
        <path
          d={popPath}
          fill="none"
          stroke="#B8B4A8"
          strokeWidth={1.3}
          strokeDasharray="3 3"
        />

        {/* Personalized Cobalt Energy Curve */}
        <path d={areaPath} fill="url(#ob-cobalt)" />
        <path d={minePath} fill="none" stroke="#254EDB" strokeWidth={2.2} strokeLinecap="round" />

        {/* Fixed 16:00 Test Americano Anchor — instantly flips Safe <-> Orange Warning! */}
        <g>
          <line
            x1={cupX}
            x2={cupX}
            y1={cupY}
            y2={pad.top + ph}
            stroke={isLate ? '#FF4D00' : '#1F7A5C'}
            strokeOpacity={0.35}
            strokeDasharray="2 2"
          />
          <circle
            cx={cupX}
            cy={cupY}
            r={7}
            fill={isLate ? 'rgba(255,77,0,0.18)' : 'rgba(31,122,92,0.16)'}
          />
          <circle
            cx={cupX}
            cy={cupY}
            r={4}
            fill="#FAF9F6"
            stroke={isLate ? '#FF4D00' : '#1F7A5C'}
            strokeWidth={2}
          />
          <g transform={`translate(${cupX}, ${Math.min(pad.top + ph - 14, cupY + 18)})`}>
            <rect
              x={-34}
              y={-9}
              width={68}
              height={17}
              rx={3}
              fill={isLate ? '#FF4D00' : '#161615'}
            />
            <text
              x={0}
              y={2.5}
              textAnchor="middle"
              fontSize={9}
              fontWeight={600}
              fill="#FAF9F6"
              className="tabular-nums"
            >
              16:00 美式
            </text>
          </g>
        </g>

        {/* Bottom 24h ruler ticks */}
        {[6, 12, 18, 24, 30].map((hr) => (
          <text
            key={hr}
            x={xAt(hr)}
            y={H - 8}
            textAnchor={hr === 6 ? 'start' : hr === 30 ? 'end' : 'middle'}
            fontSize={9.5}
            fill="#8C8980"
            className="tabular-nums"
          >
            {hr === 24 ? '00:00' : hr === 30 ? '次日 06:00' : `${String(hr).padStart(2, '0')}:00`}
          </text>
        ))}
      </svg>
    );
  };

  const applyQuickChrono = (phi: number) => {
    const b = Math.max(22.0, Math.min(27.0, Math.round((phi + 20.0) * 2) / 2));
    const w = Math.max(6.0, Math.min(12.0, Math.round(((b + 7.5) % 24) * 2) / 2));
    setBedHour(b);
    setWakeHour(w);
  };

  const handleFinish = () => {
    onComplete({
      phi: estimatedPhi,
      halfLife,
      chronotypeLabel: chrono.label,
      bedHour,
      sleepDuration,
      goal,
    });
  };

  return (
    <div className="flex min-h-[100dvh] flex-col text-[#161615]">
      {/* Minimal Flush Swiss Header */}
      <header className="sticky top-0 z-30 w-full border-b border-[#E6E4DC] bg-[#FAF9F6]/94 backdrop-blur-md">
        <div className="mx-auto flex h-[48px] max-w-[1160px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-[24px] w-[24px] items-center justify-center rounded-[4px] bg-[#161615]">
              <svg width="14" height="14" viewBox="0 0 20 20" fill="none">
                <path
                  d="M2 12C5 12 6 5.5 10 5.5C14 5.5 15 13.5 18 13.5"
                  stroke="#FAF9F6"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <circle cx="15.5" cy="5.5" r="2.2" fill="#FF4D00" />
              </svg>
            </div>
            <span className="text-[14px] font-semibold tracking-tight text-[#161615]">
              NeuroPace
            </span>
            <span className="hidden h-3 w-px bg-[#DFDDD4] sm:inline-block" />
            <span className="mono-tag hidden sm:inline-block">
              {phase === 'cover' ? 'BOOT · SYS.01' : 'CALIBRATION · 20S SETUP'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {phase === 'calibrate' && (
              <button
                type="button"
                onClick={() => setPhase('cover')}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[4px] px-2.5 text-[12px] font-medium text-[#6E6C66] transition hover:bg-[#EFECE5] hover:text-[#161615]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">返回封面</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSkip}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[4px] border border-transparent px-2.5 text-[12px] font-medium whitespace-nowrap text-[#585650] transition hover:border-[#E2E0D8] hover:bg-[#F2F1EC] hover:text-[#161615]"
            >
              <span>跳过，直接体验</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* BEAT 1 — Minimalist Swiss Oscilloscope Cover (Scheme B) */}
      {phase === 'cover' && (
        <main
          className={`mx-auto flex w-full max-w-[1040px] flex-1 flex-col justify-center ${
            isMobile ? 'px-3.5 py-5' : 'px-6 py-10'
          }`}
        >
          <section
            className={`relative overflow-hidden rounded-[6px] border border-[#E5E3DB] bg-[#FAF9F6] ${
              isMobile ? 'px-4 py-6' : 'px-10 py-11'
            }`}
          >
            <CornerCrosshairs />

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEAE3] pb-4">
              <div className="flex items-center gap-2">
                <span className="h-[7px] w-[7px] rounded-full bg-[#FF4D00]" />
                <span className="mono-tag text-[#585650]">
                  PERSONAL CIRCADIAN & CAFFEINE INSTRUMENT
                </span>
              </div>
              {!isMobile && (
                <span className="mono-tag tabular-nums">72H COUPLING · ZERO WEARABLE REQUIRED</span>
              )}
            </div>

            <div className={isMobile ? 'mt-5' : 'mt-8 max-w-[660px]'}>
              <h1
                className={`font-semibold leading-[1.18] tracking-[-0.03em] text-[#161615] ${
                  isMobile ? 'text-[27px]' : 'text-[42px]'
                }`}
              >
                看见未来 72 小时的
                {isMobile && <br />}
                清醒与低谷。
              </h1>
              <p
                className={`mt-3 leading-relaxed text-[#6E6C66] ${
                  isMobile ? 'text-[13.5px]' : 'text-[15.5px]'
                }`}
              >
                同样下午 4 点喝一杯美式，有人照常秒睡，有人凌晨瞪眼。用 20 秒校准你的生物钟与咖啡代谢，算出只属于你这一具身体的提神与入睡时刻。
              </p>
            </div>

            {/* Live Dual-Line Oscilloscope Visual Proof */}
            <div
              className={`rounded-[5px] border border-[#EAE8E0] bg-[#FDFCFA] ${
                isMobile ? 'mt-5 px-2.5 pt-2.5 pb-1.5' : 'mt-8 px-5 pt-4 pb-2'
              }`}
            >
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#78756E]">
                <span className="font-medium text-[#161615]">
                  {isMobile
                    ? '16:00 美式 · 专属拟合 vs 群体均值'
                    : '实时样本对比 · 同样 16:00 美式对不同代谢体质的影响'}
                </span>
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-[2px] w-2.5 bg-[#254EDB]" />
                    专属拟合
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 border-t-[1.5px] border-dashed border-[#B5B2A8]" />
                    群体均值
                  </span>
                </div>
              </div>
              {renderMiniWaveSvg(coverWave, 15.0, 25.0, 6.0, true, isMobile)}
            </div>

            {/* 3 Crisp Hardware Readout Strips */}
            <div className="mt-4 grid grid-cols-3 divide-x divide-[#EAE8E0] rounded-[5px] border border-[#EAE8E0] bg-[#F5F4EF] py-2.5 text-center sm:py-3">
              <div className="px-2">
                <div className="text-[10px] text-[#78756E]">专属咖啡安全线</div>
                <div className="mt-0.5 text-[14px] font-semibold text-[#FF4D00] tabular-nums sm:text-[16px]">
                  13:30 – 19:30
                </div>
              </div>
              <div className="px-2">
                <div className="text-[10px] text-[#78756E]">初始化校准耗时</div>
                <div className="mt-0.5 text-[14px] font-semibold text-[#161615] tabular-nums sm:text-[16px]">
                  20 秒
                </div>
              </div>
              <div className="px-2">
                <div className="text-[10px] text-[#78756E]">长期越用越准</div>
                <div className="mt-0.5 text-[14px] font-semibold text-[#254EDB] tabular-nums sm:text-[16px]">
                  误差 → ±2.4%
                </div>
              </div>
            </div>

            {/* Action Row — Auto-adapted by UA */}
            <div
              className={`mt-6 flex ${
                isMobile ? 'flex-col gap-2.5' : 'mt-8 flex-row items-center gap-3'
              }`}
            >
              <button
                type="button"
                onClick={() => setPhase('calibrate')}
                className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-[5px] border border-[#DF4300] bg-[#FF4D00] px-6 font-semibold text-white transition hover:bg-[#E84600] active:translate-y-px ${
                  isMobile ? 'h-[48px] w-full text-[15px]' : 'h-[44px] w-auto text-[14px]'
                }`}
              >
                <Sparkles className="h-4 w-4" />
                <span>20 秒校准我的节律</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onSkip}
                className={`inline-flex cursor-pointer items-center justify-center rounded-[5px] border border-[#DCD9CF] bg-[#FAF9F6] px-5 font-medium text-[#4F4E49] transition hover:border-[#161615] hover:text-[#161615] ${
                  isMobile ? 'h-[46px] w-full text-[14px]' : 'h-[44px] w-auto text-[13.5px]'
                }`}
              >
                先直接体验控制台
              </button>
            </div>
          </section>
        </main>
      )}

      {/* BEAT 2 — Interactive 20-Second Calibration Ceremony (Scheme A, UA Auto-Adapted) */}
      {phase === 'calibrate' && (
        <main
          className={`mx-auto w-full max-w-[1160px] flex-1 ${
            isMobile ? 'px-3.5 pt-3.5 pb-[96px]' : 'px-6 pt-6 pb-10'
          }`}
        >
          <div
            className={`grid items-start gap-4 ${
              isMobile ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-[1.06fr_0.94fr] lg:gap-5'
            }`}
          >
            {/* LIVE INSTRUMENT STAGE (Top on mobile UA, sticky right on desktop UA) */}
            <section
              className={`relative rounded-[6px] border border-[#E5E3DB] bg-[#FAF9F6] ${
                isMobile ? 'order-1 p-3.5' : 'p-5 lg:order-2 lg:sticky lg:top-[64px]'
              }`}
            >
              <CornerCrosshairs />

              {/* Subject Biometric ID Strip */}
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#ECEAE3] pb-2.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="h-[6.5px] w-[6.5px] shrink-0 rounded-full"
                    style={{ backgroundColor: testCupLate ? '#FF4D00' : '#1F7A5C' }}
                  />
                  <span className="truncate font-mono text-[10.5px] font-semibold tracking-[0.04em] text-[#161615] tabular-nums">
                    SUBJECT · {chrono.label} ({formatHourClock(estimatedPhi)}) / {metab.label} ({halfLife.toFixed(1)}h)
                  </span>
                </div>
                <span className="mono-tag shrink-0">LIVE.CAL</span>
              </div>

              {/* Mobile Compact Horizontal Layout / Desktop Centered Large Dial */}
              <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-center sm:justify-around lg:flex-col">
                <div className="shrink-0">
                  <CircadianDial
                    phi={estimatedPhi}
                    halfLife={halfLife}
                    sleepStartHour={bedHour}
                    sleepHours={sleepDuration}
                    dayCoffees={previewTestCup}
                    cutoffHour={cutoffHour}
                    isLateCoffee={testCupLate}
                    size={186}
                  />
                </div>

                {/* Live Aha Readout Card */}
                <div className="grid w-full grid-cols-2 gap-2.5 lg:mt-1">
                  <div className="rounded-[5px] bg-[#F5F4EF] px-3 py-2.5">
                    <div className="text-[10px] text-[#78756E]">你的专属咖啡安全线</div>
                    <div className="mt-1 text-[22px] font-semibold leading-none text-[#FF4D00] tabular-nums">
                      {formatHourClock(cutoffHour)}
                    </div>
                    <div className="mt-1 text-[10px] text-[#6E6C66]">
                      {testCupLate ? '16:00 美式已越线' : '16:00 美式可安心喝'}
                    </div>
                  </div>

                  <div className="rounded-[5px] bg-[#F5F4EF] px-3 py-2.5">
                    <div className="text-[10px] text-[#78756E]">黄金清醒波峰</div>
                    <div className="mt-1 text-[18px] font-semibold leading-tight text-[#254EDB] tabular-nums">
                      {formatHourClock(peakStart)}–{formatHourClock(peakEnd)}
                    </div>
                    <div className="mt-1 text-[10px] text-[#6E6C66]">适合深度思考攻坚</div>
                  </div>
                </div>
              </div>

              {/* Live 16:00 Americano Aha Banner + Mini Wave */}
              <div
                className="mt-3 rounded-[5px] border px-3 py-2.5 text-[11.5px] leading-snug"
                style={{
                  backgroundColor: testCupLate
                    ? 'rgba(255,77,0,0.06)'
                    : 'rgba(31,122,92,0.06)',
                  borderColor: testCupLate
                    ? 'rgba(255,77,0,0.28)'
                    : 'rgba(31,122,92,0.25)',
                }}
              >
                <div className="flex items-center justify-between gap-2 font-semibold text-[#161615]">
                  <span>
                    {testCupLate
                      ? `若 16:00 喝美式：睡前残留 ${residualAtBed}mg`
                      : `若 16:00 喝美式：入睡前已代谢充分`}
                  </span>
                  <span
                    className="rounded-[3px] px-1.5 py-0.5 text-[10px] whitespace-nowrap tabular-nums"
                    style={{
                      backgroundColor: testCupLate
                        ? 'rgba(255,77,0,0.14)'
                        : 'rgba(31,122,92,0.14)',
                      color: testCupLate ? '#CC3D00' : '#1F7A5C',
                    }}
                  >
                    {testCupLate ? `预计少睡 ${savedDeepMin}m 深睡` : '安心入睡'}
                  </span>
                </div>
                <div className="mt-1 text-[10.5px] text-[#6E6C66]">
                  {testCupLate
                    ? `你的代谢半衰期约 ${halfLife.toFixed(1)}h，建议 ${formatHourClock(cutoffHour)} 后改用低因饮品。`
                    : `你的咖啡代谢较快（半衰期 ${halfLife.toFixed(1)}h），下午茶时段适量提神不影响夜间恢复。`}
                </div>
              </div>

              <div className="mt-3 rounded-[5px] border border-[#EAE8E0] bg-[#FDFCFA] px-2.5 pt-2 pb-1">
                {renderMiniWaveSvg(wave, cutoffHour, bedHour, sleepDuration, testCupLate, true)}
              </div>
            </section>

            {/* LEFT COLUMN: 3 Tactile Calibration Steps */}
            <section
              className={`relative flex flex-col gap-5 rounded-[6px] border border-[#E5E3DB] bg-[#FAF9F6] ${
                isMobile ? 'order-2 p-4' : 'p-6 lg:order-1'
              }`}
            >
              <CornerCrosshairs />

              <div className="flex items-start justify-between gap-2 border-b border-[#ECEAE3] pb-3.5">
                <div>
                  <span className="mono-tag text-[#254EDB]">STEP 01 — 03 · 实时联动</span>
                  <h1 className="mt-1 text-[19px] font-semibold tracking-tight text-[#161615] sm:text-[22px]">
                    20 秒校准你的身体节律
                  </h1>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBedHour(24.5);
                    setWakeHour(8.0);
                    setHalfLife(5.0);
                    setGoal('delivery');
                  }}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-[4px] px-2 text-[11px] text-[#78756E] transition hover:bg-[#EFECE5] hover:text-[#161615]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>重置</span>
                </button>
              </div>

              {/* Step 1: Natural Sleep Schedule */}
              <div className="rounded-[5px] bg-[#F5F4EF] p-3.5 sm:p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-[3px] bg-[#161615] font-mono text-[10px] font-semibold text-[#FAF9F6]">
                      1
                    </span>
                    <span className="text-[13px] font-semibold text-[#161615]">
                      不设闹钟时，你通常几点睡、几点醒？
                    </span>
                  </div>
                  <span className="mono-tag tabular-nums">约睡 {sleepDuration.toFixed(1)}H</span>
                </div>

                {/* Quick Chronotype Presets (Great for 1-tap mobile users!) */}
                <div className="mb-3.5 grid grid-cols-3 gap-1.5">
                  {CHRONOTYPE_PRESETS.map((c) => {
                    const on = chrono.key === c.key;
                    return (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() => applyQuickChrono(c.phi)}
                        className={`flex h-[40px] cursor-pointer flex-col items-center justify-center rounded-[4px] border text-[11.5px] font-medium transition sm:h-[34px] sm:flex-row sm:gap-1.5 ${
                          on
                            ? 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                            : 'border-[#E2E0D8] bg-[#FAF9F6] text-[#585650] hover:border-[#161615]/50 hover:text-[#161615]'
                        }`}
                      >
                        <span>{c.label}</span>
                        <span className="text-[10px] opacity-70 tabular-nums">{c.clock}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <HardwareFader
                    label="自然入睡"
                    value={bedHour}
                    min={22.0}
                    max={27.0}
                    step={0.5}
                    displayValue={formatBedClock(bedHour)}
                    bubbleText={formatHourClock(bedHour)}
                    activeColor="#161615"
                    tickCount={10}
                    majorEvery={2}
                    onChange={setBedHour}
                  />
                  <HardwareFader
                    label="自然醒来"
                    value={wakeHour}
                    min={6.0}
                    max={12.0}
                    step={0.5}
                    displayValue={formatHourClock(wakeHour)}
                    bubbleText={formatHourClock(wakeHour)}
                    activeColor="#161615"
                    tickCount={12}
                    majorEvery={3}
                    onChange={setWakeHour}
                  />
                </div>
              </div>

              {/* Step 2: Caffeine Metabolism (Aha Moment!) */}
              <div className="rounded-[5px] bg-[#F5F4EF] p-3.5 sm:p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-[3px] bg-[#FF4D00] font-mono text-[10px] font-semibold text-white">
                      2
                    </span>
                    <span className="text-[13px] font-semibold text-[#161615]">
                      下午 4 点喝杯美式，晚上通常会怎样？
                    </span>
                  </div>
                  <span className="mono-tag text-[#FF4D00]">观察安全线移动</span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { preset: METABOLISM_PRESETS[0], feel: '照常秒睡', desc: '快代谢 · 3.5h' },
                    { preset: METABOLISM_PRESETS[1], feel: '略微晚睡', desc: '标准 · 5.0h' },
                    { preset: METABOLISM_PRESETS[2], feel: '容易失眠', desc: '慢代谢 · 7.0h' },
                  ].map((opt) => {
                    const on = metab.key === opt.preset.key;
                    return (
                      <button
                        key={opt.preset.key}
                        type="button"
                        onClick={() => setHalfLife(opt.preset.halfLife)}
                        className={`flex min-h-[54px] cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[4px] border px-2 py-2 text-center transition ${
                          on
                            ? 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                            : 'border-[#E2E0D8] bg-[#FAF9F6] text-[#161615] hover:border-[#161615]/50'
                        }`}
                      >
                        <span className="text-[12.5px] font-semibold">{opt.feel}</span>
                        <span className="text-[10px] opacity-75 tabular-nums">{opt.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 3: Current Focus Goal */}
              <div className="rounded-[5px] bg-[#F5F4EF] p-3.5 sm:p-4">
                <div className="mb-3 flex items-center gap-2">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-[3px] bg-[#254EDB] font-mono text-[10px] font-semibold text-white">
                    3
                  </span>
                  <span className="text-[13px] font-semibold text-[#161615]">
                    你现在最想先解决哪件事？
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {GOALS.map((g) => {
                    const on = goal === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setGoal(g.id)}
                        className={`flex min-h-[58px] cursor-pointer flex-col justify-between rounded-[4px] border p-2.5 text-left transition ${
                          on
                            ? 'border-[#254EDB] bg-[#254EDB]/7 text-[#161615]'
                            : 'border-[#E2E0D8] bg-[#FAF9F6] text-[#4F4E49] hover:border-[#161615]/45'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[12px] font-semibold text-[#161615]">
                            {g.title}
                          </span>
                        </div>
                        <span className="mt-1 text-[10.5px] leading-snug text-[#6E6C66]">
                          {g.sub}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Desktop Inline Primary CTA */}
              {!isMobile && (
                <div className="flex items-center justify-between gap-3 border-t border-[#ECEAE3] pt-4">
                  <span className="text-[11.5px] text-[#78756E]">
                    进入后所有参数仍可随时拖动微调，并随使用记录越用越准。
                  </span>
                  <button
                    type="button"
                    onClick={handleFinish}
                    className="inline-flex h-[42px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-[5px] border border-[#DF4300] bg-[#FF4D00] px-6 text-[13.5px] font-semibold whitespace-nowrap text-white transition hover:bg-[#E84600] active:translate-y-px"
                  >
                    <span>生成我的专属控制台</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </section>
          </div>

          {/* Mobile Sticky Thumb-Zone Bottom CTA Bar (auto-enabled by UA detection) */}
          {isMobile && (
            <div
              className="fixed right-0 bottom-0 left-0 z-30 border-t border-[#E5E3DB] bg-[#FAF9F6]/96 px-4 pt-3 backdrop-blur-md"
              style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
            >
              <div className="mx-auto flex max-w-[640px] items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] text-[#78756E]">专属咖啡安全线</div>
                  <div className="text-[15px] font-semibold text-[#FF4D00] tabular-nums">
                    {formatHourClock(cutoffHour)} · {chrono.short}/{metab.short}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleFinish}
                  className="inline-flex h-[44px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[5px] border border-[#DF4300] bg-[#FF4D00] px-5 text-[13.5px] font-semibold whitespace-nowrap text-white transition active:translate-y-px"
                >
                  <span>进入专属控制台</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </main>
      )}
    </div>
  );
}
