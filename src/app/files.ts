import { MAX_FILE_BYTES } from '../storage/file'
import type { Workspace } from './workspace'

/** Hands the user a file to keep. Nothing leaves the device. */
export function download(name: string, content: Blob): void {
  const url = URL.createObjectURL(content)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** A workspace name made safe for any file system. */
export function fileName(name: string, extension: string): string {
  const safe = name
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} _-]+/gu, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 80)
  return `${safe || 'workspace'}.${extension}`
}

export function pickFile(ws: Workspace): void {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json,application/json'
  input.onchange = () => {
    const file = input.files?.[0]
    if (file) openFile(ws, file)
  }
  input.click()
}

async function openFile(ws: Workspace, file: File): Promise<void> {
  if (file.size > MAX_FILE_BYTES) {
    ws.notify('This file is larger than 10 MB, which is too big to open.')
    return
  }
  if (await ws.session.importText(await file.text())) ws.notify(`Opened “${ws.doc.name}”.`)
}

/** Lets a file be dropped anywhere on the window. Returns a function that stops it. */
export function acceptDrops(ws: Workspace): () => void {
  const abort = new AbortController()
  const { signal } = abort
  const hasFile = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false
  addEventListener('dragover', (e) => hasFile(e) && e.preventDefault(), { signal })
  addEventListener(
    'drop',
    (e) => {
      if (!hasFile(e)) return
      // Without this the browser would leave the app and show the file.
      e.preventDefault()
      const file = e.dataTransfer?.files[0]
      if (file) openFile(ws, file)
    },
    { signal },
  )
  return () => abort.abort()
}
