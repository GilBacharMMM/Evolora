// Places in a lesson (REQ-4.27, REQ-6.16). A place is "topic-block": the topic's number and the
// block's position in it. Students get the lesson without the questions they don't receive (D-106),
// so their positions can differ from the full lesson that teachers see.

// A place in the student's lesson as a place in the full lesson, so "Open in the lesson" opens
// the same spot for the teacher. Null if there is no such place.
export function fullPlace(v, hidden, place) {
  const m = /^(\d+)-(\d+)$/.exec(String(place || ''))
  if (!m) return null
  const topic = (v.topics || []).find((t) => t.number === Number(m[1]))
  if (!topic) return null
  const shown = topic.blocks.filter((b) => !(b.type === 'question' && hidden.has(b.id)))
  const block = shown[Number(m[2])]
  return block ? `${topic.number}-${topic.blocks.indexOf(block)}` : null
}
