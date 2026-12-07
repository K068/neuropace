import { Activity, AlertTriangle, Camera, CameraOff, CheckCircle2, Sparkles, Zap } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BEHAVIORAL_ANCHOR_CATALOG,
  type BehavioralAnchorKind,
  type BehavioralCalibrationOutput,
  type BlindSpotAlert,
  PVT_PRESET_ALERT,
  PVT_PRESET_BLINDSPOT,
  type PvtSummary,
  detectFatigueBlindSpot,
  evaluatePvtTrials,
} from '../../../core';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';
import { sanitizeUiText } from '../../utils/plainCopy';

const SUBJ_LEVELS = [
  { label: '很清醒', kss: 2.0 },
  { label: '状态稳', kss: 3.5 },
  { label: '有点累', kss: 5.0 },
  { label: '比较困', kss: 6.8 },
  { label: '非常困', kss: 8.5 },
];

type TrialPhase = 'idle' | 'waiting' | 'ready' | 'done';

interface CommitState {
  beforeBand: number;
  afterBand: number;
  beforeMaturity: number;
  afterMaturity: number;
  pvtSummary: PvtSummary;
  blindSpot: BlindSpotAlert;
  anchorResult: BehavioralCalibrationOutput | null;
}

interface PvtLabScreenProps {
  store: NeuroPaceStore;
}

