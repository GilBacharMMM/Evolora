// Sorting sentences (REQ-4.34, D-111). A pure rule with no imports, so the automatic tests in
// functions/order.test.js can check it too.

// Moves the sentence at place `from` to place `to`; the sentences in between move one line, and
// sentences locked in their places (`fixed`) don't move at all.
export function moveSentence(order: string[], fixed: boolean[], from: number, to: number): string[] {
  if (from === to || fixed[from] || fixed[to]) return order
  const free = order.map((_, i) => i).filter((i) => !fixed[i])
  const ids = free.map((i) => order[i])
  const a = free.indexOf(from)
  const b = free.indexOf(to)
  const [id] = ids.splice(a, 1)
  ids.splice(b, 0, id)
  const out = [...order]
  free.forEach((i, k) => (out[i] = ids[k]))
  return out
}
