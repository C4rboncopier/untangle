export type ThemeName = 'dark' | 'light'

/** Cable colors, in the order new cables cycle through them. */
export const cableColors = [
  'orange',
  'teal',
  'blue',
  'yellow',
  'red',
  'green',
  'violet',
  'grey',
] as const
export type CableColor = (typeof cableColors)[number]

export interface Palette {
  canvas: string
  gridDot: string
  face: string
  edge: string
  text: string
  muted: string
  icon: string
  socketRing: string
  socketHole: string
  group: string
  groupEdge: string
  select: string
  guide: string
  good: string
  tie: string
  cableDepth: number
  cables: Record<CableColor, string>
}

export const palettes: Record<ThemeName, Palette> = {
  dark: {
    canvas: '#1a1b1d',
    gridDot: '#34373a',
    face: '#2b2e31',
    edge: '#3b3f43',
    text: '#eceeef',
    muted: '#aeb4b9',
    icon: '#b9bfc4',
    socketRing: '#4a4f54',
    socketHole: '#121314',
    group: '#212326',
    groupEdge: '#34383b',
    select: '#f3f5f6',
    guide: '#8f969c',
    good: '#f3f5f6',
    tie: '#0f1011',
    cableDepth: 0.55,
    cables: {
      orange: '#f07a2e',
      teal: '#2fb3a4',
      blue: '#4d8ff0',
      yellow: '#efc22f',
      red: '#e8504b',
      green: '#76b947',
      violet: '#a07ff0',
      grey: '#b4babf',
    },
  },
  light: {
    canvas: '#dcdfe0',
    gridDot: '#b6bbbe',
    face: '#f7f8f8',
    edge: '#c3c8cb',
    text: '#1b1e20',
    muted: '#50575c',
    icon: '#454b50',
    socketRing: '#a9b0b4',
    socketHole: '#33383b',
    group: '#d0d4d6',
    groupEdge: '#bcc2c5',
    select: '#15181a',
    guide: '#646c71',
    good: '#15181a',
    tie: '#24282a',
    cableDepth: 0.4,
    cables: {
      orange: '#d2570a',
      teal: '#0c7f74',
      blue: '#2162c4',
      yellow: '#a87800',
      red: '#c22f2b',
      green: '#437f22',
      violet: '#7148d0',
      grey: '#565d62',
    },
  },
}

/** Resolves a stored color key. Unknown keys fall back to grey rather than failing. */
export function cableHex(palette: Palette, key: string): string {
  return palette.cables[key as CableColor] ?? palette.cables.grey
}

export const isCableColor = (key: string): key is CableColor =>
  (cableColors as readonly string[]).includes(key)
