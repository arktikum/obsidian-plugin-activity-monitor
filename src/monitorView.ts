import {
  type App,
  ButtonComponent,
  DropdownComponent,
  ItemView,
  type PluginManifest,
  setTooltip,
  type WorkspaceLeaf,
} from 'obsidian'

import {
  type CpuOwner,
  type CpuUsage,
  getCpuUsage,
  getTotalTimeMicros,
  getUsageRows,
  mergeCpuUsage,
} from './cpuUsage.ts'
import { getMemoryUsage, type MemoryUsage } from './memoryUsage.ts'
import { monitorUsage, type UsageRecording } from './monitorUsage.ts'
import { addToHistory, getAgesMicros, getCurrentReadings } from './usageHistory.ts'
import { DEFAULT_SORT, getNextSort, type SortColumn } from './usageSort.ts'
import { formatSeconds, UsageTable } from './usageTable.ts'

export const MONITOR_VIEW_TYPE = 'plugin-activity-monitor'
export const MONITOR_ICON = 'activity'

const MONITORING_OPTIONS = { updateIntervalMillis: 1000, samplingIntervalMicros: 5000 }
const MEMORY_OPTIONS = { updatesPerReading: 10, samplingBytes: 32_768 }

/** The last reading ends when the user presses Stop, and can be too short to show the current usage. */
const MIN_READING_TIME_MICROS = 500_000

/** The periods of % CPU, by the number of seconds. */
const PERIODS = { 1: '1 s', 5: '5 s' }
const DEFAULT_PERIOD_SECONDS = 5

const OWNER_NAMES: Record<Exclude<CpuOwner['type'], 'plugin'>, string> = {
  obsidian: 'Obsidian',
  browser: 'Browser',
  gc: 'Garbage collector',
  idle: 'Idle',
}

interface RecordingData {
  /** The readings of the last minute, from the oldest to the latest. */
  history: CpuUsage[][]
  totalUsages: CpuUsage[]
  hasMemory: boolean
  /** Null until the first reading. */
  memoryUsage: MemoryUsage | null
  sampleCount: number
  startPauseMillis: number
  stopPauseMillis: number
  memoryPauseMillis: number
}

const EMPTY_DATA: RecordingData = {
  history: [],
  totalUsages: [],
  hasMemory: false,
  memoryUsage: null,
  sampleCount: 0,
  startPauseMillis: 0,
  stopPauseMillis: 0,
  memoryPauseMillis: 0,
}

/** Isn't a part of the public API. */
interface AppWithPlugins extends App {
  plugins?: {
    manifests: Record<string, PluginManifest>
    /** The loaded ones. */
    plugins: Record<string, unknown>
  }
}

export class MonitorView extends ItemView {
  private state: 'stopped' | 'recording' | 'stopping' = 'stopped'
  private data = EMPTY_DATA
  private periodSeconds = DEFAULT_PERIOD_SECONDS
  private isMemoryOn = false
  private sort = DEFAULT_SORT
  private error: string | null = null
  private stopController: AbortController | null = null
  private button: ButtonComponent | null = null
  private memoryCheckbox: HTMLInputElement | null = null
  private messageEl: HTMLElement | null = null
  private resultsEl: HTMLElement | null = null
  private results: { table: UsageTable; detailsEl: HTMLElement } | null = null

  constructor(
    leaf: WorkspaceLeaf,
    private readonly onStateChange: () => void
  ) {
    super(leaf)
  }

  getViewType(): string {
    return MONITOR_VIEW_TYPE
  }

  getDisplayText(): string {
    return 'Activity monitor'
  }

  getIcon(): string {
    return MONITOR_ICON
  }

  isRecording(): boolean {
    return this.state === 'recording'
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty()
    const toolbarEl = this.contentEl.createDiv({ cls: 'plugin-activity-monitor-toolbar' })
    this.button = new ButtonComponent(toolbarEl).onClick(this.handleButtonClick)
    this.memoryCheckbox = this.createMemoryCheckbox(toolbarEl)
    new DropdownComponent(toolbarEl.createEl('label', { text: '% CPU over' }))
      .addOptions(PERIODS)
      .setValue(String(this.periodSeconds))
      .onChange(this.handlePeriodChange)
    this.messageEl = this.contentEl.createDiv({ cls: 'plugin-activity-monitor-message' })
    this.resultsEl = this.contentEl.createDiv({ cls: 'plugin-activity-monitor-results' })
    this.render()
  }

  async onClose(): Promise<void> {
    this.stop()
  }

  private createMemoryCheckbox(toolbarEl: HTMLElement): HTMLInputElement {
    const label = toolbarEl.createEl('label')
    const checkbox = label.createEl('input', { type: 'checkbox' })
    label.appendText('Memory')
    setTooltip(label, 'Track memory too. Slows Obsidian down a bit.')
    checkbox.checked = this.isMemoryOn
    checkbox.addEventListener('change', () => {
      this.isMemoryOn = checkbox.checked
    })
    return checkbox
  }

  private readonly handleButtonClick = (): void => {
    if (this.state === 'recording') {
      this.stop()
    } else {
      void this.start()
    }
  }

  private readonly handlePeriodChange = (period: string): void => {
    this.periodSeconds = Number(period)
    this.render()
  }

