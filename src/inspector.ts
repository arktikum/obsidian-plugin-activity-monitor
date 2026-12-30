interface Debugger {
  isAttached(): boolean
  attach(protocolVersion: string): void
  detach(): void
  sendCommand(method: string, params?: object): Promise<unknown>
}

interface ElectronRemote {
  getCurrentWebContents(): { debugger: Debugger }
  getGlobal(name: 'JSON'): JSON
}

/** Sends commands of the Chrome DevTools Protocol to Obsidian's own window. */
export interface Inspector {
  send(method: string, params?: object): Promise<void>
  /** Sends a command that returns data. */
  request<T>(method: string): Promise<T>
  /** Also stops everything that the commands started. */
  close(): void
}

export function openInspector(): Inspector {
  const remote = getRemote()
  const { debugger: session } = remote.getCurrentWebContents()
  if (session.isAttached()) {
    throw new Error('Another debugger is already connected to Obsidian.')
  }

  const close = (): void => {
    window.removeEventListener('beforeunload', close)
    if (session.isAttached()) {
      session.detach()
    }
  }

  session.attach('1.3')
  // The debugger lives in the main process, so it would stay attached when Obsidian reloads.
  window.addEventListener('beforeunload', close)

  return {
    send: async (method, params) => {
      await session.sendCommand(method, params)
    },
    request: async <T>(method: string) => {
      const result = await session.sendCommand(method)
      // Reading each field of a remote object is a blocking call. A string is copied once.
      return JSON.parse(remote.getGlobal('JSON').stringify(result)) as T
    },
    close,
  }
}

function getRemote(): ElectronRemote {
  const { remote } = window.require('electron') as { remote?: ElectronRemote }
  if (!remote) {
    throw new Error('This version of Obsidian doesn’t allow it.')
  }
  return remote
}

declare global {
  interface Window {
    require(module: string): unknown
  }
}