export function PvtLabScreen({ store }: PvtLabScreenProps) {
  const { input } = store;
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [subjectiveKss, setSubjectiveKss] = useState(3.5);
  const [selectedAnchor, setSelectedAnchor] = useState<BehavioralAnchorKind | null>(
    'sleep_onset_over_30m'
  );

  // 5 次反应力测试
  const [trialPhase, setTrialPhase] = useState<TrialPhase>('idle');
  const [rtList, setRtList] = useState<number[]>([]);
  const [falseStartHint, setFalseStartHint] = useState('');
  const stimTimeRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 可选本地前置镜头辅助
  const [camEnabled, setCamEnabled] = useState(false);
  const [camStatus, setCamStatus] = useState('默认关闭 · 不用摄像头也能准确测试');
  const [blinkCount, setBlinkCount] = useState(0);
  const [droopScore, setDroopScore] = useState(18);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafCamRef = useRef<number | null>(null);

  const [commitResult, setCommitResult] = useState<CommitState | null>(null);

  const stopCamera = () => {
    if (rafCamRef.current !== null) {
      cancelAnimationFrame(rafCamRef.current);
      rafCamRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCamEnabled(false);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      stopCamera();
    };
  }, []);

  const scheduleNextStimulus = (doneCount: number) => {
    if (doneCount >= 5) {
      setTrialPhase('done');
      return;
    }
    setTrialPhase('waiting');
    setFalseStartHint('');
    const delayMs = 1500 + Math.round(Math.random() * 1900);
    timerRef.current = setTimeout(() => {
      stimTimeRef.current = performance.now();
      setTrialPhase('ready');
    }, delayMs);
  };

  const handleStartPvt = () => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    setRtList([]);
    setCommitResult(null);
    scheduleNextStimulus(0);
  };

  const handlePadTap = () => {
    if (trialPhase === 'idle') {
      handleStartPvt();
      return;
    }
    if (trialPhase === 'waiting') {
      setFalseStartHint('点太早啦！等屏幕变成橙红色后再点');
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      scheduleNextStimulus(rtList.length);
      return;
    }
    if (trialPhase === 'ready') {
      const rt = Math.round(performance.now() - stimTimeRef.current);
      const next = [...rtList, Math.max(145, Math.min(1400, rt))];
      setRtList(next);
      scheduleNextStimulus(next.length);
    }
  };

  const toggleCamera = async () => {
    if (camEnabled) {
      stopCamera();
      setCamStatus('已关闭镜头辅助');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamStatus('当前环境不支持摄像头，直接触控测试即可');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 160, height: 120, facingMode: 'user' },
        audio: false,
      });
      streamRef.current = stream;
      setCamEnabled(true);
      setCamStatus('仅本地识别眨眼 · 画面不会上传');
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        void videoRef.current.play();
      }
      const canvas = document.createElement('canvas');
      canvas.width = 48;
      canvas.height = 36;
      const ctx = canvas.getContext('2d');
      let prevLuma = 0;
      let cooldown = 0;
      const loop = () => {
        if (!streamRef.current || !videoRef.current || !ctx) return;
        if (videoRef.current.readyState >= 2) {
          ctx.drawImage(videoRef.current, 0, 0, 48, 36);
          const data = ctx.getImageData(12, 8, 24, 14).data;
          let sum = 0;
          for (let i = 0; i < data.length; i += 4) {
            sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          }
          const avg = sum / (data.length / 4);
          if (prevLuma > 0 && cooldown <= 0 && Math.abs(avg - prevLuma) > 5.5) {
            setBlinkCount((c) => c + 1);
            setDroopScore((d) => Math.min(92, Math.max(12, Math.round(d * 0.8 + 26))));
            cooldown = 18;
          } else {
            cooldown = Math.max(0, cooldown - 1);
          }
          prevLuma = avg;
        }
        rafCamRef.current = requestAnimationFrame(loop);
      };
      rafCamRef.current = requestAnimationFrame(loop);
    } catch {
      setCamStatus('未开启摄像头权限，已切换为触控测试');
      setCamEnabled(false);
    }
  };

  const effectiveTrials = rtList.length > 0 ? rtList : PVT_PRESET_BLINDSPOT;
  const pvtSummary = useMemo(() => evaluatePvtTrials(effectiveTrials), [effectiveTrials]);
  const blindSpot = useMemo(
    () => detectFatigueBlindSpot(subjectiveKss, pvtSummary.equivalentKss),
    [subjectiveKss, pvtSummary.equivalentKss]
  );

  const handleCommit = () => {
    const res = store.recordPvtCalibration(effectiveTrials, subjectiveKss, selectedAnchor);
    setCommitResult(res);
  };

  const selectedLevelLabel =
    SUBJ_LEVELS.find((lv) => Math.abs(subjectiveKss - lv.kss) < 0.2)?.label ?? '中等';

  return (
    <div className="space-y-3.5 p-3.5">
      <section className="np-glass-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold text-[#FF4D00]">15 秒反应力测试</span>
            <h3 className="mt-0.5 text-[14.5px] font-bold text-[#161615]">
              测测你是不是“以为自己不困，其实已经累了”
            </h3>
          </div>
        </div>

        {/* 3-Step Tabs */}
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { id: 1 as const, label: '1. 选当前感觉' },
            { id: 2 as const, label: '2. 15 秒测反应' },
            { id: 3 as const, label: '3. 查看结果' },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStep(s.id)}
              className={`np-press rounded-xl py-2 text-[11px] font-bold ${
                step === s.id
                  ? 'bg-[#161615] text-[#FAF9F6]'
                  : 'bg-white/75 text-[#6E6C66]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </section>

      {step === 1 && (
        <section className="np-glass-card space-y-3.5 p-4">
          <div>
            <div className="mb-2 flex items-center justify-between text-[12.5px]">
              <strong className="text-[#161615]">现在感觉有多困？</strong>
              <span className="text-[11.5px] font-bold text-[#254EDB]">
                自评：{selectedLevelLabel}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {SUBJ_LEVELS.map((lv) => (
                <button
                  key={lv.label}
                  type="button"
                  onClick={() => setSubjectiveKss(lv.kss)}
                  className={`np-press rounded-xl border py-2 text-[11px] font-semibold ${
                    Math.abs(subjectiveKss - lv.kss) < 0.2
                      ? 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                      : 'border-black/[0.08] bg-white/80 text-[#4F4E49]'
                  }`}
                >
                  {lv.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 text-[12px] font-bold text-[#161615]">
              最近有这些情况吗？（可选，帮系统更懂你的作息）
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {BEHAVIORAL_ANCHOR_CATALOG.slice(0, 4).map((item) => {
                const active = selectedAnchor === item.kind;
                return (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => setSelectedAnchor(active ? null : item.kind)}
                    className={`np-press np-subcard p-2.5 text-left ${
                      active ? 'border-[#254EDB] bg-[#254EDB]/[0.08]' : ''
                    }`}
                  >
                    <div className="text-[11.5px] font-bold text-[#161615]">{item.question}</div>
                    <div className="mt-0.5 text-[10px] text-[#6E6C66]">
                      {sanitizeUiText(item.targetDescription)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setStep(2)}
            className="np-press inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#FF4D00] py-2.5 text-[12.5px] font-bold text-white"
          >
            <Zap className="h-4 w-4" />
            开始 15 秒反应测试
          </button>
        </section>
      )}

      {step === 2 && (
        <section className="np-glass-card space-y-3 p-4">
          <div className="np-subcard flex flex-wrap items-center justify-between gap-2 p-2.5">
            <button
              type="button"
              onClick={() => void toggleCamera()}
              className={`np-press inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-semibold ${
                camEnabled
                  ? 'bg-[#1F7A5C] text-white'
                  : 'border border-black/[0.08] bg-white text-[#161615]'
              }`}
            >
              {camEnabled ? <Camera className="h-3.5 w-3.5" /> : <CameraOff className="h-3.5 w-3.5" />}
              <span>
                {camEnabled
                  ? '镜头辅助已开启（仅本地识别）'
                  : '开启前置镜头看眨眼频率（可选，不上传）'}
              </span>
            </button>
            <div className="flex items-center gap-2 text-[10.5px] text-[#6E6C66] tabular-nums">
              {camEnabled ? (
                <>
                  <video
                    ref={videoRef}
                    muted
                    playsInline
                    className="h-7 w-9 rounded-lg object-cover"
                  />
                  <span className="font-semibold text-[#1F7A5C]">
                    眨眼 {blinkCount} 次 · 疲惫度 {droopScore}%
                  </span>
                </>
              ) : (
                <span>{camStatus}</span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handlePadTap}
            className={`np-press flex h-[172px] w-full flex-col items-center justify-center rounded-2xl border-2 px-4 text-center transition select-none ${
              trialPhase === 'ready'
                ? 'border-[#FF4D00] bg-[#FF4D00] text-white'
                : trialPhase === 'waiting'
                  ? 'border-[#161615] bg-[#161615] text-[#FAF9F6]'
                  : trialPhase === 'done'
                    ? 'border-[#1F7A5C] bg-[#1F7A5C]/12 text-[#161615]'
                    : 'border-black/[0.1] bg-white/85 text-[#161615]'
            }`}
          >
            {trialPhase === 'idle' && (
              <>
                <Activity className="mb-1.5 h-6 w-6 text-[#254EDB]" />
                <div className="text-[14px] font-bold">点击开始 5 次反应速度测试</div>
                <div className="mt-1 text-[11px] text-[#6E6C66]">
                  1.5 到 3.5 秒内会变橙红色，看到马上点击
                </div>
              </>
            )}
            {trialPhase === 'waiting' && (
              <>
                <div className="text-[11.5px] text-[#A8A59B] tabular-nums">
                  第 {rtList.length + 1} / 5 次 · 请保持专注
                </div>
                <div className="mt-1 text-[16px] font-bold">盯着屏幕 · 变色马上点...</div>
                {falseStartHint && (
                  <div className="mt-1 text-[11px] text-[#FF7A45]">{falseStartHint}</div>
                )}
              </>
            )}
            {trialPhase === 'ready' && (
              <>
                <div className="text-[13px] font-bold">就是现在！</div>
                <div className="mt-1 text-[22px] font-bold">快点击！</div>
              </>
            )}
            {trialPhase === 'done' && (
              <>
                <CheckCircle2 className="mb-1 h-6 w-6 text-[#1F7A5C]" />
                <div className="text-[14px] font-bold">
                  测试完成 · 平均反应 {pvtSummary.meanRtMs} 毫秒（走神 {pvtSummary.lapses} 次）
                </div>
              </>
            )}
          </button>

          <div className="flex flex-wrap gap-1.5">
            {[0, 1, 2, 3, 4].map((idx) => {
              const val = rtList[idx];
              const isLapse = val !== undefined && val > 500;
              return (
                <span
                  key={idx}
                  className={`rounded-xl px-2.5 py-1 text-[11px] font-semibold tabular-nums ${
                    val === undefined
                      ? 'bg-black/[0.05] text-[#8C8980]'
                      : isLapse
                        ? 'bg-[#FF4D00]/15 text-[#FF4D00]'
                        : 'bg-[#254EDB]/12 text-[#254EDB]'
                  }`}
                >
                  {val !== undefined ? `${val} 毫秒` : `第 ${idx + 1} 次 --`}
                </span>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (timerRef.current !== null) clearTimeout(timerRef.current);
                  setRtList(PVT_PRESET_BLINDSPOT);
                  setTrialPhase('done');
                  setStep(3);
                }}
                className="np-press inline-flex items-center gap-1 rounded-xl bg-[#FF4D00]/12 px-3 py-1.5 text-[11px] font-bold text-[#FF4D00]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                体验：嘴上不困但反应变慢
              </button>
              <button
                type="button"
                onClick={() => {
                  if (timerRef.current !== null) clearTimeout(timerRef.current);
                  setRtList(PVT_PRESET_ALERT);
                  setTrialPhase('done');
                  setStep(3);
                }}
                className="np-press rounded-xl border border-black/[0.08] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#585650]"
              >
                体验：精力充沛状态
              </button>
            </div>

            <button
              type="button"
              disabled={rtList.length === 0}
              onClick={() => setStep(3)}
              className="np-press rounded-xl bg-[#161615] px-4 py-2 text-[11.5px] font-bold text-[#FAF9F6] disabled:opacity-45"
            >
              查看测试结果
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="np-glass-card space-y-3.5 p-4">
          <div
            className={`rounded-2xl border p-3.5 ${
              blindSpot.isBlindSpot
                ? 'border-[#FF4D00]/40 bg-[#FF4D00]/[0.08]'
                : 'border-[#1F7A5C]/35 bg-[#1F7A5C]/[0.08]'
            }`}
          >
            <div className="flex items-center gap-2 text-[13.5px] font-bold text-[#161615]">
              {blindSpot.isBlindSpot ? (
                <AlertTriangle className="h-4 w-4 text-[#FF4D00]" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-[#1F7A5C]" />
              )}
              <span>
                {blindSpot.isBlindSpot
                  ? '发现隐性疲劳：身体比你感觉的更累'
                  : '感觉与状态一致，大脑反应正常'}
              </span>
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-[#4F4E49]">
              {sanitizeUiText(blindSpot.message)}
            </p>

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="np-subcard p-2.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#6E6C66]">自己觉得有多清醒</span>
                  <strong className="tabular-nums">{selectedLevelLabel}</strong>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/[0.08]">
                  <div
                    className="h-full rounded-full bg-[#254EDB]"
                    style={{ width: `${Math.max(12, ((9.2 - blindSpot.subjectiveKss) / 8.2) * 100)}%` }}
                  />
                </div>
              </div>
              <div className="np-subcard p-2.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#6E6C66]">实测反应精力</span>
                  <strong
                    className="tabular-nums"
                    style={{ color: blindSpot.isBlindSpot ? '#FF4D00' : '#1F7A5C' }}
                  >
                    {pvtSummary.objectiveAlertnessPct}% ({pvtSummary.meanRtMs} 毫秒)
                  </strong>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/[0.08]">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${pvtSummary.objectiveAlertnessPct}%`,
                      backgroundColor: blindSpot.isBlindSpot ? '#FF4D00' : '#1F7A5C',
                    }}
                  />
                </div>
              </div>
            </div>
            {camEnabled && (
              <div className="mt-2 text-[11px] font-medium text-[#1F7A5C] tabular-nums">
                镜头辅助记录：眨眼 {blinkCount} 次 · 疲惫度 {droopScore}%
              </div>
            )}
          </div>

          <div className="np-subcard space-y-2 p-3.5">
            <div className="flex items-center justify-between text-[11.5px]">
              <span className="font-semibold text-[#6E6C66]">预测准确度更新</span>
              <span className="font-bold text-[#254EDB] tabular-nums">
                {commitResult
                  ? `误差范围从约 ${commitResult.beforeBand}% 缩小到约 ${commitResult.afterBand}%`
                  : `当前了解程度 ${input.memoryStore.maturityScore.toFixed(0)}%`}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-black/[0.08]">
              <div
                className="h-full rounded-full bg-[#254EDB] transition-all duration-700"
                style={{
                  width: `${commitResult ? commitResult.afterMaturity : input.memoryStore.maturityScore}%`,
                }}
              />
            </div>
            {commitResult && (
              <div className="text-[11.5px] font-semibold text-[#1F7A5C]">
                已记住这次测试结果（了解程度从 {commitResult.beforeMaturity.toFixed(0)}% 提升到{' '}
                {commitResult.afterMaturity.toFixed(0)}%
                {commitResult.anchorResult ? ` · ${sanitizeUiText(commitResult.anchorResult.deltaSummary)}` : ''}）
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleCommit}
            className="np-press w-full rounded-xl bg-[#254EDB] py-2.5 text-[12.5px] font-bold text-white"
          >
            {commitResult ? '再次保存测试结果' : '保存结果，让精力预测更准'}
          </button>
        </section>
      )}
    </div>
  );
}
