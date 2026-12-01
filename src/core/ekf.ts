/**
 * 圆周时钟算术 S^1 与 5×5 全协方差扩展卡尔曼滤波器 (Joseph 稳定形式)
 * 状态向量 θ = [phi (h), halfLife (h), tauD (h), drainRate, sensitivity]
 */

export type Theta5 = [number, number, number, number, number];

export function wrap24(hour: number): number {
  const m = hour % 24;
  return m < 0 ? m + 24 : m;
}

/**
 * 计算圆周时间差 a - b ∈ (-12, 12] 小时，消除跨午夜 23:50 <-> 00:10 边界跳变
 */
export function circularDiffHours(a: number, b: number): number {
  let d = wrap24(a) - wrap24(b);
  if (d > 12) d -= 24;
  if (d <= -12) d += 24;
  return d;
}

export function circularMeanHours(hours: number[]): number {
  if (hours.length === 0) return 0;
  let sinSum = 0;
  let cosSum = 0;
  for (let i = 0; i < hours.length; i++) {
    const rad = (wrap24(hours[i]) / 24) * 2 * Math.PI;
    sinSum += Math.sin(rad);
    cosSum += Math.cos(rad);
  }
  const angle = Math.atan2(sinSum / hours.length, cosSum / hours.length);
  return wrap24((angle * 24) / (2 * Math.PI));
}

export function createDiagCov5(sigmas: Theta5): number[] {
  const cov = new Array<number>(25).fill(0);
  for (let i = 0; i < 5; i++) {
    cov[i * 5 + i] = sigmas[i] * sigmas[i];
  }
  return cov;
}

export function extractSigmas5(cov: number[]): Theta5 {
  return [
    Math.sqrt(Math.max(1e-6, cov[0])),
    Math.sqrt(Math.max(1e-6, cov[6])),
    Math.sqrt(Math.max(1e-6, cov[12])),
    Math.sqrt(Math.max(1e-6, cov[18])),
    Math.sqrt(Math.max(1e-6, cov[24])),
  ];
}

export function ekfPredict5(
  cov: number[],
  qDiagPerDay: Theta5,
  dtDays: number
): number[] {
  const next = cov.slice();
  const safeDt = Math.max(0, dtDays);
  for (let i = 0; i < 5; i++) {
    next[i * 5 + i] += qDiagPerDay[i] * safeDt;
  }
  return next;
}

/**
 * 标量观测的 5×5 Joseph 稳定形式 EKF 更新:
 * P^+ = (I - K J) P (I - K J)^T + K R_obs K^T
 * 严格保持矩阵对称性与正定性，同时自然建立参数间交叉协方差
 */
export function ekfUpdateScalar5(
  theta: Theta5,
  cov: number[],
  jacobian: Theta5,
  innovation: number,
  rObs: number,
  circularIdx0 = true
): { theta: Theta5; cov: number[]; gain: Theta5 } {
  // P * J^T
  const pj = new Array<number>(5).fill(0);
  for (let i = 0; i < 5; i++) {
    let s = 0;
    for (let j = 0; j < 5; j++) {
      s += cov[i * 5 + j] * jacobian[j];
    }
    pj[i] = s;
  }

  // S = J * P * J^T + R_obs
  let sInnov = Math.max(1e-6, rObs);
  for (let i = 0; i < 5; i++) {
    sInnov += jacobian[i] * pj[i];
  }

  const gain: Theta5 = [
    pj[0] / sInnov,
    pj[1] / sInnov,
    pj[2] / sInnov,
    pj[3] / sInnov,
    pj[4] / sInnov,
  ];

  const nextTheta: Theta5 = [
    circularIdx0 ? wrap24(theta[0] + gain[0] * innovation) : theta[0] + gain[0] * innovation,
    theta[1] + gain[1] * innovation,
    theta[2] + gain[2] * innovation,
    theta[3] + gain[3] * innovation,
    theta[4] + gain[4] * innovation,
  ];

  // A = I - K * J
  const a = new Array<number>(25).fill(0);
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      a[i * 5 + j] = (i === j ? 1 : 0) - gain[i] * jacobian[j];
    }
  }

  // AP = A * P
  const ap = new Array<number>(25).fill(0);
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      let s = 0;
      for (let k = 0; k < 5; k++) {
        s += a[i * 5 + k] * cov[k * 5 + j];
      }
      ap[i * 5 + j] = s;
    }
  }

  // P^+ = AP * A^T + K * R_obs * K^T (symmetrized)
  const rawPost = new Array<number>(25).fill(0);
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      let s = gain[i] * rObs * gain[j];
      for (let k = 0; k < 5; k++) {
        s += ap[i * 5 + k] * a[j * 5 + k];
      }
      rawPost[i * 5 + j] = s;
    }
  }

  const symPost = new Array<number>(25).fill(0);
  for (let i = 0; i < 5; i++) {
    for (let j = i; j < 5; j++) {
      const avg = 0.5 * (rawPost[i * 5 + j] + rawPost[j * 5 + i]);
      symPost[i * 5 + j] = avg;
      symPost[j * 5 + i] = avg;
    }
    symPost[i * 5 + i] = Math.max(1e-5, symPost[i * 5 + i]);
  }

  return { theta: nextTheta, cov: symPost, gain };
}
