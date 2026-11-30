import React, { FC, useState, useMemo, useCallback } from 'react'
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  Legend,
} from 'recharts'
import type { Props as LegendContentProps } from 'recharts/types/component/DefaultLegendContent'
import { Account, BalanceEntry, formatMonth, formatCurrency } from './types'
import { useDateFilter } from '../../hooks/useDateFilter'
import { DateFilterBar } from '../../components/DateFilterBar'
import { useChartColors } from '../../hooks/useChartColors'
import PartialMonthCaption from './components/PartialMonthCaption'
import { monthLabel } from '../../app/calculations'

type ChartType = 'fi-gw' | 'net-worth' | 'assets-liabilities'

interface BalanceChartsProps {
  accounts: Account[]
  balances: BalanceEntry[]
  allMonths: string[]
  balanceMap: Map<string, number>
  omitMonth?: string | null
}

interface ChartDatum {
  month: string
  label: string
  fi: number
  gw: number
  netWorth: number
  assets: number
  liabilities: number
}

type ChartMetricKey = 'fi' | 'gw' | 'netWorth' | 'assets' | 'liabilities'

interface TooltipPayloadItem {
  color?: string
  dataKey?: string | number | ((obj: unknown) => unknown)
  name?: string | number
  value?: unknown
}

const isChartMetricKey = (dataKey: string): dataKey is ChartMetricKey =>
  ['fi', 'gw', 'netWorth', 'assets', 'liabilities'].includes(dataKey)

const CHART_OPTIONS: { key: ChartType; label: string }[] = [
  { key: 'net-worth', label: 'Net Worth' },
  { key: 'fi-gw', label: 'FI vs GW' },
  { key: 'assets-liabilities', label: 'Assets vs Liabilities' },
]
const FI_CHART_COLOR = '#4f46e5'
const GW_CHART_COLOR = '#b45309'

