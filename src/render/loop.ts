/**
 * Runs a callback on animation frames only while there is something to do. The callback returns
 * true to ask for another frame. An idle workspace therefore costs nothing.
 */
export class FrameLoop {
  private handle = 0
  private last = 0

  constructor(private readonly frame: (seconds: number) => boolean) {}

  request = (): void => {
    if (this.handle === 0) this.handle = requestAnimationFrame(this.run)
  }

  stop(): void {
    cancelAnimationFrame(this.handle)
    this.handle = 0
    this.last = 0
  }

  private run = (now: number): void => {
    // After an idle spell there is no meaningful previous frame, so assume a normal one.
    const seconds = this.last === 0 ? 1 / 60 : (now - this.last) / 1000
    this.last = now
    this.handle = 0
    if (this.frame(seconds)) this.request()
    else if (this.handle === 0) this.last = 0
  }
}
