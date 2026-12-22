import { useId, useMemo, useRef, useState } from 'react';
import './DashboardCharts.css';

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

const formatCompact = (value) => {
  const number = Number(value) || 0;
  if (Math.abs(number) >= 1_000_000) return `${(number / 1_000_000).toFixed(number >= 10_000_000 ? 0 : 1)}M`;
  if (Math.abs(number) >= 1_000) return `${(number / 1_000).toFixed(number >= 10_000 ? 0 : 1)}k`;
  return `${Math.round(number)}`;
};

/**
 * Tiny inline trend line used inside KPI tiles.
 */
export const Sparkline = ({ values = [], color = '#818cf8', height = 46, width = 136 }) => {
  const gradientId = `spark-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const safeValues = values.length > 1 ? values : [0, 0];
  const max = Math.max(...safeValues, 1);
  const min = Math.min(...safeValues, 0);
  const range = max - min || 1;
  const stepX = width / (safeValues.length - 1);
  const points = safeValues.map((value, index) => {
    const x = index * stepX;
    const y = height - 4 - ((value - min) / range) * (height - 8);
    return { x, y };
  });
  const linePath = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${width},${height} L0,${height} Z`;

  return (
    <svg
      className="vc-sparkline"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label="Trend sparkline"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.32" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradientId})`} />
      <path d={linePath} fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={points[points.length - 1].x} cy={points[points.length - 1].y} r="3" fill={color} />
    </svg>
  );
};

/**
 * Dual (or single) series area chart rendered with pure SVG.
 * series: [{ name, color, values, fill }]
 */
