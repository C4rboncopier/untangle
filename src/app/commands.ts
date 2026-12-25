import { laneOrder, trunkTies } from '../document/holds'
import * as ops from '../document/ops'
import { bundleOf } from '../document/ops'
import type { Bundle, Doc, Id } from '../document/types'
import { download, fileName, pickFile } from './files'
import { applyProposal, proposeLayout } from './untangle'
import type { Workspace } from './workspace'

export interface Command {
  id: string
  label: string
  group: 'Edit' | 'Cables' | 'Arrange' | 'View' | 'Workspace'
  /** Shortcuts, as `mod+shift+z`. `mod` is Ctrl, or Cmd on a Mac. */
  keys?: readonly string[]
  /** Whether it can run now. Left out means always. */
  when?: (ws: Workspace) => boolean
  run: (ws: Workspace) => void
  /** Works while a layout proposal is open. */
  always?: boolean
}

const nodesPicked = (least: number) => (ws: Workspace) => ws.picked().nodes.length >= least
const cablesPicked = (least: number) => (ws: Workspace) => ws.picked().connections.length >= least
const anything = (ws: Workspace) => Object.keys(ws.doc.nodes).length > 0

let clipboard: { doc: Doc; ids: Id[]; pasted: number } | null = null

const toggleSide = (ws: Workspace, side: 'library' | 'outline') =>
  ws.ui.setState((s) => ({ side: s.side === side ? null : side }))

function placeCopies(ws: Workspace, label: string, copy: (d: Doc) => Id[]): void {
  const made = ws.store.transact(label, copy)
  if (made.length > 0) ws.select(made)
  else ws.notify('There is no room for these copies. This workspace is nearly full.')
}

function deleteSelected(ws: Workspace): void {
  const { nodes, connections, clips, ties, groups } = ws.picked()
  const count = nodes.length + connections.length + clips.length + ties.length + groups.length
  if (count === 0) return
  const label =
    count > 1
      ? 'Delete selection'
      : nodes.length
        ? 'Delete node'
        : connections.length
          ? 'Disconnect'
          : clips.length
            ? 'Remove clip'
            : ties.length
              ? 'Remove tie'
              : 'Ungroup'
  ws.store.transact(label, (d) => {
    for (const { connection, clip } of clips) ops.removeClip(d, connection.id, clip.id)
    for (const { bundle, tie } of ties) ops.removeTie(d, bundle.id, tie.id)
    for (const g of groups) ops.ungroup(d, g.id)
    ops.disconnect(
      d,
      connections.map((c) => c.id),
    )
    ops.removeNodes(
      d,
      nodes.map((n) => n.id),
    )
  })
  ws.sound('unplug')
}

/** The bundle the picked cables would join: that of a picked tie, or the only one they touch. */
function bundleToJoin(ws: Workspace): Bundle | null {
  const { connections, ties } = ws.picked()
  const touched = ties.length
    ? ties.map((t) => t.bundle)
    : connections.map((c) => bundleOf(ws.doc, c.id)).filter((b) => b !== undefined)
  const [bundle] = touched
  if (!bundle || touched.some((b) => b.id !== bundle.id)) return null
  return connections.some((c) => !bundle.members.includes(c.id)) ? bundle : null
}

function bundleSelected(ws: Workspace): void {
  const ids = ws.picked().connections.map((c) => c.id)
  const joined = bundleToJoin(ws)
  if (joined) {
    ws.store.transact('Add to bundle', (d) => {
      ops.addToBundle(d, joined.id, ids)
      const b = d.bundles[joined.id]
      b.members = laneOrder(d, b.members, b.ties[0].angle)
    })
    ws.sound('fasten')
    return
  }
  const shapes = ids.map((id) => ws.world.curve(id, 2))
  const ties = trunkTies(shapes)
  const made = ws.store.transact('Bundle cables', (d) =>
    ops.bundle(d, laneOrder(d, ids, ties[0].angle), ties),
  )
  if (made) ws.sound('fasten')
}

function toggleLock(ws: Workspace): void {
  const { nodes, clips, ties } = ws.picked()
  const all = [...nodes, ...clips.map((c) => c.clip), ...ties.map((t) => t.tie)]
  const locked = !all.every((i) => i.locked)
  ws.store.transact(locked ? 'Lock' : 'Unlock', (d) => {
    for (const n of nodes) ops.updateNode(d, n.id, { locked })
    for (const { connection, clip } of clips) ops.setClipLocked(d, connection.id, clip.id, locked)
    for (const { bundle, tie } of ties) ops.setTieLocked(d, bundle.id, tie.id, locked)
  })
}

