import type { NodeTemplate, Port, PortDir, Side } from '../document/types'

type PortSpec = Omit<Port, 'id'>

const port =
  (dir: PortDir, side: Side) =>
  (name: string, type = '', capacity: number | null = null): PortSpec => ({
    name,
    side,
    dir,
    type,
    capacity,
  })
const input = port('in', 'left')
const output = port('out', 'right')
/** Physical network jacks: either direction, one cable each. */
const jack = (side: Side, name: string): PortSpec => port('both', side)(name, 'ethernet', 1)
const jacks = (count: number): PortSpec[] =>
  Array.from({ length: count }, (_, i) => jack(i % 2 ? 'right' : 'left', `Port ${i + 1}`))

export const genericNode: NodeTemplate = {
  preset: 'node',
  name: 'Node',
  icon: 'box',
  ports: [input('In'), output('Out')],
}

export interface PresetGroup {
  name: string
  items: NodeTemplate[]
}

/** The node library. Adding an entry here is all a new preset needs. */
export const presetGroups: PresetGroup[] = [
  {
    name: 'General',
    items: [
      genericNode,
      {
        preset: 'junction',
        name: 'Junction',
        icon: 'split',
        ports: [input('In'), output('A'), output('B'), output('C')],
      },
      {
        preset: 'task',
        name: 'Task',
        icon: 'square-check',
        ports: [input('Needs'), output('Done')],
      },
      {
        preset: 'decision',
        name: 'Decision',
        icon: 'diamond',
        ports: [input('Question'), output('Yes'), output('No')],
      },
      { preset: 'idea', name: 'Idea', icon: 'lightbulb', ports: [input('From'), output('To')] },
    ],
  },
  {
    name: 'Software',
    items: [
      {
        preset: 'app',
        name: 'Application',
        icon: 'app-window',
        ports: [input('Events'), output('Requests'), output('Sign-in')],
      },
      {
        preset: 'api',
        name: 'API',
        icon: 'webhook',
        ports: [input('Requests'), input('Auth'), output('Data'), output('Events')],
      },
      {
        preset: 'module',
        name: 'Module',
        icon: 'blocks',
        ports: [input('Imports'), output('Exports')],
      },
      {
        preset: 'database',
        name: 'Database',
        icon: 'database',
        ports: [input('Queries'), output('Replica')],
      },
      {
        preset: 'queue',
        name: 'Queue',
        icon: 'list-ordered',
        ports: [input('Publish'), output('Subscribe')],
      },
      {
        preset: 'storage',
        name: 'Storage',
        icon: 'hard-drive',
        ports: [input('Files'), output('Links')],
      },
      {
        preset: 'service',
        name: 'External service',
        icon: 'cloud',
        ports: [input('Calls'), output('Callbacks')],
      },
    ],
  },
  {
    name: 'Network',
    items: [
      {
        preset: 'router',
        name: 'Router',
        icon: 'router',
        ports: [jack('left', 'WAN'), jack('right', 'LAN 1'), jack('right', 'LAN 2')],
      },
      { preset: 'switch', name: 'Switch', icon: 'network', ports: jacks(8) },
      {
        preset: 'firewall',
        name: 'Firewall',
        icon: 'shield',
        ports: [jack('left', 'Outside'), jack('right', 'Inside'), jack('right', 'DMZ')],
      },
      { preset: 'server', name: 'Server', icon: 'server', ports: [jack('left', 'Ethernet')] },
      { preset: 'computer', name: 'Computer', icon: 'monitor', ports: [jack('left', 'Ethernet')] },
      { preset: 'access', name: 'Access point', icon: 'wifi', ports: [jack('left', 'Uplink')] },
    ],
  },
]

export const presets: NodeTemplate[] = presetGroups.flatMap((g) => g.items)
