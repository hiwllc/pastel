import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { Bindings } from '../src/env'

// D1 de verdade em memória (SQLite do Node), com as mesmas migrações de produção.
// Implementa só o pedaço da API do D1 que o db.ts usa.
export function createTestDatabase(): { db: D1Database; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON')
  const migrations = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(migrations).sort()) {
    sqlite.exec(readFileSync(new URL(file, migrations), 'utf8'))
  }

  type Value = string | number | null
  const statement = (sql: string, values: Array<Value>) => ({
    bind: (...next: Array<Value>) => statement(sql, next),
    first: async (column?: string) => {
      const row = sqlite.prepare(sql).get(...values) as
        | Record<string, unknown>
        | undefined
      if (!row) return null
      return column ? row[column] : { ...row }
    },
    all: async () => ({
      success: true,
      meta: {},
      results: (
        sqlite.prepare(sql).all(...values) as Array<Record<string, unknown>>
      ).map((row) => ({ ...row })),
    }),
    run: async () => {
      const result = sqlite.prepare(sql).run(...values)
      return { success: true, meta: { changes: Number(result.changes) } }
    },
  })

  // batch do D1 é atômico: tudo ou nada
  const batch = async (
    statements: Array<{ run: () => Promise<unknown> }>,
  ): Promise<Array<unknown>> => {
    sqlite.exec('BEGIN')
    try {
      const results: Array<unknown> = []
      for (const item of statements) {
        results.push(await item.run())
      }
      sqlite.exec('COMMIT')
      return results
    } catch (error) {
      sqlite.exec('ROLLBACK')
      throw error
    }
  }

  const db = { prepare: (sql: string) => statement(sql, []), batch }
  return { db: db as unknown as D1Database, sqlite }
}

type StoredObject = { data: Uint8Array; contentType?: string }

// R2 falso em memória, com suporte a Range no get (usado pelo /dev-storage)
export function createTestBucket(): {
  bucket: R2Bucket
  objects: Map<string, StoredObject>
} {
  const objects = new Map<string, StoredObject>()

  const bucket = {
    head: async (key: string) => {
      const object = objects.get(key)
      return object ? { key, size: object.data.byteLength } : null
    },
    put: async (
      key: string,
      body: ReadableStream | ArrayBuffer | string | null,
      options?: { httpMetadata?: { contentType?: string } },
    ) => {
      const data = new Uint8Array(await new Response(body).arrayBuffer())
      objects.set(key, {
        data,
        contentType: options?.httpMetadata?.contentType,
      })
      return { key, size: data.byteLength }
    },
    get: async (key: string, options?: { range?: Headers }) => {
      const object = objects.get(key)
      if (!object) return null

      let offset = 0
      let length = object.data.byteLength
      const header = options?.range?.get('range')
      const match = header?.match(/^bytes=(\d+)-(\d*)$/)
      if (match) {
        offset = Number(match[1])
        const end = match[2] ? Number(match[2]) : object.data.byteLength - 1
        length = end - offset + 1
      }

      return {
        key,
        size: object.data.byteLength,
        httpEtag: '"test-etag"',
        range: match ? { offset, length } : undefined,
        body: new Response(object.data.slice(offset, offset + length)).body,
        writeHttpMetadata: (headers: Headers) => {
          if (object.contentType)
            headers.set('content-type', object.contentType)
        },
      }
    },
    delete: async (keys: string | Array<string>) => {
      for (const key of Array.isArray(keys) ? keys : [keys]) objects.delete(key)
    },
  }

  return { bucket: bucket as unknown as R2Bucket, objects }
}

export function createTestEnv(overrides: Partial<Bindings> = {}) {
  const { db, sqlite } = createTestDatabase()
  const { bucket, objects } = createTestBucket()
  const env: Bindings = {
    DB: db,
    MEDIA: bucket,
    STORAGE_MODE: 'r2',
    R2_BUCKET_NAME: 'pastel-media',
    ALLOWED_ORIGINS: 'http://localhost:5173',
    BOOTSTRAP_TOKEN: 'bootstrap-secret',
    R2_ACCOUNT_ID: 'account123',
    R2_ACCESS_KEY_ID: 'test-access-key',
    R2_SECRET_ACCESS_KEY: 'test-secret-key',
    LOCAL_SIGNING_SECRET: 'local-secret',
    ...overrides,
  }
  return { env, sqlite, objects }
}