function nudge(ws: Workspace, dx: number, dy: number): void {
  const { nodes, clips, ties, groups } = ws.picked()
  const grouped = groups.flatMap((g) => ops.membersOf(ws.doc, g.id))
  const ids = new Set([...nodes, ...grouped].map((n) => n.id))
  if (ids.size + clips.length + ties.length === 0) {
    ws.moveView((v) => v.panBy(-dx * 6, -dy * 6))
    return
  }
  ws.store.transact('Nudge', (d) => {
    ops.moveNodes(d, ids, dx, dy)
    for (const { connection, clip } of clips) {
      ops.moveClip(d, connection.id, clip.id, { x: clip.x + dx, y: clip.y + dy })
    }
    for (const { bundle, tie } of ties) {
      ops.moveTie(d, bundle.id, tie.id, { x: tie.x + dx, y: tie.y + dy })
    }
  })
}

const align = (edge: ops.Edge, label: string): Command => ({
  id: `align-${edge}`,
  label,
  group: 'Arrange',
  when: nodesPicked(2),
  run: (ws) =>
    ws.store.transact('Align nodes', (d) =>
      ops.alignNodes(
        d,
        ws.picked().nodes.map((n) => n.id),
        edge,
      ),
    ),
})

const step = (ws: Workspace) => ws.doc.settings.grid ?? 8

