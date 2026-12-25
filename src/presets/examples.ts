import {
  addClip,
  addNode,
  bundle,
  connect,
  createDoc,
  createNode,
  groupNodes,
} from '../document/ops'
import type { Doc, End, Id, Side } from '../document/types'
import { presets } from './nodes'

/** A ready-made workspace, written as data. */
export interface Example {
  name: string
  about: string
  /** By a short key: preset, name, position, and what differs from the preset. */
  nodes: Record<string, [preset: string, name: string, x: number, y: number, extra?: Extra]>
  /** `node.Port > node.Port`, color, label. */
  wires: [ends: string, color: string, label?: string][]
  groups?: Record<string, string[]>
  /** `wires` are places in the list above. */
  bundles?: { name: string; wires: number[]; ties: [x: number, y: number, angle: number][] }[]
  clips?: [wire: number, x: number, y: number][]
}

interface Extra {
  color?: string
  description?: string
  /** Puts every port on one side. */
  side?: Side
  meta?: Record<string, string>
}

export const examples: Example[] = [
  {
    name: 'Shop backend',
    about: 'How a small online shop fits together',
    nodes: {
      web: ['app', 'Web shop', 0, 60, { color: 'blue', description: 'What customers see.' }],
      phone: ['app', 'Phone app', 0, 260, { color: 'blue' }],
      login: [
        'service',
        'Sign-in provider',
        330,
        400,
        { description: 'Holds the passwords, so the shop does not have to.' },
      ],
      gateway: [
        'api',
        'Gateway',
        380,
        130,
        { color: 'orange', description: 'The only part the outside can reach.' },
      ],
      catalog: ['module', 'Catalog', 780, 0],
      orders: ['module', 'Orders', 780, 120, { meta: { Owner: 'Checkout team' } }],
      billing: ['module', 'Billing', 780, 240],
      db: [
        'database',
        'Postgres',
        1140,
        110,
        { color: 'teal', meta: { Version: '17', Backups: 'Every night' } },
      ],
      events: ['queue', 'Order events', 780, 420, { color: 'violet' }],
      mail: ['service', 'Email sender', 1140, 420],
    },
    wires: [
      ['web.Requests > gateway.Requests', 'blue'],
      ['phone.Requests > gateway.Requests', 'blue'],
      ['web.Sign-in > login.Calls', 'grey'],
      ['phone.Sign-in > login.Calls', 'grey'],
      ['login.Callbacks > gateway.Auth', 'grey', 'Token'],
      ['gateway.Data > catalog.Imports', 'orange'],
      ['gateway.Data > orders.Imports', 'orange'],
      ['gateway.Data > billing.Imports', 'orange'],
      ['catalog.Exports > db.Queries', 'teal'],
      ['orders.Exports > db.Queries', 'teal', 'SQL'],
      ['billing.Exports > db.Queries', 'teal'],
      ['gateway.Events > events.Publish', 'violet'],
      ['events.Subscribe > mail.Calls', 'violet', 'Receipts'],
    ],
    groups: { Services: ['catalog', 'orders', 'billing'] },
  },
  {
    name: 'Office network',
    about: 'What is plugged into what, with the desk cables tied together',
    nodes: {
      modem: ['router', 'Modem', 0, 120, { description: 'Belongs to the provider.' }],
      firewall: ['firewall', 'Firewall', 290, 120, { color: 'red' }],
      switch: ['switch', 'Main switch', 640, 100, { color: 'blue', meta: { Location: 'Closet' } }],
      web: ['server', 'Web server', 640, 330, { color: 'orange' }],
      files: ['server', 'File server', 290, 330, { side: 'right', meta: { Disks: '4 x 8 TB' } }],
      desk1: ['computer', 'Front desk', 1180, 0],
      desk2: ['computer', 'Workshop', 1180, 100],
      desk3: ['computer', 'Meeting room', 1180, 200],
      wifi: ['access', 'Wi-Fi', 1180, 300, { color: 'green' }],
    },
    wires: [
      ['modem.LAN 1 > firewall.Outside', 'red', 'Internet'],
      ['firewall.Inside > switch.Port 1', 'blue'],
      ['firewall.DMZ > web.Ethernet', 'orange'],
      ['files.Ethernet > switch.Port 5', 'yellow'],
      ['switch.Port 2 > desk1.Ethernet', 'grey'],
      ['switch.Port 4 > desk2.Ethernet', 'grey'],
      ['switch.Port 6 > desk3.Ethernet', 'grey'],
      ['switch.Port 8 > wifi.Uplink', 'green'],
    ],
    groups: { Closet: ['switch', 'web'] },
    bundles: [
      {
        name: 'Desk run',
        wires: [4, 5, 6, 7],
        ties: [
          [900, 188, 0],
          [1050, 188, 0],
        ],
      },
    ],
  },
]

export function buildExample(example: Example): Doc {
  const doc = createDoc(example.name)
  const ids: Record<string, Id> = {}
  for (const [key, [preset, name, x, y, extra = {}]] of Object.entries(example.nodes)) {
    const template = presets.find((p) => p.preset === preset)
    if (!template) throw new Error(`No preset called ${preset}`)
    const { side, ...fields } = extra
    const ports = side ? template.ports.map((p) => ({ ...p, side })) : template.ports
    ids[key] = addNode(doc, { ...createNode({ ...template, ports }, { x, y }), ...fields, name })
  }
  const end = (text: string): End => {
    const [key, port] = text.split('.')
    const node = doc.nodes[ids[key]]
    const found = node?.ports.find((p) => p.name === port)
    if (!found) throw new Error(`No port called ${text}`)
    return { nodeId: node.id, portId: found.id }
  }
  const wires = example.wires.map(([ends, color, label = '']) => {
    const [from, to] = ends.split(' > ')
    const id = connect(doc, end(from), end(to), color)
    if (!id) throw new Error(`${ends} does not fit`)
    doc.connections[id].label = label
    return id
  })
  for (const [name, keys] of Object.entries(example.groups ?? {})) {
    groupNodes(
      doc,
      keys.map((k) => ids[k]),
      name,
    )
  }
  for (const b of example.bundles ?? []) {
    const id = bundle(
      doc,
      b.wires.map((w) => wires[w]),
      b.ties.map(([x, y, angle]) => ({ x, y, angle })),
    )
    if (id) doc.bundles[id].name = b.name
  }
  for (const [wire, x, y] of example.clips ?? []) {
    addClip(doc, wires[wire], { x, y }, doc.connections[wires[wire]].cable.clips.length)
  }
  return doc
}
