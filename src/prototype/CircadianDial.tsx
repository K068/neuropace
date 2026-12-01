import { type ResolvedCoffeeEvent, formatHourClock } from './mockData';

interface CircadianDialProps {
  phi: number;
  halfLife: number;
  sleepStartHour: number;
  sleepHours: number;
  dayCoffees: ResolvedCoffeeEvent[];
  cutoffHour: number;
  isLateCoffee: boolean;
  size?: number;
}

function polar(cx: number, cy: number, r: number, hour24: number): [number, number] {
  const angle = ((hour24 / 24) * 360 - 90) * (Math.PI / 180);
  return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
}

function arcPath(cx: number, cy: number, r: number, startH: number, endH: number): string {
  let span = (((endH - startH) % 24) + 24) % 24;
  if (span < 0.1) span = 0.1;
  const [x1, y1] = polar(cx, cy, r, startH);
  const [x2, y2] = polar(cx, cy, r, startH + span);
  const large = span > 12 ? 1 : 0;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

function sectorPath(
  cx: number,
  cy: number,
  rIn: number,
  rOut: number,
  startH: number,
  spanH: number
): string {
  const span = Math.max(0.2, Math.min(14, spanH));
  const [ox1, oy1] = polar(cx, cy, rOut, startH);
  const [ox2, oy2] = polar(cx, cy, rOut, startH + span);
  const [ix2, iy2] = polar(cx, cy, rIn, startH + span);
  const [ix1, iy1] = polar(cx, cy, rIn, startH);
  const large = span > 12 ? 1 : 0;
  return `M ${ox1.toFixed(1)} ${oy1.toFixed(1)} A ${rOut} ${rOut} 0 ${large} 1 ${ox2.toFixed(1)} ${oy2.toFixed(1)} L ${ix2.toFixed(1)} ${iy2.toFixed(1)} A ${rIn} ${rIn} 0 ${large} 0 ${ix1.toFixed(1)} ${iy1.toFixed(1)} Z`;
}

export function CircadianDial({
  phi,
  halfLife,
  sleepStartHour,
  sleepHours,
  dayCoffees,
  cutoffHour,
  isLateCoffee,
  size = 198,
}: CircadianDialProps) {
  const cx = 122;
  const cy = 122;
  const sleepStart = ((sleepStartHour % 24) + 24) % 24;
  const sleepEnd = (sleepStart + sleepHours) % 24;
  const peakStart = (phi + 4.8) % 24;
  const peakEnd = (peakStart + 4.5) % 24;

  const [px1, py1] = polar(cx, cy, 94, cutoffHour);
  const [px2, py2] = polar(cx, cy, 72, cutoffHour);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 244 244"
      aria-label="24小时作息节律表盘"
      className="mx-auto block"
    >
      <circle cx={cx} cy={cy} r={102} fill="#F4F3EE" stroke="#DFDDD4" strokeWidth={1} />
      <circle cx={cx} cy={cy} r={88} fill="none" stroke="#E5E3DA" strokeWidth={1} />
      <circle cx={cx} cy={cy} r={66} fill="#FAF9F6" stroke="#E5E3DA" strokeWidth={1} />

      {Array.from({ length: 72 }).map((_, i) => {
        const hr = i / 3;
        const isCard = i % 18 === 0;
        const isHr = i % 3 === 0;
        const r1 = isCard ? 93 : isHr ? 96 : 99;
        const [x1, y1] = polar(cx, cy, r1, hr);
        const [x2, y2] = polar(cx, cy, 102, hr);
        return (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={isCard ? '#161615' : isHr ? '#8c8980' : '#ccc9be'}
            strokeWidth={isCard ? 1.4 : 0.9}
          />
        );
      })}

      {[
        { hr: 0, l: '00' },
        { hr: 6, l: '06' },
        { hr: 12, l: '12' },
        { hr: 18, l: '18' },
      ].map((m) => {
        const [tx, ty] = polar(cx, cy, 113, m.hr);
        return (
          <text
            key={m.l}
            x={tx}
            y={ty + 3.5}
            textAnchor="middle"
            fill="#6e6c66"
            fontSize={10}
            fontWeight={600}
            className="tabular-nums"
          >
            {m.l}
          </text>
        );
      })}

      {dayCoffees.map((ev) => {
        const [mx, my] = polar(cx, cy, 77, ev.hour);
        const tailSpan = Math.max(2.0, Math.min(9.5, halfLife * 1.2 * (ev.doseMg / 160)));
        return (
          <g key={ev.id}>
            <path
              d={sectorPath(cx, cy, 67, 87, ev.hour, tailSpan)}
              fill={`rgba(255, 77, 0, ${ev.isLate ? '0.22' : '0.12'})`}
            />
            <circle cx={mx} cy={my} r={3.4} fill="#FF4D00" stroke="#FAF9F6" strokeWidth={1.2} />
          </g>
        );
      })}

      <path
        d={arcPath(cx, cy, 88, sleepStart, sleepEnd)}
        fill="none"
        stroke={isLateCoffee ? '#FF4D00' : '#161615'}
        strokeWidth={6.5}
      />

      <path
        d={arcPath(cx, cy, 77, peakStart, peakEnd)}
        fill="none"
        stroke="#254EDB"
        strokeWidth={5}
      />

      <line
        x1={px1}
        y1={py1}
        x2={px2}
        y2={py2}
        stroke="#FF4D00"
        strokeWidth={1.6}
        strokeDasharray="2 2"
      />
      <circle cx={px1} cy={py1} r={3} fill="#FF4D00" />

      <text x={cx} y={cy - 14} textAnchor="middle" fill="#8c8980" fontSize={9.5}>
        黄金深睡中点
      </text>
      <text
        x={cx}
        y={cy + 7}
        textAnchor="middle"
        fill="#161615"
        fontSize={21}
        fontWeight={600}
        className="tabular-nums"
      >
        {formatHourClock(phi)}
      </text>
      <rect
        x={cx - 34}
        y={cy + 16}
        width={68}
        height={17}
        rx={3}
        fill={isLateCoffee ? 'rgba(255,77,0,0.12)' : 'rgba(31,122,92,0.12)'}
      />
      <text
        x={cx}
        y={cy + 28}
        textAnchor="middle"
        fill={isLateCoffee ? '#FF4D00' : '#1F7A5C'}
        fontSize={10}
        fontWeight={600}
      >
        {isLateCoffee ? '咖啡偏晚' : '节律同步'}
      </text>
    </svg>
  );
}
