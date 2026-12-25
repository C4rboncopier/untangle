export type Id = string

export interface Point {
  x: number
  y: number
}

export type Side = 'left' | 'right' | 'top' | 'bottom'
export type PortDir = 'in' | 'out' | 'both'

export interface Port {
  id: Id
  name: string
  side: Side
  dir: PortDir
  /** Free text such as "ethernet". Empty accepts anything. */
  type: string
  /** Most cables this port takes. Null means no limit. */
  capacity: number | null
}

export interface Node {
  id: Id
  /** Name of the preset it came from. Only a label: presets can change without touching nodes. */
  preset: string
  name: string
  description: string
  x: number
  y: number
  w: number
  h: number
  /** Key of a cable colour used for the node's marker, or empty for none. */
  color: string
  icon: string
  locked: boolean
  groupId: Id | null
  ports: Port[]
  meta: Record<string, string>
}

export interface End {
  nodeId: Id
  portId: Id
}

export interface Clip extends Point {
  id: Id
  locked: boolean
}

export interface Connection {
  id: Id
  from: End
  to: End
  directed: boolean
  label: string
  /** Key of a cable colour. */
  color: string
  category: string
  cable: {
    /** Resting shape, port to port, 16 points or fewer. Empty means lay it fresh. */
    path: Point[]
    /** Spare length when laid, as a share of the distance. Null uses the workspace setting. */
    slack: number | null
    /** In order from `from` to `to`. */
    clips: Clip[]
  }
  meta: Record<string, string>
}

export interface Group {
  id: Id
  name: string
  color: string
}

/** Cables running side by side through shared ties. Each stays its own connection. */
export interface Bundle {
  id: Id
  name: string
  /** In order along the bundle. `angle` is the direction the cables run through the tie. */
  ties: (Clip & { angle: number })[]
  /** Connection ids in lane order. */
  members: Id[]
}

export interface Doc {
  schema: 1
  id: Id
  name: string
  createdAt: string
  updatedAt: string
  nodes: Record<Id, Node>
  connections: Record<Id, Connection>
  groups: Record<Id, Group>
  bundles: Record<Id, Bundle>
  /** Connection ids, bottom to top. */
  cableOrder: Id[]
  settings: {
    /** Grid spacing in px, or null for no grid snapping. */
    grid: number | null
    slack: number
    /** Whether cables bend around nodes. */
    collide: boolean
  }
  viewport: { x: number; y: number; zoom: number }
}

/** What a new node is made from. Presets are plain data of this shape. */
export interface NodeTemplate {
  preset: string
  name: string
  icon: string
  color?: string
  ports: Omit<Port, 'id'>[]
}