/** Everything the app can do, for shortcuts, menus and the command search alike. */
export const commands: Command[] = [
  {
    id: 'undo',
    label: 'Undo',
    group: 'Edit',
    keys: ['mod+z'],
    when: (ws) => ws.store.canUndo,
    run: (ws) => ws.store.undo(),
  },
  {
    id: 'redo',
    label: 'Redo',
    group: 'Edit',
    keys: ['mod+shift+z', 'mod+y'],
    when: (ws) => ws.store.canRedo,
    run: (ws) => ws.store.redo(),
  },
  {
    id: 'add-node',
    label: 'Add node',
    group: 'Edit',
    keys: ['n'],
    run: (ws) => ws.addNodeHere(ws.freeSpot()),
  },
  {
    id: 'library',
    label: 'Open node library',
    group: 'Edit',
    keys: ['a'],
    run: (ws) => toggleSide(ws, 'library'),
  },
  {
    id: 'rename',
    label: 'Rename',
    group: 'Edit',
    keys: ['enter', 'f2'],
    when: (ws) => ws.picked().nodes.length + ws.picked().groups.length === 1,
    run: (ws) => ws.ui.setState({ renaming: [...ws.selected][0] }),
  },
  {
    id: 'copy',
    label: 'Copy nodes',
    group: 'Edit',
    keys: ['mod+c'],
    when: nodesPicked(1),
    run: (ws) => {
      clipboard = { doc: ws.doc, ids: ws.picked().nodes.map((n) => n.id), pasted: 0 }
    },
  },
  {
    id: 'paste',
    label: 'Paste nodes',
    group: 'Edit',
    keys: ['mod+v'],
    when: () => clipboard !== null,
    run: (ws) => {
      const from = clipboard
      if (!from) return
      from.pasted++
      const by = from.pasted * 32
      placeCopies(ws, 'Paste', (d) => ops.duplicate(d, from.ids, by, by, from.doc))
    },
  },
  {
    id: 'duplicate',
    label: 'Duplicate nodes',
    group: 'Edit',
    keys: ['mod+d'],
    when: nodesPicked(1),
    run: (ws) => {
      const ids = ws.picked().nodes.map((n) => n.id)
      placeCopies(ws, 'Duplicate', (d) => ops.duplicate(d, ids, 32, 32))
    },
  },
  {
    id: 'delete',
    label: 'Delete selection',
    group: 'Edit',
    keys: ['delete', 'backspace'],
    when: (ws) => ws.selected.size > 0,
    run: deleteSelected,
  },
  {
    id: 'select-all',
    label: 'Select all nodes',
    group: 'Edit',
    keys: ['mod+a'],
    when: anything,
    run: (ws) => ws.select(Object.keys(ws.doc.nodes)),
  },
  {
    id: 'connect',
    label: 'Connect to a node',
    group: 'Cables',
    keys: ['c'],
    when: (ws) => Object.keys(ws.doc.nodes).length > 1,
    run: (ws) => ws.ui.setState({ dialog: 'connect' }),
  },
  {
    id: 'trace',
    label: 'Trace connections',
    group: 'Cables',
    keys: ['t'],
    when: (ws) => ws.ui.getState().trace || nodesPicked(1)(ws) || cablesPicked(1)(ws),
    run: (ws) => ws.ui.setState((s) => ({ trace: !s.trace })),
  },
  {
    id: 'bundle',
    label: 'Bundle cables',
    group: 'Cables',
    keys: ['b'],
    when: (ws) => cablesPicked(2)(ws) || bundleToJoin(ws) !== null,
    run: bundleSelected,
  },
  {
    id: 'unbundle',
    label: 'Take out of bundle',
    group: 'Cables',
    keys: ['shift+b'],
    when: (ws) => {
      const { connections, ties } = ws.picked()
      return ties.length > 0 || connections.some((c) => bundleOf(ws.doc, c.id))
    },
    run: (ws) => {
      const { connections, ties } = ws.picked()
      ws.store.transact('Unbundle', (d) => {
        for (const { bundle } of ties) ops.removeBundle(d, bundle.id)
        ops.unbundle(
          d,
          connections.map((c) => c.id),
        )
      })
      ws.sound('unplug')
    },
  },
  {
    id: 'reset-cable',
    label: 'Straighten cable',
    group: 'Cables',
    keys: ['r'],
    when: cablesPicked(1),
    run: (ws) => {
      const ids = ws.picked().connections.map((c) => c.id)
      ws.store.transact('Straighten cable', (d) => {
        for (const id of ids) ops.resetCable(d, id)
      })
    },
  },
  {
    id: 'raise-cable',
    label: 'Bring cable to front',
    group: 'Cables',
    when: cablesPicked(1),
    run: (ws) => {
      const ids = ws.picked().connections.map((c) => c.id)
      ws.store.transact('Bring to front', (d) => {
        for (const id of ids) ops.raiseCable(d, id)
      })
    },
  },
  {
    id: 'group',
    label: 'Group nodes',
    group: 'Arrange',
    keys: ['mod+g'],
    when: nodesPicked(1),
    run: (ws) => {
      const ids = ws.picked().nodes.map((n) => n.id)
      const id = ws.store.transact('Group', (d) => ops.groupNodes(d, ids, 'Group'))
      if (!id) return
      ws.select([id])
      ws.ui.setState({ renaming: id })
    },
  },
  {
    id: 'ungroup',
    label: 'Ungroup',
    group: 'Arrange',
    keys: ['mod+shift+g'],
    when: (ws) => {
      const { groups, nodes } = ws.picked()
      return groups.length > 0 || nodes.some((n) => n.groupId)
    },
    run: (ws) => {
      const { groups, nodes } = ws.picked()
      ws.store.transact('Ungroup', (d) => {
        for (const g of groups) ops.ungroup(d, g.id)
        ops.leaveGroup(
          d,
          nodes.map((n) => n.id),
        )
      })
    },
  },
  {
    id: 'lock',
    label: 'Lock or unlock',
    group: 'Arrange',
    keys: ['l'],
    when: (ws) => {
      const { nodes, clips, ties } = ws.picked()
      return nodes.length + clips.length + ties.length > 0
    },
    run: toggleLock,
  },
  align('left', 'Align left edges'),
  align('center', 'Align centers'),
  align('right', 'Align right edges'),
  align('top', 'Align top edges'),
  align('middle', 'Align middles'),
  align('bottom', 'Align bottom edges'),
  ...(['x', 'y'] as const).map(
    (axis): Command => ({
      id: `distribute-${axis}`,
      label: axis === 'x' ? 'Space evenly across' : 'Space evenly down',
      group: 'Arrange',
      when: nodesPicked(3),
      run: (ws) =>
        ws.store.transact('Space evenly', (d) =>
          ops.distributeNodes(
            d,
            ws.picked().nodes.map((n) => n.id),
            axis,
          ),
        ),
    }),
  ),
  {
    id: 'untangle',
    label: 'Untangle',
    group: 'Arrange',
    keys: ['u'],
    when: (ws) => Object.keys(ws.doc.nodes).length > 1,
    run: proposeLayout,
  },
  {
    id: 'apply-layout',
    label: 'Keep this layout',
    group: 'Arrange',
    always: true,
    when: (ws) => ws.ui.getState().proposal?.state === 'ready',
    run: applyProposal,
  },
  {
    id: 'grid',
    label: 'Snap to grid',
    group: 'Arrange',
    keys: ['g'],
    run: (ws) =>
      ws.store.transact('Grid', (d) => {
        d.settings.grid = d.settings.grid === null ? 16 : null
      }),
  },
  {
    id: 'zoom-in',
    label: 'Zoom in',
    group: 'View',
    keys: ['+', '=', 'mod+=', 'mod++'],
    always: true,
    run: (ws) => ws.zoomBy(1.25),
  },
  {
    id: 'zoom-out',
    label: 'Zoom out',
    group: 'View',
    keys: ['-', 'mod+-'],
    always: true,
    run: (ws) => ws.zoomBy(0.8),
  },
  {
    id: 'zoom-reset',
    label: 'Zoom to 100%',
    group: 'View',
    keys: ['0', 'mod+0'],
    always: true,
    run: (ws) => ws.zoomBy(1 / ws.view.zoom),
  },
  {
    id: 'fit',
    label: 'Fit everything',
    group: 'View',
    keys: ['shift+1'],
    always: true,
    when: anything,
    run: (ws) => ws.fit(),
  },
  {
    id: 'fit-selection',
    label: 'Fit selection',
    group: 'View',
    keys: ['shift+2'],
    when: nodesPicked(1),
    run: (ws) => ws.fit(ws.picked().nodes),
  },
  {
    id: 'outline',
    label: 'Outline',
    group: 'View',
    keys: ['o'],
    run: (ws) => toggleSide(ws, 'outline'),
  },
  {
    id: 'commands',
    label: 'Find or run',
    group: 'View',
    keys: ['mod+k', '/'],
    run: (ws) => ws.ui.setState({ dialog: 'commands' }),
  },
  {
    id: 'shortcuts',
    label: 'Keyboard shortcuts',
    group: 'View',
    keys: ['?', 'shift+?', 'shift+/'],
    run: (ws) => ws.ui.setState({ dialog: 'shortcuts' }),
  },
  {
    id: 'settings',
    label: 'Settings',
    group: 'View',
    keys: ['mod+,'],
    run: (ws) => ws.ui.setState({ dialog: 'settings' }),
  },
  {
    id: 'new-workspace',
    label: 'New workspace',
    group: 'Workspace',
    run: (ws) => ws.session.create(),
  },
  {
    id: 'workspaces',
    label: 'All workspaces',
    group: 'Workspace',
    keys: ['mod+o'],
    run: (ws) => ws.ui.setState({ dialog: 'workspaces' }),
  },
  {
    id: 'duplicate-workspace',
    label: 'Duplicate workspace',
    group: 'Workspace',
    run: (ws) => ws.session.duplicate(ws.doc.id),
  },
  {
    id: 'analysis',
    label: 'Overview',
    group: 'Workspace',
    when: anything,
    run: (ws) => ws.ui.setState({ dialog: 'analysis' }),
  },
  {
    id: 'versions',
    label: 'Earlier versions',
    group: 'Workspace',
    run: (ws) => ws.ui.setState({ dialog: 'versions' }),
  },
  {
    id: 'save',
    label: 'Save now',
    group: 'Workspace',
    keys: ['mod+s'],
    run: async (ws) => {
      await ws.session.save()
      if (ws.session.state.getState().saving === 'saved' && ws.session.library.lasting) {
        ws.notify('Saved in this browser. This also happens by itself as you work.')
      }
    },
  },
  {
    id: 'export',
    label: 'Export as a file',
    group: 'Workspace',
    keys: ['mod+shift+s'],
    run: (ws) => {
      const text = ws.session.exportText()
      const file = new Blob([text], { type: 'application/json' })
      download(fileName(ws.doc.name, 'untangle.json'), file)
    },
  },
  {
    id: 'export-image',
    label: 'Export as an image',
    group: 'Workspace',
    when: anything,
    run: async (ws) => {
      const image = await ws.scene.picture()
      if (image) download(fileName(ws.doc.name, 'png'), image)
      else ws.notify('The image could not be made. The workspace may be too large.')
    },
  },
  {
    id: 'import',
    label: 'Open a file',
    group: 'Workspace',
    run: pickFile,
  },
  ...(
    [
      ['arrowleft', -1, 0],
      ['arrowright', 1, 0],
      ['arrowup', 0, -1],
      ['arrowdown', 0, 1],
    ] as const
  ).map(
    ([key, x, y]): Command => ({
      id: `nudge-${key}`,
      label: `Move ${key.slice(5)}`,
      group: 'Arrange',
      keys: [key, `shift+${key}`],
      run: (ws) => {
        const by = step(ws)
        nudge(ws, x * by, y * by)
      },
    }),
  ),
]

export const command = (id: string): Command => {
  const found = commands.find((c) => c.id === id)
  if (!found) throw new Error(`No command called ${id}`)
  return found
}

export const canRun = (ws: Workspace, c: Command): boolean =>
  (c.always || !ws.ui.getState().proposal) && (c.when?.(ws) ?? true)

export function run(ws: Workspace, id: string): void {
  const c = command(id)
  if (canRun(ws, c)) c.run(ws)
}
