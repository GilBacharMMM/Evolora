// Every answer check gets its own id. When the check fails (for example the internet drops before
// the reply arrives) and the student sends the same answer again, the same id goes with it, so the
// checking service gives back the first reply instead of counting another attempt (D-99).
const pending = new Map<string, { value: string; id: string }>()

export async function withRetryId<T>(key: string, value: unknown, send: (requestId: string) => Promise<T>): Promise<T> {
  const v = JSON.stringify(value)
  let entry = pending.get(key)
  if (!entry || entry.value !== v) {
    entry = { value: v, id: crypto.randomUUID() }
    pending.set(key, entry)
  }
  const r = await send(entry.id)
  pending.delete(key)
  return r
}
