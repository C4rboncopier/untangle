import * as z from 'zod'
import { findProblems } from '../document/check'
import { MAX_CONNECTIONS, MAX_NODES } from '../document/rules'
import type { Doc } from '../document/types'
import { cableColors } from '../render/palette'

// Zod would otherwise build faster checks as code from text, which the content policy forbids.
z.config({ jitless: true })

/** The only version so far. A new one needs a step in `migrate` and a note in docs/SCHEMA.md. */
export const SCHEMA = 1
export const MAX_FILE_BYTES = 10 * 1024 * 1024

export type ReadResult = { ok: true; doc: Doc } | { ok: false; reason: string }

/** Far beyond any real diagram, but small enough that arithmetic stays exact. */
const coordinate = z.number().min(-1e7).max(1e7)
const size = z.number().positive().max(1e5)
// Looking up an id such as "constructor" in a plain object would find part of the language.
const id = z
  .string()
  .regex(/^[\w-]{1,64}$/)
  .refine((s) => !(s in {}))
const name = z.string().max(400)
const text = z.string().max(20_000)
const meta = z.record(
  z
    .string()
    .regex(/^(?!__proto__$)/)
    .max(200),
  text,
)
const point = z.object({ x: coordinate, y: coordinate })
const clip = z.object({ id, x: coordinate, y: coordinate, locked: z.boolean() })
const end = z.object({ nodeId: id, portId: id })
const color = z.enum(cableColors)

const port = z.object({
  id,
  name,
  side: z.enum(['left', 'right', 'top', 'bottom']),
  dir: z.enum(['in', 'out', 'both']),
  type: name,
  capacity: z.number().int().positive().nullable(),
})
const node = z.object({
  id,
  preset: name,
  name,
  description: text,
  x: coordinate,
  y: coordinate,
  w: size,
  h: size,
  color: color.or(z.literal('')).catch(''),
  icon: name,
  locked: z.boolean(),
  groupId: id.nullable(),
  ports: z.array(port).max(200),
  meta,
})
const connection = z.object({
  id,
  from: end,
  to: end,
  directed: z.boolean(),
  label: name,
  color: color.catch('grey'),
  category: name,
  cable: z.object({
    path: z.array(point).max(64),
    slack: z.number().min(0).max(2).nullable(),
    clips: z.array(clip).max(200),
  }),
  meta,
})
const bundle = z.object({
  id,
  name,
  ties: z.array(clip.extend({ angle: z.number() })).max(200),
  members: z.array(id).max(MAX_CONNECTIONS),
})

/** Items filed under their own id. */
const filed = <T extends z.ZodType<{ id: string }>>(item: T) =>
  z
    .record(id, item)
    .refine((all) => Object.entries(all).every(([key, value]) => key === value.id), {
      message: 'an item is filed under the wrong id',
    })

const document = z.object({
  schema: z.literal(SCHEMA),
  id,
  name,
  createdAt: z.string().max(40),
  updatedAt: z.string().max(40),
  nodes: filed(node),
  connections: filed(connection),
  groups: filed(z.object({ id, name, color: name })),
  bundles: filed(bundle),
  cableOrder: z.array(id).max(MAX_CONNECTIONS),
  settings: z.object({
    grid: z.number().min(2).max(500).nullable(),
    slack: z.number().min(0).max(2),
  }),
  viewport: z.object({ x: coordinate, y: coordinate, zoom: z.number().min(0.01).max(20) }),
})

const no = (reason: string): ReadResult => ({ ok: false, reason })
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export function writeFileText(doc: Doc): string {
  return JSON.stringify(doc)
}

/** Reads a workspace from the text of a file. Nothing in it is trusted. */
export function readFileText(source: string): ReadResult {
  let raw: unknown
  try {
    raw = JSON.parse(source)
  } catch {
    return no('This is not an Untangle file.')
  }
  return readDoc(raw)
}

/** Checks a workspace that came from outside the running app. */
export function readDoc(raw: unknown): ReadResult {
  if (!isObject(raw) || typeof raw.schema !== 'number') return no('This is not an Untangle file.')
  if (raw.schema > SCHEMA) return no('This file was made with a newer version of Untangle.')
  // Counted before checking, so an enormous file is turned away quickly.
  if (isObject(raw.nodes) && Object.keys(raw.nodes).length > MAX_NODES) {
    return no('This workspace has more than 2,000 nodes, which is too many.')
  }
  if (isObject(raw.connections) && Object.keys(raw.connections).length > MAX_CONNECTIONS) {
    return no('This workspace has more than 5,000 connections, which is too many.')
  }
  const result = document.safeParse(migrate(raw))
  if (!result.success) {
    const [issue] = result.error.issues
    const where = issue.path.join(' > ') || 'the top level'
    return no(`The file is damaged at ${where}.`)
  }
  const doc = result.data as Doc
  const [problem] = findProblems(doc)
  return problem ? no(`The file is damaged: ${problem}.`) : { ok: true, doc }
}

/** Brings older documents up to date, one version at a time. */
function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  return raw
}
