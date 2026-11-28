import { processJob, type Job } from '../core/jobs'
self.onmessage = async (event: MessageEvent<Job>) => {
  try {
    const result = await processJob(event.data, stage => self.postMessage({ stage }))
    self.postMessage({ result })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : '处理失败，请检查文件和规则。' })
  }
}
