import type { Point } from '../document/types'

export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 4

export interface View {
  x: number
  y: number
  zoom: number
}

/** The visible part of the table. `x` and `y` are the world position of the top left corner. */
export class Viewport implements View {
  x = 0
  y = 0
  zoom = 1
  width = 1
  height = 1

  resize(width: number, height: number): void {
    this.width = width
    this.height = height
  }

  set(view: View): void {
    this.zoom = clampZoom(view.zoom)
    this.x = view.x
    this.y = view.y
  }

  toWorld(p: Point): Point {
    return { x: this.x + p.x / this.zoom, y: this.y + p.y / this.zoom }
  }

  toScreen(p: Point): Point {
    return { x: (p.x - this.x) * this.zoom, y: (p.y - this.y) * this.zoom }
  }

  /** Moves the content by a distance in screen px. */
  panBy(dx: number, dy: number): void {
    this.x -= dx / this.zoom
    this.y -= dy / this.zoom
  }

  /** Zooms by a factor, keeping the world point under `at` (screen px) where it is. */
  zoomAt(at: Point, factor: number): void {
    const still = this.toWorld(at)
    this.zoom = clampZoom(this.zoom * factor)
    this.x = still.x - at.x / this.zoom
    this.y = still.y - at.y / this.zoom
  }

  /** The view that shows all of `box`, at 100% or less. */
  fitted(box: { x: number; y: number; w: number; h: number }, margin = 64): View {
    const zoom = clampZoom(
      Math.min(
        1,
        Math.max(1, this.width - margin * 2) / Math.max(1, box.w),
        Math.max(1, this.height - margin * 2) / Math.max(1, box.h),
      ),
    )
    return {
      zoom,
      x: box.x + box.w / 2 - this.width / 2 / zoom,
      y: box.y + box.h / 2 - this.height / 2 / zoom,
    }
  }
}

function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}
