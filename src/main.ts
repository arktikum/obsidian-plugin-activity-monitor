import { Plugin, setIcon, setTooltip } from 'obsidian'

import { MONITOR_ICON, MONITOR_VIEW_TYPE, MonitorView } from './monitorView.ts'
import { MonitorSettingTab } from './settingTab.ts'

import './styles.css'

export default class PluginMonitor extends Plugin {
  private statusEl: HTMLElement | null = null

  onload(): void {
    this.registerView(MONITOR_VIEW_TYPE, (leaf) => new MonitorView(leaf, this.updateStatus))
    this.addCommand({ id: 'open', name: 'Show CPU and memory usage', callback: this.openView })
    this.addSettingTab(new MonitorSettingTab(this.app, this, this.openView))
    this.statusEl = this.createStatus()
    this.updateStatus()
  }

  /** Makes the monitor easy to find. A tab closed by the user stays closed until the plugin is enabled again. */
  onUserEnable(): void {
    const { workspace } = this.app
    if (workspace.getLeavesOfType(MONITOR_VIEW_TYPE).length === 0) {
      void workspace.getRightLeaf(false)?.setViewState({ type: MONITOR_VIEW_TYPE, active: false })
    }
  }

  private createStatus(): HTMLElement {
    const statusEl = this.addStatusBarItem()
    statusEl.addClass('mod-clickable')
    setTooltip(statusEl, 'Recording plugins', { placement: 'top' })
    setIcon(statusEl.createSpan({ cls: 'status-bar-item-icon' }), MONITOR_ICON)
    this.registerDomEvent(statusEl, 'click', this.openView)
    return statusEl
  }

  /** The recording goes on while the sidebar is hidden, so the status bar shows it. */
  private readonly updateStatus = (): void => {
    const isRecording = this.app.workspace
      .getLeavesOfType(MONITOR_VIEW_TYPE)
      .some(({ view }) => view instanceof MonitorView && view.isRecording())
    this.statusEl?.toggle(isRecording)
  }

  private readonly openView = async (): Promise<void> => {
    const { workspace } = this.app
    let leaf = workspace.getLeavesOfType(MONITOR_VIEW_TYPE)[0] ?? null
    if (!leaf) {
      leaf = workspace.getRightLeaf(false)
      await leaf?.setViewState({ type: MONITOR_VIEW_TYPE, active: true })
    }
    if (leaf) {
      await workspace.revealLeaf(leaf)
    }
  }
}
