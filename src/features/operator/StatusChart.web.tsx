import { useState } from 'react';
import { Colors } from '@/src/constants/colors';
import { statusSegments } from './statisticsCharts';
import type { StatusChartProps } from './StatusChart';

export function StatusChart({ slices, english }: StatusChartProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const total = slices.reduce((sum, slice) => sum + slice.count, 0);
  const segments = statusSegments(slices);
  const activeSlice = selected ? slices.find((slice) => slice.key === selected) : null;
  const centerValue = activeSlice ? String(activeSlice.count) : String(total);
  const centerLabel = activeSlice ? activeSlice.label : english ? 'Total cases' : 'Tổng số ca';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, color: Colors.textPrimary }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg
          viewBox="0 0 200 200"
          role="img"
          aria-label={english ? 'Case status distribution' : 'Phân bố trạng thái ca'}
          style={{ height: 210, width: '100%', maxWidth: 230 }}
        >
          {!total && <circle cx="100" cy="100" r="80" fill={Colors.surface} />}
          {segments.map((slice) => {
            const d = slice.path;
            const events = {
              onMouseEnter: () => setSelected(slice.key),
              onMouseLeave: () => setSelected(null),
              onFocus: () => setSelected(slice.key),
              onBlur: () => setSelected(null),
              tabIndex: 0,
              fill: slice.color,
              opacity: selected && selected !== slice.key ? 0.35 : 1,
              'aria-label': `${slice.label}: ${slice.count}`,
              style: { cursor: 'pointer', transition: 'opacity 140ms ease' },
            };
            return slice.count === total ? (
              <circle key={slice.key} cx="100" cy="100" r="80" {...events}>
                <title>
                  {slice.label}: {slice.count}
                </title>
              </circle>
            ) : (
              <path key={slice.key} d={d} stroke={Colors.cardBg} strokeWidth="2.5" {...events}>
                <title>
                  {slice.label}: {slice.count}
                </title>
              </path>
            );
          })}
          <circle cx="100" cy="100" r="49" fill={Colors.cardBg} />
          <text x="100" y="98" textAnchor="middle" fontSize="26" fontWeight="800" fill={Colors.primaryDeep}>
            {centerValue}
          </text>
          <text
            x="100"
            y="116"
            textAnchor="middle"
            fontSize="10"
            fontWeight="600"
            fill={Colors.textSecondary}
          >
            {centerLabel.length > 18 ? `${centerLabel.slice(0, 17)}…` : centerLabel}
          </text>
        </svg>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {slices.map((slice) => {
          const share = total ? ((slice.count / total) * 100).toFixed(1) : '0.0';
          return (
            <button
              key={slice.key}
              type="button"
              onMouseEnter={() => setSelected(slice.key)}
              onMouseLeave={() => setSelected(null)}
              onFocus={() => setSelected(slice.key)}
              onBlur={() => setSelected(null)}
              onClick={() => setSelected(selected === slice.key ? null : slice.key)}
              style={{
                font: 'inherit',
                background: selected === slice.key ? Colors.surfaceTint : Colors.surfaceMuted,
                border: `1px solid ${selected === slice.key ? Colors.primary : Colors.border}`,
                padding: '8px 12px',
                borderRadius: 10,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                minHeight: 42,
                cursor: 'pointer',
                color: 'inherit',
                textAlign: 'left',
              }}
            >
              <span
                style={{
                  width: 11,
                  height: 11,
                  borderRadius: 6,
                  background: slice.color,
                  flexShrink: 0,
                }}
              />
              <span style={{ flex: 1, fontSize: 13, fontWeight: 500 }}>{slice.label}</span>
              <strong style={{ fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>{slice.count}</strong>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: Colors.textSecondary,
                  minWidth: 46,
                  textAlign: 'right',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {share}%
              </span>
            </button>
          );
        })}
      </div>
      {!total && (
        <p style={{ margin: 0, fontSize: 13, color: Colors.textSecondary }}>
          {english ? 'No requests in this period.' : 'Chưa có yêu cầu trong khoảng thời gian này.'}
        </p>
      )}
    </div>
  );
}
