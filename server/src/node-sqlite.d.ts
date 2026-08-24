declare module 'node:sqlite' {
  export class DatabaseSync {
    constructor(path: string)
    exec(sql: string): void
    prepare(sql: string): Statement
  }

  export interface Statement {
    all(...params: unknown[]): unknown[]
    get(...params: unknown[]): unknown
    run(...params: unknown[]): RunResult
  }

  export interface RunResult {
    changes: number
    lastInsertRowid: number | bigint
  }
}
