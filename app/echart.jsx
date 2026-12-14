'use client'

import { useEffect, useRef } from 'react'
import * as echarts from 'echarts/core'
import { BarChart, CandlestickChart, HeatmapChart, LineChart, PieChart, ScatterChart, TreemapChart, CustomChart } from 'echarts/charts'
import {
  DatasetComponent,
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  MarkPointComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([
  BarChart,
  CandlestickChart,
  HeatmapChart,
  LineChart,
  PieChart,
  ScatterChart,
  TreemapChart,
  CustomChart,
  DatasetComponent,
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  MarkPointComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent,
  CanvasRenderer
])

const colors = ['#5944cd', '#1f9d78', '#d97706', '#dc2626', '#0284c7', '#7c3aed', '#0f766e', '#be185d']

export default function EChart ({ option, height = 280, className = '' }) {
  const host = useRef(null)
  const chart = useRef(null)

  useEffect(() => {
    if (!host.current) return
    chart.current = echarts.init(host.current, null, { renderer: 'canvas' })
    const onResize = () => chart.current?.resize()
    const observer = new ResizeObserver(onResize)
    observer.observe(host.current)
    window.addEventListener('resize', onResize)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', onResize)
      chart.current?.dispose()
      chart.current = null
    }
  }, [])

  useEffect(() => {
    if (!chart.current || !option) return
    chart.current.setOption({ color: colors, ...option }, true)
  }, [option])

  return <div ref={host} className={'echart ' + className} style={{ height, width: '100%', minHeight: 180 }} />
}

export function lineOption (rows, series, { area = false, percent = false } = {}) {
  const times = rows.map(r => r.time)
  return {
    animation: false,
    grid: { left: 48, right: 16, top: 28, bottom: 48 },
    tooltip: { trigger: 'axis', valueFormatter: v => (v == null || Number.isNaN(v)) ? '—' : percent ? Number(v).toFixed(2) + '%' : Number(v).toLocaleString() },
    legend: series.length > 1 ? { top: 0 } : undefined,
    xAxis: { type: 'category', data: times.map(t => new Date(t).toLocaleString()), boundaryGap: false },
    yAxis: { type: 'value', scale: true, axisLabel: { formatter: v => percent ? v + '%' : Number(v).toLocaleString() } },
    dataZoom: [{ type: 'inside' }, { type: 'slider', height: 18, bottom: 8 }],
    series: series.map((key, i) => ({
      name: key,
      type: 'line',
      showSymbol: false,
      smooth: false,
      areaStyle: area || i === 0 ? { opacity: 0.12 } : undefined,
      data: rows.map(r => r[key] == null || Number.isNaN(r[key]) ? null : r[key])
    }))
  }
}

export function barOption (rows, [nameKey, valueKey]) {
  return {
    animation: false,
    grid: { left: 48, right: 16, top: 28, bottom: 64 },
    tooltip: { trigger: 'axis', valueFormatter: v => Number(v).toLocaleString() },
    xAxis: {
      type: 'category',
      data: rows.map(r => r[nameKey]),
      axisLabel: { rotate: 30, hideOverlap: true }
    },
    yAxis: { type: 'value', scale: true },
    series: [{ type: 'bar', data: rows.map(r => r[valueKey]), itemStyle: { borderRadius: 4 } }]
  }
}

export function donutOption (rows, [nameKey, valueKey]) {
  return {
    animation: false,
    tooltip: { trigger: 'item', valueFormatter: v => Number(v).toLocaleString() },
    legend: { type: 'scroll', bottom: 0 },
    series: [{
      type: 'pie',
      radius: ['42%', '68%'],
      center: ['50%', '46%'],
      data: rows.filter(r => Number(r[valueKey]) > 0).map(r => ({ name: r[nameKey], value: r[valueKey] })),
      label: { formatter: '{b} {d}%' }
    }]
  }
}

