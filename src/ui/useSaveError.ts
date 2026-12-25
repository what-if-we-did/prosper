import { useState } from 'react'

/** Run a write and report a failure instead of swallowing it. */
export function useSaveError() {
  const [error, setError] = useState<string | null>(null)
  const attempt = async (message: string, write: () => Promise<unknown>): Promise<void> => {
    setError(null)
    try {
      await write()
    } catch {
      setError(message)
    }
  }
  return { error, attempt }
}
