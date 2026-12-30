import { type App, type Plugin, PluginSettingTab, type SettingDefinitionItem } from 'obsidian'

/** Isn't a part of the public API. */
interface AppWithSettings extends App {
  setting?: { close(): void }
}

export class MonitorSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    plugin: Plugin,
    private readonly openView: () => Promise<void>
  ) {
    super(app, plugin)
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        name: 'CPU and memory usage',
        desc: 'Opens in the right sidebar.',
        render: (setting) => {
          setting.addButton((button) => button.setButtonText('Open').setCta().onClick(this.handleOpenClick))
        },
      },
    ]
  }

  private readonly handleOpenClick = (): void => {
    const { setting }: AppWithSettings = this.app
    setting?.close()
    void this.openView()
  }
}