const BalanceCharts: FC<BalanceChartsProps> = ({ accounts, balances: _balances, allMonths, balanceMap, omitMonth }) => {
  const [chartRef, chartColors] = useChartColors()
  const [chartType, setChartType] = useState<ChartType>('net-worth')
  const {
    dateFilter,
    setDateFilter,
    customFrom,
    customTo,
    setCustomFrom,
    setCustomTo,
    filteredMonths: dateFilteredMonths,
  } = useDateFilter(allMonths)
  const filteredMonths = useMemo(
    () => (omitMonth ? dateFilteredMonths.filter(month => month !== omitMonth) : dateFilteredMonths),
    [dateFilteredMonths, omitMonth],
  )
  const showOmitCaption = !!omitMonth && filteredMonths.length !== dateFilteredMonths.length

  // Build chart data
  const fiAccounts = accounts.filter(a => a.goalType === 'fi')
  const gwAccounts = accounts.filter(a => a.goalType === 'gw')
  const assetAccounts = accounts.filter(a => (a.nature || 'asset') === 'asset')
  const liabilityAccounts = accounts.filter(a => (a.nature || 'asset') === 'liability')

  const sumForMonth = useCallback(
    (accs: Account[], month: string) =>
      accs.reduce((sum, a) => {
        const val = balanceMap.get(`${a.id}:${month}`)
        return val !== undefined ? sum + val : sum
      }, 0),
    [balanceMap],
  )

  const chartData = useMemo<ChartDatum[]>(
    () =>
      filteredMonths.map(month => {
        const fi = sumForMonth(fiAccounts, month)
        const gw = sumForMonth(gwAccounts, month)
        const assets = sumForMonth(assetAccounts, month)
        const liabilities = sumForMonth(liabilityAccounts, month)
        return {
          month,
          label: formatMonth(month),
          fi,
          gw,
          netWorth: assets + liabilities,
          assets,
          liabilities,
        }
      }),
    [filteredMonths, fiAccounts, gwAccounts, assetAccounts, liabilityAccounts, sumForMonth],
  )

  const yDomain = useMemo((): [number, number] => {
    if (chartData.length === 0) return [0, 0]
    let min = Infinity,
      max = -Infinity
    for (const d of chartData) {
      const vals =
        chartType === 'fi-gw' ? [d.fi, d.gw] : chartType === 'net-worth' ? [d.netWorth] : [d.assets, d.liabilities]
      for (const v of vals) {
        if (v < min) min = v
        if (v > max) max = v
      }
    }
    const pad = (max - min) * 0.05 || 1
    return [min - pad, max + pad]
  }, [chartData, chartType])

  const currencyFormatter = (v: number) => formatCurrency(v)
  const gridColor = 'var(--color-surface-hover)'
  const textColor = 'var(--color-text-muted)'
  const tooltipBg = 'var(--color-surface)'
  const tooltipBorder = 'var(--color-border)'
  const tooltipText = 'var(--color-text)'

  const axisTickStyle = {
    fontSize: 10,
    fill: textColor,
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  }
  const tooltipStyle = useMemo(
    () => ({
      backgroundColor: tooltipBg,
      border: `1px solid ${tooltipBorder}`,
      borderRadius: 8,
      boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
      padding: '8px 12px',
    }),
    [tooltipBg, tooltipBorder],
  )
  const tooltipLabelStyle = useMemo(
    () => ({ color: textColor, fontSize: 11, fontWeight: 500, marginBottom: 4 }),
    [textColor],
  )
  const tooltipItemStyle = useMemo(
    () => ({ color: tooltipText, fontSize: 12, fontWeight: 600, padding: 0 }),
    [tooltipText],
  )
  const positiveDeltaColor = '#16a34a'
  const negativeDeltaColor = '#dc2626'
  const getRawTooltipValue = useCallback(
    (point: ChartDatum, dataKey?: ChartMetricKey) => (dataKey ? point[dataKey] : null),
    [],
  )
  const getTooltipValue = useCallback(
    (point: ChartDatum, dataKey?: ChartMetricKey) => {
      if (!dataKey) return null
      const value = point[dataKey]
      return typeof value === 'number' ? (chartType === 'assets-liabilities' ? Math.abs(value) : value) : null
    },
    [chartType],
  )
  const formatDelta = useCallback((value: number, prevValue: number) => {
    const delta = value - prevValue
    const sign = delta >= 0 ? '+' : '-'
    const amount = `${sign}${formatCurrency(Math.abs(delta))}`
    if (prevValue === 0) return amount
    const pct = `${sign}${((Math.abs(delta) / Math.abs(prevValue)) * 100).toFixed(1)}%`
    return `${amount} (${pct})`
  }, [])
  const renderTooltip = useCallback(
    ({
      active,
      label,
      payload,
    }: {
      active?: boolean
      label?: string | number
      payload?: readonly TooltipPayloadItem[]
    }) => {
      if (!active || !payload?.length || typeof label !== 'string') return null
      const index = chartData.findIndex(point => point.label === label)
      if (index < 0) return null
      const prevPoint = index > 0 ? chartData[index - 1] : null
      const seen = new Set<string>()
      const items = payload
        .map(item => {
          if (
            typeof item.name !== 'string' ||
            typeof item.dataKey !== 'string' ||
            !isChartMetricKey(item.dataKey) ||
            item.value == null ||
            seen.has(item.dataKey)
          ) {
            return null
          }
          seen.add(item.dataKey)
          const value = getTooltipValue(chartData[index], item.dataKey)
          if (value == null) return null
          const prevValue = prevPoint ? getTooltipValue(prevPoint, item.dataKey) : null
          const rawValue = getRawTooltipValue(chartData[index], item.dataKey)
          const prevRawValue = prevPoint ? getRawTooltipValue(prevPoint, item.dataKey) : null
          const deltaColor =
            rawValue != null && prevRawValue != null
              ? rawValue - prevRawValue > 0
                ? positiveDeltaColor
                : rawValue - prevRawValue < 0
                  ? negativeDeltaColor
                  : tooltipText
              : null
          return { ...item, value, delta: prevValue == null ? null : formatDelta(value, prevValue), deltaColor }
        })
        .filter(
          (item): item is TooltipPayloadItem & { value: number; delta: string | null; deltaColor: string | null } =>
            item !== null,
        )
      if (!items.length) return null
      return (
        <div style={tooltipStyle}>
          <div style={tooltipLabelStyle}>{label}</div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'auto 1fr 1fr',
              alignItems: 'baseline',
              columnGap: 14,
              rowGap: 4,
            }}
          >
            {items.map((item, itemIndex) => (
              <React.Fragment key={`${String(item.dataKey)}-${itemIndex}`}>
                <div style={{ ...tooltipItemStyle, whiteSpace: 'nowrap' }}>{item.name}</div>
                <div style={{ ...tooltipItemStyle, whiteSpace: 'nowrap', textAlign: 'right' }}>
                  {formatCurrency(item.value)}
                </div>
                {item.delta ? (
                  <div
                    style={{
                      color: item.deltaColor ?? tooltipText,
                      fontSize: 11,
                      fontWeight: 500,
                      textAlign: 'right',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.delta}
                  </div>
                ) : (
                  <div />
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      )
    },
    [
      chartData,
      formatDelta,
      getRawTooltipValue,
      getTooltipValue,
      negativeDeltaColor,
      positiveDeltaColor,
      tooltipLabelStyle,
      tooltipStyle,
      tooltipItemStyle,
      tooltipText,
    ],
  )

  const renderLegend = (props: LegendContentProps) => {
    const { payload } = props
    if (!payload) return null
    const visible = payload.filter(entry => entry.type !== 'none')
    return (
      <div className="data-chart-legend">
        {visible.map((entry, i) => (
          <span key={i} className="data-chart-legend-item">
            <span className="data-chart-legend-dot" style={{ background: entry.color }} />
            {entry.value}
          </span>
        ))}
      </div>
    )
  }

  return (
    <div className="data-charts" ref={chartRef}>
      <div className="data-charts-controls">
        <div className="tab-bar">
          {CHART_OPTIONS.map(opt => (
            <button
              key={opt.key}
              className={`tab-btn${chartType === opt.key ? ' active' : ''}`}
              aria-pressed={chartType === opt.key}
              onClick={() => setChartType(opt.key)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <DateFilterBar
          dateFilter={dateFilter}
          setDateFilter={setDateFilter}
          customFrom={customFrom}
          customTo={customTo}
          onFromChange={setCustomFrom}
          onToChange={setCustomTo}
          allMonths={allMonths}
        />
      </div>

      <div className="data-chart-area">
        {chartData.length === 0 ? (
          <div className="data-chart-empty">No data for the selected range</div>
        ) : chartType === 'fi-gw' ? (
          <ResponsiveContainer width="100%" height={380}>
            <ComposedChart data={chartData} margin={{ top: 10, right: 24, bottom: 0, left: 10 }}>
              <defs>
                <linearGradient id="gradFi" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={FI_CHART_COLOR} stopOpacity={0.15} />
                  <stop offset="100%" stopColor={FI_CHART_COLOR} stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gradGw" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={GW_CHART_COLOR} stopOpacity={0.15} />
                  <stop offset="100%" stopColor={GW_CHART_COLOR} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={gridColor} />
              <XAxis
                dataKey="label"
                tick={axisTickStyle}
                axisLine={false}
                tickLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                domain={yDomain}
                tickFormatter={currencyFormatter}
                tick={axisTickStyle}
                axisLine={false}
                tickLine={false}
                width={80}
              />
              <Tooltip content={renderTooltip} />
              <Legend content={renderLegend} />
              <Area
                type="natural"
                dataKey="fi"
                name="FI"
                stroke="none"
                fill="url(#gradFi)"
                activeDot={false}
                tooltipType="none"
                legendType="none"
              />
              <Area
                type="natural"
                dataKey="gw"
                name="GW"
                stroke="none"
                fill="url(#gradGw)"
                activeDot={false}
                tooltipType="none"
                legendType="none"
              />
              <Line
                type="natural"
                dataKey="fi"
                name="FI"
                stroke={FI_CHART_COLOR}
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 0, fill: FI_CHART_COLOR }}
              />
              <Line
                type="natural"
                dataKey="gw"
                name="GW"
                stroke={GW_CHART_COLOR}
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 0, fill: GW_CHART_COLOR }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        ) : chartType === 'net-worth' ? (
          <ResponsiveContainer width="100%" height={380}>
            <ComposedChart data={chartData} margin={{ top: 10, right: 24, bottom: 0, left: 10 }}>
              <defs>
                <linearGradient id="gradNw" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={chartColors.nwLine} stopOpacity={0.2} />
                  <stop offset="100%" stopColor={chartColors.nwLine} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={gridColor} />
              <XAxis
                dataKey="label"
                tick={axisTickStyle}
                axisLine={false}
                tickLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                domain={yDomain}
                tickFormatter={currencyFormatter}
                tick={axisTickStyle}
                axisLine={false}
                tickLine={false}
                width={80}
              />
              <Tooltip content={renderTooltip} />
              <Area
                type="natural"
                dataKey="netWorth"
                name="Net Worth"
                stroke="none"
                fill="url(#gradNw)"
                activeDot={false}
                tooltipType="none"
                legendType="none"
              />
              <Line
                type="natural"
                dataKey="netWorth"
                name="Net Worth"
                stroke={chartColors.nwLine}
                strokeWidth={2.5}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 0, fill: chartColors.nwLine }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <ResponsiveContainer width="100%" height={380}>
            <BarChart
              data={chartData}
              margin={{ top: 10, right: 24, bottom: 0, left: 10 }}
              stackOffset="sign"
              barCategoryGap="20%"
            >
              <CartesianGrid vertical={false} stroke={gridColor} />
              <XAxis
                dataKey="label"
                tick={axisTickStyle}
                axisLine={false}
                tickLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                domain={yDomain}
                tickFormatter={currencyFormatter}
                tick={axisTickStyle}
                axisLine={false}
                tickLine={false}
                width={80}
              />
              <Tooltip content={renderTooltip} />
              <Legend content={renderLegend} />
              <ReferenceLine y={0} stroke="var(--color-border-light)" strokeWidth={1} />
              <Bar
                dataKey="assets"
                name="Assets"
                stackId="al"
                fill={chartColors.positive}
                radius={[4, 4, 0, 0]}
                maxBarSize={48}
              />
              <Bar
                dataKey="liabilities"
                name="Liabilities"
                stackId="al"
                fill={chartColors.negative}
                radius={[4, 4, 0, 0]}
                maxBarSize={48}
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
      {showOmitCaption && omitMonth && <PartialMonthCaption monthLabel={monthLabel(omitMonth, new Date())} />}
    </div>
  )
}

export default BalanceCharts
