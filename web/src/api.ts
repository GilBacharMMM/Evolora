import { httpsCallable } from 'firebase/functions'
import { functions } from './site'

// Asks the checking service (system-design 5) to do something, and gives back its reply.
// One place for every screen, so they all reach the service the same way (system-design 9.1).
export function call<T>(name: string, data: unknown = {}): Promise<T> {
  return httpsCallable<unknown, T>(functions, name)(data).then((r) => r.data)
}
