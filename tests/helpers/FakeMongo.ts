import { setImmediate as yieldToOthers } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'
import { BSON } from 'bson'
import { MongoBulkWriteError, MongoServerError, WriteError, type BulkWriteResult, type Db } from 'mongodb'

type Doc = Record<string, unknown>

// A small in-process stand-in, not MongoDB. Every call yields before it runs and
// then runs in one step, so overlapping callers interleave between operations
// while single-document updates and unique keys stay atomic, as on the server.
class FakeCollection {
  docs: Doc[] = []
  unique: string[][] = [['_id']]

  private copy(doc: Doc): Doc {
    return BSON.deserialize(BSON.serialize(doc, { ignoreUndefined: false }))
  }

  private value(doc: Doc, path: string): unknown {
    return path.split('.').reduce<unknown>((value, key) => (value as Doc | null | undefined)?.[key], doc)
  }

  private matches(doc: Doc, filter: Doc): boolean {
    return Object.entries(filter).every(([path, wanted]) => {
      if (path === '$or') return (wanted as Doc[]).some(option => this.matches(doc, option))
      const actual = this.value(doc, path)
      const same = (value: unknown) => value == null ? actual == null : isDeepStrictEqual(actual, value)
      const operators = wanted && Object.getPrototypeOf(wanted) === Object.prototype
        ? Object.entries(wanted as Doc).filter(([key]) => key.startsWith('$')) : []
      if (!operators.length) return same(this.copy({ wanted }).wanted)
      return operators.every(([operator, value]) => {
        switch (operator) {
          case '$in': return (value as unknown[]).some(same)
          case '$ne': return !same(value)
          case '$gt': return actual != null && (actual as number) > (value as number)
          case '$gte': return actual != null && (actual as number) >= (value as number)
          case '$regex': return typeof actual === 'string' && new RegExp(value as string, (wanted as Doc).$options as string).test(actual)
          case '$options': return true
          case '$lt': return actual != null && (actual as number) < (value as number)
          case '$lte': return actual != null && (actual as number) <= (value as number)
          case '$exists': return value ? actual !== undefined : actual === undefined
          default: throw new Error(`FakeMongo does not support ${operator}`)
        }
      })
    })
  }

  private taken(doc: Doc, except?: Doc): boolean {
    return this.unique.some(paths => {
      const key = paths.map(path => this.value(doc, path) ?? null)
      if (key.every(part => part === null)) return false
      return this.docs.some(other => other !== except && isDeepStrictEqual(key, paths.map(path => this.value(other, path) ?? null)))
    })
  }

  private add(input: Doc) {
    const doc = this.copy(input)
    if (this.taken(doc)) throw new MongoServerError({ message: 'E11000 duplicate key error', code: 11000 })
    this.docs.push(doc)
  }

  private change(doc: Doc, update: Doc, inserting = false) {
    for (const [operator, fields] of Object.entries(update)) {
      for (const [path, value] of Object.entries(this.copy(fields as Doc))) {
        if (path.includes('.')) throw new Error('FakeMongo only updates top-level fields')
        switch (operator) {
          case '$set': doc[path] = value; break
          case '$setOnInsert': if (inserting) doc[path] = value; break
          case '$inc': doc[path] = Number(doc[path] ?? 0) + Number(value); break
          case '$unset': delete doc[path]; break
          default: throw new Error(`FakeMongo does not support ${operator}`)
        }
      }
    }
  }

  async createIndex(keys: Doc, options: { unique?: boolean } = {}) {
    if (options.unique) this.unique.push(Object.keys(keys))
    return Object.keys(keys).join('_')
  }

  // Just the stages and expressions the app uses.
  aggregate(stages: Doc[]) {
    const read = (doc: Doc, expression: unknown): unknown => {
      if (typeof expression === 'string' && expression.startsWith('$')) return this.value(doc, expression.slice(1))
      if (!expression || typeof expression !== 'object') return expression
      const { $substrBytes: slice } = expression as { $substrBytes?: [string, number, number] }
      if (slice) return String(read(doc, slice[0])).slice(slice[1], slice[1] + slice[2])
      // Like MongoDB, a missing value leaves its key out.
      return Object.fromEntries(Object.entries(expression).map(([key, value]) => [key, read(doc, value)]).filter(([, value]) => value !== undefined))
    }
    return { toArray: async () => {
      await yieldToOthers()
      return stages.reduce<Doc[]>((docs, stage) => {
        const [[name, body]] = Object.entries(stage)
        switch (name) {
          case '$match': return docs.filter(doc => this.matches(doc, body as Doc))
          case '$limit': return docs.slice(0, body as number)
          case '$group': {
            const { _id, ...sums } = body as Record<string, { $sum: unknown }>
            const groups = new Map<string, Doc>()
            for (const doc of docs) {
              const id = read(doc, _id)
              const key = JSON.stringify(id)
              const group: Doc = groups.get(key) ?? { _id: id }
              for (const [field, { $sum }] of Object.entries(sums)) group[field] = Number(group[field] ?? 0) + Number(read(doc, $sum) ?? 0)
              groups.set(key, group)
            }
            return [...groups.values()]
          }
          default: throw new Error(`FakeMongo does not support ${name}`)
        }
      }, this.docs.map(doc => this.copy(doc)))
    } }
  }