export function candleOption (rows, overlay = []) {
  const times = rows.map(r => new Date(r.time).toLocaleString())
  const volumes = rows.some(r => r.Volume != null) ? rows.map(r => r.Volume) : null
  const hasOverlay = overlay.length > 0
  return {
    animation: false,
    axisPointer: { link: [{ xAxisIndex: 'all' }] },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross' },
      valueFormatter: v => v == null || Number.isNaN(v) ? '—' : Number(v).toLocaleString()
    },
    legend: { data: ['Candle', ...overlay], top: 0 },
    grid: volumes
      ? [{ left: 56, right: 16, top: 28, height: '52%' }, { left: 56, right: 16, top: '72%', height: '16%' }]
      : [{ left: 56, right: 16, top: 28, bottom: 56 }],
    xAxis: [
      {
        type: 'category',
        data: times,
        scale: true,
        boundaryGap: true,
        axisLine: { onZero: false },
        splitLine: { show: false },
        ...(volumes ? { gridIndex: 0 } : {})
      },
      ...(volumes
        ? [{
            type: 'category',
            gridIndex: 1,
            data: times,
            axisLabel: { show: false },
            axisLine: { show: false },
            axisTick: { show: false }
          }]
        : [])
    ],
    yAxis: [
      { scale: true, splitArea: { show: true }, ...(volumes ? { gridIndex: 0 } : {}) },
      ...(volumes ? [{ gridIndex: 1, scale: true, axisLabel: { show: false }, splitLine: { show: false } }] : [])
    ],
    dataZoom: [
      { type: 'inside', xAxisIndex: volumes ? [0, 1] : 0 },
      { type: 'slider', xAxisIndex: volumes ? [0, 1] : 0, bottom: 8, height: 18 }
    ],
    series: [
      {
        name: 'Candle',
        type: 'candlestick',
        data: rows.map(r => [r.Open, r.Close, r.Low, r.High]),
        itemStyle: {
          color: '#16a34a',
          color0: '#dc2626',
          borderColor: '#16a34a',
          borderColor0: '#dc2626'
        },
        ...(hasOverlay ? { markPoint: undefined } : {})
      },
      ...overlay.map(name => ({
        name,
        type: 'line',
        showSymbol: false,
        data: rows.map(r => r[name] == null || Number.isNaN(r[name]) ? null : r[name]),
        lineStyle: { width: 1.5 }
      })),
      ...(volumes
        ? [{
            name: 'Volume',
            type: 'bar',
            xAxisIndex: 1,
            yAxisIndex: 1,
            data: volumes,
            itemStyle: { color: '#8b7cf0', opacity: 0.55 }
          }]
        : [])
    ]
  }
}

export function heatmapOption (rows, [nameKey, valueKey]) {
  const values = rows.map(r => Number(r[valueKey])).filter(Number.isFinite)
  return {
    animation: false,
    tooltip: { formatter: p => p.data?.name + ': ' + p.data?.value },
    grid: { left: 80, right: 16, top: 24, bottom: 24 },
    xAxis: { type: 'category', data: ['Deviation %'], splitArea: { show: true } },
    yAxis: { type: 'category', data: rows.map(r => r[nameKey]), splitArea: { show: true } },
    visualMap: {
      min: Math.min(...values, -1),
      max: Math.max(...values, 1),
      calculable: true,
      orient: 'horizontal',
      left: 'center',
      bottom: 0,
      inRange: { color: ['#16a34a', '#f8fafc', '#dc2626'] }
    },
    series: [{
      type: 'heatmap',
      data: rows.map((r, i) => ({ name: r[nameKey], value: [0, i, r[valueKey]] })),
      label: { show: true, formatter: p => p.data?.value?.[2] == null ? '' : Number(p.data.value[2]).toFixed(3) + '%' },
      itemStyle: { borderColor: '#fff', borderWidth: 1 }
    }]
  }
}

export function treemapOption (rows, [nameKey, valueKey]) {
  return {
    animation: false,
    tooltip: { formatter: p => p.name + ': ' + Number(p.value).toLocaleString() },
    series: [{
      type: 'treemap',
      roam: false,
      breadcrumb: { show: false },
      data: rows.filter(r => Number(r[valueKey]) > 0).map(r => ({
        name: String(r[nameKey]),
        value: Number(r[valueKey])
      }))
    }]
  }
}

export function scatterOption (rows, [xKey, yKey, labelKey]) {
  return {
    animation: false,
    grid: { left: 56, right: 16, top: 28, bottom: 40 },
    tooltip: {
      formatter: p => {
        const row = rows[p.dataIndex]
        return (row?.[labelKey] || 'Point') + '<br/>' + xKey + ': ' + Number(p.value[0]).toLocaleString() + '<br/>' + yKey + ': ' + Number(p.value[1]).toLocaleString()
      }
    },
    xAxis: { type: 'value', name: xKey, scale: true },
    yAxis: { type: 'value', name: yKey, scale: true },
    series: [{
      type: 'scatter',
      symbolSize: 10,
      data: rows.map(r => [r[xKey], r[yKey]]).filter(v => Number.isFinite(v[0]) && Number.isFinite(v[1]))
    }]
  }
}