  private readonly handleHeaderClick = (column: SortColumn): void => {
    this.sort = getNextSort(this.sort, column)
    this.render()
  }

  private async start(): Promise<void> {
    const stopController = new AbortController()
    this.stopController = stopController
    this.changeState('recording')
    this.data = { ...EMPTY_DATA, hasMemory: this.isMemoryOn }
    if (!this.isMemoryOn && this.sort.column === 'memory') {
      this.sort = DEFAULT_SORT
    }
    this.error = null
    this.render()

    try {
      await monitorUsage({
        ...MONITORING_OPTIONS,
        memory: this.isMemoryOn ? MEMORY_OPTIONS : null,
        signal: stopController.signal,
        onUpdate: this.handleUpdate,
      })
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error)
    }
    this.changeState('stopped')
    this.render()
  }

  private changeState(state: MonitorView['state']): void {
    this.state = state
    this.onStateChange()
  }

  private stop(): void {
    if (this.state === 'recording') {
      this.changeState('stopping')
      this.stopController?.abort()
      this.render()
    }
  }

  private readonly handleUpdate = ({ profile, start, stop, memory }: UsageRecording): void => {
    const { history, totalUsages, memoryUsage, sampleCount, startPauseMillis, stopPauseMillis, memoryPauseMillis } =
      this.data
    const usages = getCpuUsage(profile)
    const isLongEnough = history.length === 0 || getTotalTimeMicros(usages) >= MIN_READING_TIME_MICROS
    this.data = {
      ...this.data,
      history: isLongEnough ? addToHistory(history, usages) : history,
      totalUsages: mergeCpuUsage([...totalUsages, ...usages]),
      memoryUsage: memory ? getMemoryUsage(memory.profile) : memoryUsage,
      sampleCount: sampleCount + profile.samples.length,
      startPauseMillis: Math.max(startPauseMillis, start.longestPauseMillis),
      stopPauseMillis: Math.max(stopPauseMillis, stop.longestPauseMillis),
      memoryPauseMillis: Math.max(memoryPauseMillis, memory?.reading.longestPauseMillis ?? 0),
    }
    this.render()
  }

  private render(): void {
    const { button, memoryCheckbox, messageEl, resultsEl, state, error, data } = this
    if (!button || !memoryCheckbox || !messageEl || !resultsEl) {
      return
    }

    const isRunning = state !== 'stopped'
    button.setButtonText(isRunning ? 'Stop' : 'Start').setDisabled(state === 'stopping')
    button.buttonEl.toggleClass('mod-cta', !isRunning)
    memoryCheckbox.disabled = isRunning

    const hasData = data.totalUsages.length > 0
    messageEl.toggle(error !== null || !hasData)
    messageEl.toggleClass('mod-error', error !== null)
    if (error !== null) {
      messageEl.setText(`Couldn’t record. ${error}`)
    } else {
      messageEl.setText(isRunning ? 'Recording…' : 'Press Start to see which plugins use your CPU.')
    }

    if (hasData) {
      this.renderResults(resultsEl, data)
    } else {
      this.results = null
      resultsEl.empty()
    }
  }

  private renderResults(resultsEl: HTMLElement, data: RecordingData): void {
    this.results ??= {
      table: new UsageTable(resultsEl, {
        hasMemory: data.hasMemory,
        getOwnerName: this.getOwnerName,
        onHeaderClick: this.handleHeaderClick,
      }),
      detailsEl: resultsEl.createDiv({ cls: 'plugin-activity-monitor-details' }),
    }
    const { table, detailsEl } = this.results
    const {
      history,
      totalUsages,
      hasMemory,
      memoryUsage,
      sampleCount,
      startPauseMillis,
      stopPauseMillis,
      memoryPauseMillis,
    } = data

    const pluginIds = Object.keys((this.app as AppWithPlugins).plugins?.plugins ?? {})
    table.update({
      usages: getUsageRows(history, getCurrentReadings(history, this.periodSeconds), totalUsages, pluginIds),
      agesMicros: getAgesMicros(history),
      memoryUsage,
      sort: this.sort,
    })

    const details = [
      ['Recorded', formatSeconds(getTotalTimeMicros(totalUsages))],
      ['Samples', String(sampleCount)],
      ['Start pause', formatPause(startPauseMillis)],
      ['Stop pause', formatPause(stopPauseMillis)],
      ...(hasMemory ? [['Memory pause', formatPause(memoryPauseMillis)]] : []),
    ]
    detailsEl.empty()
    const listEl = detailsEl.createEl('dl')
    for (const [name, value] of details) {
      listEl.createEl('dt', { text: name })
      listEl.createEl('dd', { text: value })
    }
    if (hasMemory) {
      detailsEl.createDiv({ text: 'Memory allocations are captured after recording starts.' })
    }
  }

  private readonly getOwnerName = (owner: CpuOwner): string =>
    owner.type === 'plugin'
      ? ((this.app as AppWithPlugins).plugins?.manifests[owner.id]?.name ?? owner.id)
      : OWNER_NAMES[owner.type]
}

function formatPause(durationMillis: number): string {
  return `${Math.round(durationMillis)} ms`
}