  find(filter: Doc = {}) {
    let order: Array<[string, number]> = []
    let [skipped, most] = [0, Infinity]
    const cursor = {
      skip: (count: number) => { skipped = count; return cursor },
      limit: (count: number) => { most = count; return cursor },
      maxTimeMS: () => cursor,
      sort: (keys: Record<string, number>) => { order = Object.entries(keys); return cursor },
      toArray: async () => {
        await yieldToOthers()
        return this.docs.filter(doc => this.matches(doc, filter)).map(doc => this.copy(doc)).sort((a, b) => {
          for (const [path, direction] of order) {
            const [left, right] = [this.value(a, path), this.value(b, path)] as [string, string]
            if (left !== right) return (left < right ? -1 : 1) * direction
          }
          return 0
        }).slice(skipped, skipped + most)
      },
    }
    return cursor
  }

  async findOne(filter: Doc) {
    await yieldToOthers()
    const doc = this.docs.find(entry => this.matches(entry, filter))
    return doc ? this.copy(doc) : null
  }

  async countDocuments(filter: Doc = {}) {
    await yieldToOthers()
    return this.docs.filter(doc => this.matches(doc, filter)).length
  }

  async insertOne(doc: Doc) {
    await yieldToOthers()
    this.add(doc)
    return { acknowledged: true, insertedId: doc._id }
  }

  async insertMany(docs: Doc[], { ordered = true } = {}) {
    await yieldToOthers()
    const errors: WriteError[] = []
    for (const [index, doc] of docs.entries()) {
      try { this.add(doc) } catch (error) {
        errors.push(new WriteError({ index, code: (error as MongoServerError).code as number, errmsg: 'duplicate', errInfo: {}, op: doc }))
        if (ordered) break
      }
    }
    if (errors.length) {
      throw new MongoBulkWriteError({ message: 'E11000 duplicate key error', code: 11000, writeErrors: errors }, {} as BulkWriteResult)
    }
    return { acknowledged: true, insertedCount: docs.length }
  }

  async findOneAndUpdate(filter: Doc, update: Doc, { upsert = false } = {}) {
    await yieldToOthers()
    let doc = this.docs.find(entry => this.matches(entry, filter))
    if (doc) {
      const next = this.copy(doc)
      this.change(next, update)
      if (this.taken(next, doc)) throw new MongoServerError({ message: 'E11000 duplicate key error', code: 11000 })
      this.docs[this.docs.indexOf(doc)] = doc = next
    }
    else if (upsert) {
      doc = this.copy(Object.fromEntries(Object.entries(filter).filter(([key]) => !key.includes('.'))))
      this.change(doc, update, true)
      this.add(doc)
    }
    return doc ? this.copy(doc) : null
  }

  async updateOne(filter: Doc, update: Doc, options: { upsert?: boolean } = {}) {
    const existed = this.docs.some(entry => this.matches(entry, filter))
    const doc = await this.findOneAndUpdate(filter, update, options)
    return { acknowledged: true, matchedCount: doc && existed ? 1 : 0, modifiedCount: doc && existed ? 1 : 0 }
  }

  async updateMany(filter: Doc, update: Doc) {
    await yieldToOthers()
    const found = this.docs.filter(doc => this.matches(doc, filter))
    for (const doc of found) this.change(doc, update)
    return { acknowledged: true, matchedCount: found.length, modifiedCount: found.length }
  }

  async replaceOne(filter: Doc, next: Doc, { upsert = false } = {}) {
    await yieldToOthers()
    const index = this.docs.findIndex(entry => this.matches(entry, filter))
    if (index < 0) {
      if (upsert) this.add('_id' in filter ? { _id: filter._id, ...next } : next)
      return { acknowledged: true, matchedCount: 0, modifiedCount: 0 }
    }
    this.docs[index] = this.copy({ _id: this.docs[index]._id, ...next })
    return { acknowledged: true, matchedCount: 1, modifiedCount: 1 }
  }

  async deleteMany(filter: Doc) {
    await yieldToOthers()
    const before = this.docs.length
    this.docs = this.docs.filter(doc => !this.matches(doc, filter))
    return { acknowledged: true, deletedCount: before - this.docs.length }
  }

  async deleteOne(filter: Doc) {
    await yieldToOthers()
    const index = this.docs.findIndex(doc => this.matches(doc, filter))
    if (index >= 0) this.docs.splice(index, 1)
    return { acknowledged: true, deletedCount: index >= 0 ? 1 : 0 }
  }
}

export class FakeMongo {
  private readonly collections = new Map<string, FakeCollection>()
  private transactionQueue: Promise<void> = Promise.resolve()

  // This stand-in serializes callbacks. It does not model MongoDB rollback or retries.
  readonly client = {
    startSession: () => ({
      withTransaction: async <T>(work: () => Promise<T>) => {
        const previous = this.transactionQueue
        let release!: () => void
        this.transactionQueue = new Promise<void>(resolve => { release = resolve })
        await previous
        try { return await work() } finally { release() }
      },
      endSession: async () => undefined,
    }),
  }

  collection(name: string): FakeCollection {
    let found = this.collections.get(name)
    if (!found) this.collections.set(name, found = new FakeCollection())
    return found
  }

  get db(): Db {
    return this as unknown as Db
  }
}
