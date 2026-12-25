export type ThemeName = 'dark' | 'light'

/**
 * Cable colors, in the order new cables cycle through them. Neighboring hues differ in lightness, so
 * they stay apart with any kind of color blindness. The tests measure it.
 */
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

const palettes: Record<ThemeName, Palette> = {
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
      orange: '#e36e16',
      teal: '#30afa0',
      blue: '#3c7bd8',
      yellow: '#fecf30',
      red: '#d23e3e',
      green: '#86c464',
      violet: '#ab8bfa',
      grey: '#c3c7ca',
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
    group: '#d2d6d8',
    groupEdge: '#bcc2c5',
    select: '#15181a',
    guide: '#646c71',
    good: '#15181a',
    tie: '#24282a',
    cableDepth: 0.4,
    cables: {
      orange: '#da5305',
      teal: '#128176',
      blue: '#215db6',
      yellow: '#99793a',
      red: '#c0312d',
      green: '#306707',
      violet: '#744ad5',
      grey: '#575f65',
    },
  },
}

/** What changes when more contrast is asked for: outlines and small text, mostly. */
const contrasted: Record<ThemeName, Partial<Palette>> = {
  dark: {
    canvas: '#0b0c0d',
    face: '#1a1c1e',
    edge: '#8d959b',
    text: '#ffffff',
    muted: '#d9dde0',
    icon: '#ffffff',
    socketRing: '#70787e',
    socketHole: '#000000',
    group: '#131517',
    groupEdge: '#7a8288',
    guide: '#d9dde0',
    tie: '#ffffff',
  },
  light: {
    canvas: '#f1f3f3',
    face: '#ffffff',
    edge: '#5b6368',
    text: '#000000',
    muted: '#2b3135',
    icon: '#000000',
    socketRing: '#868e93',
    socketHole: '#000000',
    group: '#e2e5e6',
    groupEdge: '#626a6f',
    select: '#000000',
    guide: '#2b3135',
    tie: '#000000',
  },
}

export const paletteFor = (theme: ThemeName, highContrast: boolean): Palette =>
  highContrast ? { ...palettes[theme], ...contrasted[theme] } : palettes[theme]

/** Resolves a stored color key. Unknown keys fall back to grey rather than failing. */
export function cableHex(palette: Palette, key: string): string {
  return palette.cables[key as CableColor] ?? palette.cables.grey
}

export const isCableColor = (key: string): key is CableColor =>
  (cableColors as readonly string[]).includes(key)
