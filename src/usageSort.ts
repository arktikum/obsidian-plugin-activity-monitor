import type { CpuUsageRow } from './cpuUsage.ts'

export type SortColumn = 'name' | 'current' | 'total' | 'memory'

export interface Sort {
  column: SortColumn
  direction: 'ascending' | 'descending'
}

export interface SortableRow {
  usage: CpuUsageRow
  name: string
  /** Bytes, null when unknown. */
  memory: number | null
}

export const DEFAULT_SORT: Sort = { column: 'current', direction: 'descending' }

const VALUES: Record<SortColumn, (row: SortableRow) => string | number | null> = {
  name: ({ name }) => name,
  current: ({ usage }) => usage.currentShareNormalized,
  total: ({ usage }) => usage.totalTimeMicros,
  memory: ({ memory }) => memory,
}

/** The sort after a click on the header of a column. */
export function getNextSort({ column, direction }: Sort, clicked: SortColumn): Sort {
  if (clicked === column) {
    return { column, direction: direction === 'ascending' ? 'descending' : 'ascending' }
  }
  return { column: clicked, direction: clicked === 'name' ? 'ascending' : 'descending' }
}

/** The plugins always come before the rest, and equal rows keep their order. */
export function sortRows(rows: readonly SortableRow[], sort: Sort): SortableRow[] {
  const compare = createCompare(sort)
  return [
    ...rows.filter(({ usage }) => usage.owner.type === 'plugin').sort(compare),
    ...rows.filter(({ usage }) => usage.owner.type !== 'plugin').sort(compare),
  ]
}

function createCompare({ column, direction }: Sort): (a: SortableRow, b: SortableRow) => number {
  const getValue = VALUES[column]
  const sign = direction === 'ascending' ? 1 : -1
  return (rowA, rowB) => {
    const a = getValue(rowA)
    const b = getValue(rowB)
    if (a === null || b === null) {
      // The unknown values come last in both directions.
      return Number(a === null) - Number(b === null)
    }
    return sign * (typeof a === 'string' ? a.localeCompare(String(b)) : a - Number(b))
  }
}
