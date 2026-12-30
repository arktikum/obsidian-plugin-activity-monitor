import { setIcon, setTooltip } from 'obsidian'

import type { CpuOwner, CpuUsageRow } from './cpuUsage.ts'
import type { MemoryUsage } from './memoryUsage.ts'

import { getOwnerKey } from './cpuUsage.ts'
import { UsageChart } from './usageChart.ts'
import { getChartLimitNormalized } from './usageHistory.ts'
import { type Sort, type SortableRow, type SortColumn, sortRows } from './usageSort.ts'

export interface UsageTableOptions {
  hasMemory: boolean
  getOwnerName: (owner: CpuOwner) => string
  onHeaderClick: (column: SortColumn) => void
}

export interface UsageTableData {
  usages: readonly CpuUsageRow[]
  /** How long ago each of the readings ended. */
  agesMicros: readonly number[]
  /** Null until the first reading. */
  memoryUsage: MemoryUsage | null
  sort: Sort
}

interface HeaderElements {
  cellEl: HTMLElement
  iconEl: HTMLElement
}

interface RowElements {
  rowEl: HTMLTableRowElement
  chartCellEl: HTMLElement
  shareEl: HTMLElement
  timeEl: HTMLElement
  memoryEl: HTMLElement | null
  chart: UsageChart | null
}

const SORT_ICONS = { ascending: 'arrow-up', descending: 'arrow-down', none: 'arrow-up-down' }

/** Keeps its elements between the updates, and their order while the pointer is over them, so that a chart can be read. */
export class UsageTable {
  private readonly captionEl: HTMLElement
  private readonly headerEl: HTMLTableRowElement
  private readonly bodyEl: HTMLTableSectionElement
  private readonly headers = new Map<SortColumn, HeaderElements>()
  private readonly elements = new Map<string, RowElements>()

  constructor(
    containerEl: HTMLElement,
    private readonly options: UsageTableOptions
  ) {
    const tableEl = containerEl.createEl('table', { cls: 'plugin-activity-monitor-table' })
    this.captionEl = tableEl.createEl('caption')
    this.headerEl = tableEl.createTHead().insertRow()
    this.createHeader('name', 'Plugin')
    this.headerEl.createEl('th', { cls: 'plugin-activity-monitor-chart-cell' })
    this.createHeader('current', '% CPU')
    this.createHeader('total', 'Time', 'Total CPU time since Start').addClass('plugin-activity-monitor-time-cell')
    if (options.hasMemory) {
      tableEl.addClass('mod-memory')
      this.createHeader('memory', 'Memory', 'Memory added since Start and still in use. Updates every 10 seconds.')
    }
    this.bodyEl = tableEl.createTBody()
  }

  update({ usages, agesMicros, memoryUsage, sort }: UsageTableData): void {
    const limitNormalized = getChartLimitNormalized(
      usages.filter(isPlugin).flatMap(({ sharesNormalized }) => sharesNormalized)
    )
    this.captionEl.setText(`Chart: last minute, 0–${limitNormalized * 100}%`)
    this.updateHeaders(sort)

    const isOrderKept = this.bodyEl.matches(':hover')
    const rows = usages.map((usage) => ({
      usage,
      name: this.options.getOwnerName(usage.owner),
      memory: getMemory(usage.owner, memoryUsage),
    }))
    sortRows(rows, sort).forEach((row, index) => {
      const { usage, name, memory } = row
      const elements = this.getElements(row)
      elements.shareEl.setText((usage.currentShareNormalized * 100).toFixed(1))
      elements.timeEl.setText(formatSeconds(usage.totalTimeMicros))
      elements.memoryEl?.setText(memory === null ? '–' : formatMegabytes(memory))
      if (isPlugin(usage) && usage.totalTimeMicros > 0) {
        elements.chart ??= new UsageChart(elements.chartCellEl, name)
      }
      elements.chart?.update({ sharesNormalized: usage.sharesNormalized, agesMicros, limitNormalized })

      const currentEl = this.bodyEl.rows[index]
      if (!isOrderKept && currentEl !== elements.rowEl) {
        this.bodyEl.insertBefore(elements.rowEl, currentEl ?? null)
      }
    })
  }

  private createHeader(column: SortColumn, title: string, tooltip?: string): HTMLElement {
    const cellEl = this.headerEl.createEl('th')
    const button = cellEl.createEl('button', { cls: 'plugin-activity-monitor-sort' })
    const titleEl = button.createSpan({ cls: 'plugin-activity-monitor-sort-title', text: title })
    const iconEl = titleEl.createSpan({ cls: 'plugin-activity-monitor-sort-icon' })
    if (tooltip !== undefined) {
      setTooltip(button, tooltip)
    }
    button.addEventListener('click', () => this.options.onHeaderClick(column))
    this.headers.set(column, { cellEl, iconEl })
    return cellEl
  }

  private updateHeaders(sort: Sort): void {
    for (const [column, { cellEl, iconEl }] of this.headers) {
      const direction = column === sort.column ? sort.direction : 'none'
      if (cellEl.getAttribute('aria-sort') !== direction) {
        cellEl.setAttribute('aria-sort', direction)
        setIcon(iconEl, SORT_ICONS[direction])
      }
    }
  }

  private getElements({ usage, name }: SortableRow): RowElements {
    const key = getOwnerKey(usage.owner)
    const existing = this.elements.get(key)
    if (existing) {
      return existing
    }

    const rowEl = this.bodyEl.insertRow()
    rowEl.toggleClass('plugin-activity-monitor-other', !isPlugin(usage))
    setTooltip(rowEl.createEl('td', { text: name }), name)
    const elements: RowElements = {
      rowEl,
      chartCellEl: rowEl.createEl('td', { cls: 'plugin-activity-monitor-chart-cell' }),
      shareEl: rowEl.createEl('td'),
      timeEl: rowEl.createEl('td', { cls: 'plugin-activity-monitor-time-cell' }),
      memoryEl: this.options.hasMemory ? rowEl.createEl('td') : null,
      chart: null,
    }
    this.elements.set(key, elements)
    return elements
  }
}

export function formatSeconds(timeMicros: number): string {
  return `${(timeMicros / 1_000_000).toFixed(2)} s`
}

function formatMegabytes(bytes: number): string {
  return `${(bytes / 1_048_576).toFixed(1)} MB`
}

/** Bytes. The browser, the garbage collector and the idle time have no memory of their own. */
function getMemory(owner: CpuOwner, usage: MemoryUsage | null): number | null {
  const hasMemory = owner.type === 'plugin' || owner.type === 'obsidian'
  return usage && hasMemory ? (usage.get(getOwnerKey(owner)) ?? 0) : null
}

function isPlugin({ owner }: CpuUsageRow): boolean {
  return owner.type === 'plugin'
}
