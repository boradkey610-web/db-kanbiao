import { processJob, type Job } from '../core/jobs'

export function runJob<T>(job: Job, signal?: AbortSignal, onStage: (stage: string) => void = () => {}): Promise<T> {
  if (signal?.aborted) return Promise.reject(new DOMException('已取消', 'AbortError'))
  if (typeof Worker === 'undefined') return processJob(job,onStage).then(result => {
    if (signal?.aborted) throw new DOMException('已取消','AbortError')
    return result as T
  })
  return new Promise((resolve,reject) => {
    const worker = new Worker(new URL('../workers/data.worker.ts', import.meta.url), { type: 'module' })
    const cleanup = () => { worker.terminate(); signal?.removeEventListener('abort',abort) }
    const abort = () => { cleanup(); reject(new DOMException('已取消','AbortError')) }
    signal?.addEventListener('abort',abort,{once:true})
    worker.onmessage = ({data}) => {
      if ('stage' in data) { onStage(data.stage); return }
      cleanup()
      if ('error' in data) reject(new Error(data.error))
      else resolve(data.result as T)
    }
    worker.onerror = () => { cleanup(); reject(new Error('后台处理未能启动。请刷新页面后重试。')) }
    worker.postMessage(job)
  })
}
