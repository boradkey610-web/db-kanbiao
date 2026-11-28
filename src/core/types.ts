export type Kind = 'text' | 'number' | 'json' | 'time'
export interface Column { id: string; name: string; label: string; kind: Kind; sensitive: boolean }
export interface Row { id: string; cells: string[]; source: string }
export interface Dataset {
  id: string; name: string; columns: Column[]; rows: Row[]; issues: string[]; delimiter: string
  summary?: string; generated?: boolean
}
export interface Filter { column: number; path: string; op: 'contains' | 'equals' | 'not' | 'empty' | 'missing' | 'gt' | 'lt'; value: string }
export interface Query { search: string; filters: Filter[]; sortColumn?: number; descending?: boolean; duplicatesOnly?: boolean }
export type Operation =
  | { type: 'append'; ids: string[] }
  | { type: 'dedupe'; id: string; keys: number[]; keep: 'first' | 'last' | 'latest'; timeColumn: number; groupEmpty: boolean }
  | { type: 'join'; left: string; right: string; leftKey: number; rightKey: number; mode: 'left' | 'inner' }
export const MAX_ROWS = 200_000
export const MAX_BYTES = 50 * 1024 * 1024
