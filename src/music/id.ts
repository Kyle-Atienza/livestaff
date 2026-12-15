/**
 * Short unique id for notes. crypto.randomUUID() only exists on secure origins (https or
 * localhost), and the teacher's tablet opens the app over plain http on the Wi-Fi, so build
 * the id from getRandomValues, which works everywhere.
 */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}
