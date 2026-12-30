import { HISTORY_DURATION } from './usageHistory.ts'

export interface UsageChartData {
  /** From 0 to 1, from the oldest to the latest. */
  shares: readonly number[]
  /** Microseconds since each of the readings. */
  ages: readonly number[]
  /** The share at the top of the chart. */
  limit: number
}

const WIDTH = 100
const HEIGHT = 100

export class UsageChart {
  private readonly areaEl: SVGElement
  private readonly lineEl: SVGElement
  private readonly crosshairEl: HTMLElement
  private readonly readoutEl: HTMLElement
  private data: UsageChartData = { shares: [], ages: [], limit: 1 }
  /** From 0 to 1, from the left edge. */
  private pointer: number | null = null

  constructor(containerEl: HTMLElement, label: string) {
    const chartEl = containerEl.createDiv({ cls: 'plugin-activity-monitor-chart' })
    const svg = chartEl.createSvg('svg', {
      attr: {
        viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
        preserveAspectRatio: 'none',
        role: 'img',
        'aria-label': `CPU usage of ${label} in the last minute`,
      },
    })
    this.areaEl = svg.createSvg('path', { cls: 'plugin-activity-monitor-chart-area' })
    this.lineEl = svg.createSvg('path', { cls: 'plugin-activity-monitor-chart-line' })
    this.crosshairEl = chartEl.createDiv({ cls: 'plugin-activity-monitor-chart-crosshair' })
    this.readoutEl = chartEl.createDiv({ cls: 'plugin-activity-monitor-chart-readout' })

    chartEl.addEventListener('pointermove', (event) => {
      const { left, width } = chartEl.getBoundingClientRect()
      this.pointer = (event.clientX - left) / width
      this.renderReadout()
    })
    chartEl.addEventListener('pointerleave', () => {
      this.pointer = null
      this.renderReadout()
    })
    this.renderReadout()
  }

  update(data: UsageChartData): void {
    this.data = data
    const { shares, ages, limit } = data
    const points = shares.map((share, index) => ({
      x: getPosition(ages[index] ?? 0) * WIDTH,
      y: (1 - Math.min(1, share / limit)) * HEIGHT,
    }))
    const line = points.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join('L')
    const [first] = points
    const last = points.at(-1)

    this.lineEl.setAttribute('d', line && `M${line}`)
    this.areaEl.setAttribute(
      'd',
      first && last ? `M${first.x.toFixed(2)},${HEIGHT}L${line}L${last.x.toFixed(2)},${HEIGHT}Z` : ''
    )
    this.renderReadout()
  }

  private renderReadout(): void {
    const { pointer, crosshairEl, readoutEl } = this
    const { shares, ages } = this.data
    const isShown = pointer !== null && shares.length > 0
    crosshairEl.toggle(isShown)
    readoutEl.toggle(isShown)
    if (!isShown) {
      return
    }

    const distances = ages.map((age) => Math.abs(getPosition(age) - pointer))
    const index = distances.indexOf(Math.min(...distances))
    const age = ages[index] ?? 0
    crosshairEl.style.left = `${getPosition(age) * 100}%`
    readoutEl.empty()
    readoutEl.createEl('strong', { text: `${((shares[index] ?? 0) * 100).toFixed(1)}%` })
    readoutEl.appendText(` ${formatAge(age)}`)
  }
}

/** From 0 to 1, the latest reading is at the right edge. */
function getPosition(age: number): number {
  return 1 - age / HISTORY_DURATION
}

function formatAge(age: number): string {
  const seconds = Math.round(age / 1_000_000)
  return seconds === 0 ? 'now' : `${seconds} s ago`
}
