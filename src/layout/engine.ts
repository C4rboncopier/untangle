import ELK from 'elkjs/lib/elk-api'
import workerUrl from 'elkjs/lib/elk-worker.min.js?url'
import type { Engine } from './arrange'

/** Starts the layout engine in a worker. `stop` ends it, finished or not. */
export function startEngine(): { run: Engine; stop: () => void } {
  const elk = new ELK({ workerUrl })
  return { run: (graph) => elk.layout(graph), stop: () => elk.terminateWorker() }
}
