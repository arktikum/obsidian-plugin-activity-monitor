/** The parts of `Profiler.Profile` from the Chrome DevTools Protocol that are used here. */
export interface CpuProfile {
  nodes: CpuProfileNode[]
  /** Id of the node that was running at each sample. */
  samples: number[]
  /** Microseconds between a sample and the previous one. */
  timeDeltas: number[]
}

export interface CpuProfileNode {
  id: number
  callFrame: { functionName: string; url: string }
  children?: number[]
}

export type CpuOwner = { type: 'plugin'; id: string } | { type: 'obsidian' | 'browser' | 'gc' | 'idle' }

export interface CpuUsage {
  owner: CpuOwner
  /** Microseconds. */
  time: number
}

export interface CpuUsageRow {
  owner: CpuOwner
  /** From 0 to 1, of each reading, from the oldest to the latest. */
  shares: number[]
  /** From 0 to 1, the average of the current readings. */
  currentShare: number
  /** Microseconds since the start of the monitoring. */
  totalTime: number
}

/** V8 reports everything that isn't JavaScript as these functions. */
const NATIVE_OWNERS = new Map<string, CpuOwner>([
  ['(idle)', { type: 'idle' }],
  ['(program)', { type: 'browser' }],
  ['(garbage collector)', { type: 'gc' }],
])

/** Obsidian names the scripts `plugin:<id>`, and serves some of them from `app://obsidian.md/_plugin/…?id=<id>`. */
export function getPluginId(url: string): string | null {
  const id =
    /^plugin:([^:\s)]+)/.exec(url)?.[1] ?? /^app:\/\/obsidian\.md\/_plugin\/[^?]*\?(?:.*&)?id=([^&#]+)/.exec(url)?.[1]
  return id === undefined ? null : decodeURIComponent(id)
}

export function getCpuUsage({ nodes, samples, timeDeltas }: CpuProfile): CpuUsage[] {
  const owners = getNodeOwners(nodes)
  return mergeCpuUsage(
    samples.flatMap((nodeId, index) => {
      const owner = owners.get(nodeId)
      // A function runs from its sample until the next one. Deltas can be negative, because samples can be out of order.
      return owner ? [{ owner, time: Math.max(0, timeDeltas[index + 1] ?? 0) }] : []
    })
  )
}

/** Adds up the times of each owner. */
export function mergeCpuUsage(usages: readonly CpuUsage[]): CpuUsage[] {
  const merged = new Map<string, CpuUsage>()
  for (const { owner, time } of usages) {
    const key = getOwnerKey(owner)
    merged.set(key, { owner, time: (merged.get(key)?.time ?? 0) + time })
  }
  return [...merged.values()].sort((a, b) => b.time - a.time)
}

/**
 * Takes the readings from the oldest to the latest, and the latest of them that count as current. Also has the plugins
 * that haven't used the CPU. The ones with the most time in total come first.
 */
export function getUsageRows(
  history: readonly (readonly CpuUsage[])[],
  current: readonly (readonly CpuUsage[])[],
  total: readonly CpuUsage[],
  pluginIds: readonly string[]
): CpuUsageRow[] {
  const readingShares = history.map(createGetShare)
  const getCurrentShare = createGetShare(current.flat())
  const unused = pluginIds.map((id): CpuUsage => ({ owner: { type: 'plugin', id }, time: 0 }))

  return mergeCpuUsage([...total, ...unused]).map(({ owner, time }) => {
    const key = getOwnerKey(owner)
    return {
      owner,
      shares: readingShares.map((getShare) => getShare(key)),
      currentShare: getCurrentShare(key),
      totalTime: time,
    }
  })
}

function createGetShare(usages: readonly CpuUsage[]): (ownerKey: string) => number {
  const times = getTimes(usages)
  const duration = getTotalTime(usages)
  return (ownerKey) => (duration > 0 ? (times.get(ownerKey) ?? 0) / duration : 0)
}

function getTimes(usages: readonly CpuUsage[]): Map<string, number> {
  return new Map(mergeCpuUsage(usages).map(({ owner, time }) => [getOwnerKey(owner), time]))
}

export function getTotalTime(usages: readonly CpuUsage[]): number {
  return usages.reduce((total, { time }) => total + time, 0)
}

export function getOwnerKey(owner: CpuOwner): string {
  return owner.type === 'plugin' ? `plugin:${owner.id}` : owner.type
}

/** Code called by a plugin belongs to that plugin, even when it's a function of Obsidian. */
function getNodeOwners(nodes: readonly CpuProfileNode[]): Map<number, CpuOwner> {
  const nodesById = new Map(nodes.map((node) => [node.id, node]))
  const childIds = new Set(nodes.flatMap(({ children = [] }) => children))
  const owners = new Map<number, CpuOwner>()
  const pending = nodes
    .filter(({ id }) => !childIds.has(id))
    .map((node): [CpuProfileNode, CpuOwner] => [node, { type: 'obsidian' }])

  for (let next = pending.pop(); next; next = pending.pop()) {
    const [node, parentOwner] = next
    const pluginId = getPluginId(node.callFrame.url)
    const owner: CpuOwner =
      pluginId === null
        ? (NATIVE_OWNERS.get(node.callFrame.functionName) ?? parentOwner)
        : { type: 'plugin', id: pluginId }
    owners.set(node.id, owner)

    for (const childId of node.children ?? []) {
      const child = nodesById.get(childId)
      if (child) {
        pending.push([child, owner])
      }
    }
  }
  return owners
}
