import { HISTORY_DURATION_MICROS } from './usageHistory.ts'

export interface UsageChartData {
  /** From the oldest to the latest. */
  sharesNormalized: readonly number[]
  /** How long ago each of the readings ended. */
  agesMicros: readonly number[]
  /** The share at the top of the chart. */
  limitNormalized: number
}

const WIDTH = 100
const HEIGHT = 100

export class UsageChart {
  private readonly areaEl: SVGElement
  private readonly lineEl: SVGElement
  private readonly crosshairEl: HTMLElement
  private readonly readoutEl: HTMLElement
  private data: UsageChartData = { sharesNormalized: [], agesMicros: [], limitNormalized: 1 }
  /** From the left edge. */
  private pointerNormalized: number | null = null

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
      this.pointerNormalized = (event.clientX - left) / width
      this.renderReadout()
    })
    chartEl.addEventListener('pointerleave', () => {
      this.pointerNormalized = null
      this.renderReadout()
    })
    this.renderReadout()
  }

  update(data: UsageChartData): void {
    this.data = data
    const { sharesNormalized, agesMicros, limitNormalized } = data
    const points = sharesNormalized.map((shareNormalized, index) => ({
      x: getPositionNormalized(agesMicros[index] ?? 0) * WIDTH,
      y: (1 - Math.min(1, shareNormalized / limitNormalized)) * HEIGHT,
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
    const { pointerNormalized, crosshairEl, readoutEl } = this
    const { sharesNormalized, agesMicros } = this.data
    const isShown = pointerNormalized !== null && sharesNormalized.length > 0
    crosshairEl.toggle(isShown)
    readoutEl.toggle(isShown)
    if (!isShown) {
      return
    }

    const distancesNormalized = agesMicros.map((ageMicros) =>
      Math.abs(getPositionNormalized(ageMicros) - pointerNormalized)
    )
    const index = distancesNormalized.indexOf(Math.min(...distancesNormalized))
    const ageMicros = agesMicros[index] ?? 0
    crosshairEl.style.left = `${getPositionNormalized(ageMicros) * 100}%`
    readoutEl.empty()
    readoutEl.createEl('strong', { text: `${((sharesNormalized[index] ?? 0) * 100).toFixed(1)}%` })
    readoutEl.appendText(` ${formatAge(ageMicros)}`)
  }
}

/** The latest reading is at the right edge. */
function getPositionNormalized(ageMicros: number): number {
  return 1 - ageMicros / HISTORY_DURATION_MICROS
}

function formatAge(ageMicros: number): string {
  const seconds = Math.round(ageMicros / 1_000_000)
  return seconds === 0 ? 'now' : `${seconds} s ago`
}
