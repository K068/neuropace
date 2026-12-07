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
import { ScienceBadge } from '../../components/shared/ScienceBadge';
import type { NeuroPaceStore } from '../../state/useNeuroPaceStore';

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

  // 5-trial PVT
  const [trialPhase, setTrialPhase] = useState<TrialPhase>('idle');
  const [rtList, setRtList] = useState<number[]>([]);
  const [falseStartHint, setFalseStartHint] = useState('');
  const stimTimeRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Optional local edge camera
  const [camEnabled, setCamEnabled] = useState(false);
  const [camStatus, setCamStatus] = useState('默认关闭 · 零摄像头/离线亦可精确测定');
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
      setFalseStartHint('抢跑啦！等橙红色靶标亮起后再点击');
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
      setCamStatus('已关闭端侧眼部辅助');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamStatus('当前环境不支持摄像头 API，不影响 15s PVT 测定');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 160, height: 120, facingMode: 'user' },
        audio: false,
      });
      streamRef.current = stream;
      setCamEnabled(true);
      setCamStatus('端侧本地运算中 · 画面绝不上传云端');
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
      setCamStatus('未授予摄像头权限或无镜头，已切回纯触控 PVT 模式');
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

  return (
    <div className="space-y-3.5 p-3.5">
      <section className="np-glass-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[10px] font-bold text-[#FF4D00]">PVT.15S</span>
              <ScienceBadge refKey="vandongen" compact />
              <ScienceBadge refKey="ekf_s1" compact />
            </div>
            <h3 className="mt-0.5 text-[14.5px] font-bold text-[#161615]">
              ⚡ 15 秒真实脑力与疲劳盲区听诊舱
            </h3>
          </div>
        </div>

        {/* 3-Step Tabs */}
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { id: 1 as const, label: '01 主观+锚点' },
            { id: 2 as const, label: '02 15s PVT 实测' },
            { id: 3 as const, label: '03 盲区+EKF收敛' },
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
              <strong className="text-[#161615]">你觉得自己此刻清醒吗？（主观自评）</strong>
              <span className="font-mono text-[11px] font-bold text-[#254EDB]">
                KSS {subjectiveKss.toFixed(1)}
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
              零穿戴行为锚点分流（可选：自动判别慢代谢 vs 生物钟偏晚）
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
                    <div className="mt-0.5 text-[10px] text-[#6E6C66]">{item.targetDescription}</div>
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
            进入 15 秒毫秒实测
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
                  ? '端侧眼部感知开启中'
                  : '开启端侧摄像头眼部疲劳辅助感知（纯本地不上传）'}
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
                  <span className="font-mono font-semibold text-[#1F7A5C]">
                    眨眼 {blinkCount} · 闭合度 {droopScore}%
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
                <div className="text-[14px] font-bold">点击开始 5 轮毫秒反应测试</div>
                <div className="mt-1 text-[11px] text-[#6E6C66]">
                  随机 1.5s–3.5s 亮起橙红信号，看到瞬间立刻点击
                </div>
              </>
            )}
            {trialPhase === 'waiting' && (
              <>
                <div className="font-mono text-[11.5px] text-[#A8A59B]">
                  TRIAL {rtList.length + 1} / 5 · HOLD STEADY
                </div>
                <div className="mt-1 text-[16px] font-bold">紧盯屏幕 · 等待信号亮起...</div>
                {falseStartHint && (
                  <div className="mt-1 text-[11px] text-[#FF7A45]">{falseStartHint}</div>
                )}
              </>
            )}
            {trialPhase === 'ready' && (
              <>
                <div className="font-mono text-[13px] font-bold">NOW · TAP!</div>
                <div className="mt-1 text-[22px] font-bold">立刻点击！</div>
              </>
            )}
            {trialPhase === 'done' && (
              <>
                <CheckCircle2 className="mb-1 h-6 w-6 text-[#1F7A5C]" />
                <div className="text-[14px] font-bold">
                  实测完成 · 均反应时 {pvtSummary.meanRtMs} ms (Lapses: {pvtSummary.lapses})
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
                  className={`rounded-xl px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums ${
                    val === undefined
                      ? 'bg-black/[0.05] text-[#8C8980]'
                      : isLapse
                        ? 'bg-[#FF4D00]/15 text-[#FF4D00]'
                        : 'bg-[#254EDB]/12 text-[#254EDB]'
                  }`}
                >
                  {val !== undefined ? `${val}ms` : `#${idx + 1} --`}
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
                一键载入「硬扛盲区」样本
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
                清醒样本
              </button>
            </div>

            <button
              type="button"
              disabled={rtList.length === 0}
              onClick={() => setStep(3)}
              className="np-press rounded-xl bg-[#161615] px-4 py-2 text-[11.5px] font-bold text-[#FAF9F6] disabled:opacity-45"
            >
              查看盲区抓包 →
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
                  ? '抓包成功：Van Dongen 隐性疲劳盲区'
                  : '主客观体感一致 · 状态校验通过'}
              </span>
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed text-[#4F4E49]">{blindSpot.message}</p>

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="np-subcard p-2.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#6E6C66]">主观自评清醒感</span>
                  <strong className="tabular-nums">KSS {blindSpot.subjectiveKss}</strong>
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
                  <span className="text-[#6E6C66]">客观 PVT 算力</span>
                  <strong
                    className="tabular-nums"
                    style={{ color: blindSpot.isBlindSpot ? '#FF4D00' : '#1F7A5C' }}
                  >
                    {pvtSummary.objectiveAlertnessPct}% ({pvtSummary.meanRtMs}ms)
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
                端侧眼部辅助：眨眼 {blinkCount} 次 · 眼睑闭合趋势 {droopScore}%
              </div>
            )}
          </div>

          <div className="np-subcard space-y-2 p-3.5">
            <div className="flex items-center justify-between text-[11.5px]">
              <span className="font-mono font-semibold text-[#6E6C66]">
                5×5 JOSEPH EKF 置信收敛
              </span>
              <span className="font-mono font-bold text-[#254EDB] tabular-nums">
                {commitResult
                  ? `±${commitResult.beforeBand}% → ±${commitResult.afterBand}%`
                  : `成熟度 ${input.memoryStore.maturityScore.toFixed(0)}%`}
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
                ✅ 已写入节律记忆（成熟度 {commitResult.beforeMaturity.toFixed(0)}% →{' '}
                {commitResult.afterMaturity.toFixed(0)}%
                {commitResult.anchorResult ? ` · ${commitResult.anchorResult.deltaSummary}` : ''}）
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleCommit}
            className="np-press w-full rounded-xl bg-[#254EDB] py-2.5 text-[12.5px] font-bold text-white"
          >
            {commitResult ? '再次巩固写入个人节律记忆' : '写入个人节律记忆（触发 EKF 实时收敛）'}
          </button>
        </section>
      )}
    </div>
  );
}
