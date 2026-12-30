import { type CpuOwner, getOwnerKey, getPluginId } from './cpuUsage.ts'

/** The parts of `HeapProfiler.SamplingHeapProfile` from the Chrome DevTools Protocol that are used here. */
export interface HeapProfile {
  head: HeapProfileNode
}

export interface HeapProfileNode {
  callFrame: { url: string }
  /** Bytes that the function itself has allocated, and that are still in use. */
  selfSize: number
  children: HeapProfileNode[]
}

/** Bytes by the key of the owner. */
export type MemoryUsage = ReadonlyMap<string, number>

/** As with the CPU, memory allocated by code that a plugin calls belongs to that plugin. */
export function getMemoryUsage({ head }: HeapProfile): MemoryUsage {
  const usage = new Map<string, number>()
  const addNode = ({ callFrame, selfSize, children }: HeapProfileNode, parentOwner: CpuOwner): void => {
    const pluginId = getPluginId(callFrame.url)
    const owner: CpuOwner = pluginId === null ? parentOwner : { type: 'plugin', id: pluginId }
    const key = getOwnerKey(owner)
    usage.set(key, (usage.get(key) ?? 0) + selfSize)
    children.forEach((child) => addNode(child, owner))
  }
  addNode(head, { type: 'obsidian' })
  return usage
}