export const TrendChart = ({ labels = [], series = [], valueFormatter = formatCompact, height = 270 }) => {
  const gradientPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const width = 760;
  const padding = { top: 22, right: 20, bottom: 42, left: 80 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const allValues = series.flatMap((item) => item.values || []);
  const maxValue = Math.max(1, ...allValues);
  const ySteps = 4;

  const xFor = (index) => {
    if (labels.length <= 1) return padding.left + innerWidth / 2;
    return padding.left + (index / (labels.length - 1)) * innerWidth;
  };

  const yFor = (value) => padding.top + innerHeight - (Math.max(0, value) / maxValue) * innerHeight;

  const buildPath = (values, closeArea = false) => {
    if (!values.length) return '';
    const line = values
      .map((value, index) => `${index === 0 ? 'M' : 'L'}${xFor(index).toFixed(1)},${yFor(value).toFixed(1)}`)
      .join(' ');
    if (!closeArea) return line;
    return `${line} L${xFor(values.length - 1).toFixed(1)},${padding.top + innerHeight} L${xFor(0).toFixed(1)},${padding.top + innerHeight} Z`;
  };

  return (
    <div className="vc-trend">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="vc-trend-svg"
        role="img"
        aria-label={`${series.map((item) => item.name).join(' and ')} trend chart`}
      >
        <defs>
          {series.map((item, index) => (
            <linearGradient key={item.name} id={`${gradientPrefix}-${index}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={item.color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={item.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>

        {Array.from({ length: ySteps + 1 }).map((_, index) => {
          const value = (maxValue / ySteps) * (ySteps - index);
          const y = padding.top + (innerHeight / ySteps) * index;
          return (
            <g key={`grid-${index}`}>
              <line
                x1={padding.left}
                x2={width - padding.right}
                y1={y}
                y2={y}
                stroke="rgba(148, 163, 184, 0.12)"
                strokeDasharray={index === ySteps ? '0' : '4 7'}
              />
              <text x={padding.left - 12} y={y + 4} textAnchor="end" className="vc-axis-label">
                {valueFormatter(value)}
              </text>
            </g>
          );
        })}

        {labels.map((label, index) => (
          <text
            key={label + index}
            x={xFor(index)}
            y={height - 14}
            textAnchor="middle"
            className="vc-axis-label vc-axis-label-x"
          >
            {label}
          </text>
        ))}

        {series.map((item, index) => {
          const values = item.values || [];
          if (!values.length) return null;
          return (
            <g key={item.name}>
              {item.fill !== false && (
                <path d={buildPath(values, true)} fill={`url(#${gradientPrefix}-${index})`} />
              )}
              <path
                d={buildPath(values)}
                fill="none"
                stroke={item.color}
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={item.dashed ? '5 6' : undefined}
              />
              {values.map((value, pointIndex) => (
                <circle
                  key={`${item.name}-${pointIndex}`}
                  cx={xFor(pointIndex)}
                  cy={yFor(value)}
                  r="3.4"
                  fill="#0b0f19"
                  stroke={item.color}
                  strokeWidth="2"
                >
                  <title>{`${item.name} · ${labels[pointIndex] || ''}: ${valueFormatter(value)}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>

      <div className="vc-trend-legend">
        {series.map((item) => (
          <span key={item.name} className="vc-legend-item">
            <span className="vc-legend-dot" style={{ background: item.color }} />
            {item.name}
          </span>
        ))}
      </div>
    </div>
  );
};

/**
 * Interactive multi-series area/line chart with hover crosshair, live tooltip,
 * and clickable legend toggles. Values come straight from real dashboard data.
 */
export const InteractiveTrendChart = ({
  labels = [],
  series = [],
  valueFormatter = formatCompact,
  height = 300,
}) => {
  const gradientPrefix = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const svgRef = useRef(null);
  const [hiddenNames, setHiddenNames] = useState(() => new Set());
  const [hoverIndex, setHoverIndex] = useState(null);

  const width = 760;
  const padding = { top: 24, right: 22, bottom: 42, left: 86 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const visibleSeries = series.filter((item) => !hiddenNames.has(item.name));
  const activeSeries = visibleSeries.length ? visibleSeries : series;
  const maxValue = Math.max(1, ...activeSeries.flatMap((item) => item.values || []));

  const xFor = (index) => {
    if (labels.length <= 1) return padding.left + innerWidth / 2;
    return padding.left + (index / (labels.length - 1)) * innerWidth;
  };
  const yFor = (value) => padding.top + innerHeight - (Math.max(0, value) / maxValue) * innerHeight;

  const buildSmoothPath = (values, closeArea = false) => {
    if (!values.length) return '';
    const points = values.map((value, index) => ({ x: xFor(index), y: yFor(value) }));
    let line = `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
    for (let index = 1; index < points.length; index += 1) {
      const prev = points[index - 1];
      const next = points[index];
      const midX = (prev.x + next.x) / 2;
      line += ` C${midX.toFixed(1)},${prev.y.toFixed(1)} ${midX.toFixed(1)},${next.y.toFixed(1)} ${next.x.toFixed(1)},${next.y.toFixed(1)}`;
    }
    if (!closeArea) return line;
    return `${line} L${points[points.length - 1].x.toFixed(1)},${padding.top + innerHeight} L${points[0].x.toFixed(1)},${padding.top + innerHeight} Z`;
  };

  const handlePointerMove = (event) => {
    if (!labels.length) return;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || !rect.width) return;
    const xInViewBox = ((event.clientX - rect.left) / rect.width) * width;
    const fraction = (xInViewBox - padding.left) / innerWidth;
    const index = Math.round(clamp(fraction, 0, 1) * (labels.length - 1));
    setHoverIndex(index);
  };

  const toggleSeries = (name) => {
    setHiddenNames((previous) => {
      const next = new Set(previous);
      if (next.has(name)) next.delete(name);
      else if (series.length - next.size > 1) next.add(name);
      return next;
    });
  };

  const tooltip = useMemo(() => {
    if (hoverIndex === null || !labels[hoverIndex]) return null;
    const leftPercent = (xFor(hoverIndex) / width) * 100;
    return {
      label: labels[hoverIndex],
      leftPercent,
      alignRight: leftPercent > 68,
      rows: activeSeries.map((item) => ({
        name: item.name,
        color: item.color,
        value: valueFormatter(item.values?.[hoverIndex] ?? 0),
      })),
    };
  }, [hoverIndex, labels, activeSeries, valueFormatter]);

  return (
    <div className="vc-interactive">
      <div className="vc-interactive-canvas">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="vc-trend-svg vc-interactive-svg"
          role="img"
          aria-label={`${activeSeries.map((item) => item.name).join(' and ')} interactive trend chart`}
          onMouseMove={handlePointerMove}
          onMouseLeave={() => setHoverIndex(null)}
        >
          <defs>
            {activeSeries.map((item, index) => (
              <linearGradient key={item.name} id={`${gradientPrefix}-${index}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={item.color} stopOpacity="0.34" />
                <stop offset="100%" stopColor={item.color} stopOpacity="0.01" />
              </linearGradient>
            ))}
          </defs>

          {Array.from({ length: 5 }).map((_, index) => {
            const value = (maxValue / 4) * (4 - index);
            const y = padding.top + (innerHeight / 4) * index;
            return (
              <g key={`grid-${index}`}>
                <line
                  x1={padding.left}
                  x2={width - padding.right}
                  y1={y}
                  y2={y}
                  stroke="rgba(148, 163, 184, 0.12)"
                  strokeDasharray={index === 4 ? '0' : '4 7'}
                />
                <text x={padding.left - 12} y={y + 4} textAnchor="end" className="vc-axis-label">
                  {valueFormatter(value)}
                </text>
              </g>
            );
          })}

          {labels.map((label, index) => (
            <text
              key={`${label}-${index}`}
              x={xFor(index)}
              y={height - 14}
              textAnchor="middle"
              className={`vc-axis-label vc-axis-label-x ${hoverIndex === index ? 'is-active' : ''}`}
            >
              {label}
            </text>
          ))}

          {activeSeries.map((item, index) => {
            const values = item.values || [];
            if (!values.length) return null;
            return (
              <g key={item.name} className="vc-series-group">
                <path d={buildSmoothPath(values, true)} fill={`url(#${gradientPrefix}-${index})`} />
                <path
                  d={buildSmoothPath(values)}
                  fill="none"
                  stroke={item.color}
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {values.map((value, pointIndex) => (
                  <circle
                    key={`${item.name}-${pointIndex}`}
                    cx={xFor(pointIndex)}
                    cy={yFor(value)}
                    r={hoverIndex === pointIndex ? 5.4 : 3.2}
                    fill="#0b0f19"
                    stroke={item.color}
                    strokeWidth="2.2"
                    className="vc-series-point"
                  >
                    <title>{`${item.name} · ${labels[pointIndex] || ''}: ${valueFormatter(value)}`}</title>
                  </circle>
                ))}
              </g>
            );
          })}

          {hoverIndex !== null && (
            <g className="vc-crosshair">
              <line
                x1={xFor(hoverIndex)}
                x2={xFor(hoverIndex)}
                y1={padding.top}
                y2={padding.top + innerHeight}
                stroke="rgba(226, 232, 240, 0.45)"
                strokeDasharray="4 5"
              />
            </g>
          )}
        </svg>

        {tooltip && (
          <div
            className={`vc-tooltip ${tooltip.alignRight ? 'is-right' : ''}`}
            style={{ left: `${tooltip.leftPercent}%` }}
            role="status"
          >
            <strong>{tooltip.label}</strong>
            {tooltip.rows.map((row) => (
              <div key={row.name} className="vc-tooltip-row">
                <span className="vc-legend-dot" style={{ background: row.color }} />
                <span>{row.name}</span>
                <b>{row.value}</b>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="vc-trend-legend vc-interactive-legend">
        {series.map((item) => {
          const values = item.values || [];
          const first = Number(values[0]) || 0;
          const last = Number(values[values.length - 1]) || 0;
          const growth = first > 0 ? Math.round(((last - first) / first) * 100) : null;
          const hidden = hiddenNames.has(item.name);
          return (
            <button
              key={item.name}
              type="button"
              className={`vc-legend-button ${hidden ? 'is-hidden' : ''}`}
              aria-pressed={!hidden}
              onClick={() => toggleSeries(item.name)}
            >
              <span className="vc-legend-dot" style={{ background: item.color }} />
              {item.name}
              {growth !== null && !hidden && (
                <span className={`vc-growth-badge ${growth >= 0 ? 'is-up' : 'is-down'}`}>
                  {growth >= 0 ? '↑' : '↓'} {Math.abs(growth)}%
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

/**
 * Donut chart built from stacked SVG circles.
 */
export const DonutChart = ({
  data = [],
  centerValue = '',
  centerLabel = '',
  size = 176,
  thickness = 18,
}) => {
  const safeData = data.filter((item) => Number(item.value) > 0);
  const total = safeData.reduce((sum, item) => sum + Number(item.value), 0);
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const segments = safeData.reduce((acc, item) => {
    const fraction = total > 0 ? Number(item.value) / total : 0;
    const dash = fraction * circumference;
    const previousOffset = acc.length ? acc[acc.length - 1].offset + acc[acc.length - 1].dash : 0;
    acc.push({ item, dash, offset: previousOffset });
    return acc;
  }, []);

  return (
    <div className="vc-donut-wrap" style={{ width: size, height: size }}>
      <svg viewBox="0 0 120 120" className="vc-donut-svg" role="img" aria-label={centerLabel || 'Distribution chart'}>
        <circle cx="60" cy="60" r={radius} fill="none" stroke="rgba(148, 163, 184, 0.12)" strokeWidth={thickness} />
        {segments.map(({ item, dash, offset }) => {
          const dashOffset = -offset;
          return (
            <circle
              key={item.label}
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke={item.color}
              strokeWidth={thickness}
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={dashOffset}
              strokeLinecap="butt"
              transform="rotate(-90 60 60)"
              className="vc-donut-segment"
            >
              <title>{`${item.label}: ${item.value}`}</title>
            </circle>
          );
        })}
      </svg>
      <div className="vc-donut-center">
        <strong>{centerValue}</strong>
        <span>{centerLabel}</span>
      </div>
    </div>
  );
};

/**
 * Compact vertical bars for monthly volume.
 */
export const MiniBars = ({ values = [], color = '#6366f1', height = 52, labels = [] }) => {
  const max = Math.max(...values, 1);
  return (
    <div className="vc-minibars" style={{ height }} role="img" aria-label="Volume bars">
      {values.map((value, index) => (
        <span
          key={index}
          className="vc-minibar"
          style={{
            height: `${Math.max(8, (value / max) * 100)}%`,
            background: value > 0 ? `linear-gradient(180deg, ${color}, ${color}66)` : 'rgba(148, 163, 184, 0.14)',
          }}
          title={labels[index] ? `${labels[index]}: ${value}` : `${value}`}
        />
      ))}
    </div>
  );
};

/**
 * Thin horizontal progress meter.
 */
export const ProgressBar = ({ value = 0, max = 100, color = 'linear-gradient(90deg, #6366f1, #8b5cf6)', label, valueLabel }) => {
  const percent = clamp((Number(value) / (Number(max) || 1)) * 100, 0, 100);
  return (
    <div className="vc-progress">
      {(label || valueLabel) && (
        <div className="vc-progress-head">
          <span>{label}</span>
          <span>{valueLabel}</span>
        </div>
      )}
      <div className="vc-progress-track">
        <span className="vc-progress-fill" style={{ width: `${percent}%`, background: color }} />
      </div>
    </div>
  );
};
