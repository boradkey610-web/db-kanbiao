import type { Dataset } from '../core/types'

interface FileName {
  id: string
  name: string
}

function openWorkspace(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('dbkanbiao-workspace', 1)
    request.onupgradeneeded = () => {
      const files = request.result.createObjectStore('files', { autoIncrement: true })
      files.createIndex('datasetId', 'id', { unique: true })
      request.result.createObjectStore('names', { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function workspaceTransaction<T>(
  mode: IDBTransactionMode,
  action: (files: IDBObjectStore, names: IDBObjectStore) => T,
): Promise<T> {
  const database = await openWorkspace()
  try {
    const transaction = database.transaction(['files', 'names'], mode)
    return await new Promise<T>((resolve, reject) => {
      transaction.onabort = () => reject(transaction.error)
      const result = action(transaction.objectStore('files'), transaction.objectStore('names'))
      transaction.oncomplete = () => resolve(result)
    })
  } finally {
    database.close()
  }
}

export async function loadLocalWorkspace(previewKey?: string) {
  const [files, names] = await workspaceTransaction('readonly', (files, names) =>
    [files.getAll(), names.getAll()] as const,
  )
  const displayNames = new Map((names.result as FileName[]).map(({ id, name }) => [id, name]))
  return {
    files: (files.result as Dataset[]).map(file => ({
      ...file,
      name: displayNames.get(file.id) ?? file.name,
    })),
    previewName: previewKey ? displayNames.get(previewKey) : undefined,
  }
}

export function saveLocalFiles(datasets: Dataset[]) {
  return workspaceTransaction('readwrite', files => {
    datasets.forEach(dataset => files.add(dataset))
  })
}

export function saveLocalFileName(id: string, name: string) {
  return workspaceTransaction('readwrite', (_, names) => {
    names.put({ id, name } satisfies FileName)
  })
}

export function removeLocalFile(id: string) {
  return workspaceTransaction('readwrite', (files, names) => {
    const key = files.index('datasetId').getKey(id)
    key.onsuccess = () => {
      if (key.result !== undefined) files.delete(key.result)
    }
    names.delete(id)
  })
}
