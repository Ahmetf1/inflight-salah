// A browser can refuse to store anything. The site must still open then, so every access goes through here.
function open(): Storage | null {
  try {
    const s = globalThis.localStorage
    s.setItem('test', '1')
    s.removeItem('test')
    return s
  } catch {
    return null
  }
}
const storage = open()

export const canStore = storage !== null
export const read = (key: string): string | null => storage?.getItem(key) ?? null
export function write(key: string, value: string | null) {
  try {
    if (value === null) storage?.removeItem(key)
    else storage?.setItem(key, value)
  } catch {
    // Full. What is on screen stays, and the last saved version stays in storage.
  }
}
