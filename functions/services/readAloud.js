// Reading long passages aloud (REQ-6.18, D-137): a passage's sound is made by Google's speech
// service the first time anyone asks for it, kept in Storage with that lesson version, and given to
// everyone after as a private link (as recordings are, D-67). Only the lesson's own text is sent to
// Google, never anything about students.

import { applicationDefault } from 'firebase-admin/app'
import { FieldValue } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { HttpsError } from 'firebase-functions/v2/https'
import { createHash } from 'node:crypto'
import { PARAGRAPH_PAUSE_MS, SPOKEN_WORDS, passageParagraphsAt, speechPieces, spokenText } from '../shared/readAloud.ts'
import { db, lessonForStudent, onCallAgreed, privateLink } from './common.js'

// The voice for each lesson language. Hebrew: Charon, chosen by Gil by ear (D-141).
const VOICES = {
  he: { languageCode: 'he-IL', name: 'he-IL-Chirp3-HD-Charon' },
  ar: { languageCode: 'ar-XA', name: 'ar-XA-Wavenet-A' },
  en: { languageCode: 'en-US', name: 'en-US-Wavenet-F' },
}

// Asks Google's speech service for one piece of text (or, with ssml, a silence); returns the MP3
// sound. All pieces of a passage use the same voice and sound format, so they can be joined.
async function speak(text, voice, ssml = null) {
  const { access_token: token } = await applicationDefault().getAccessToken()
  const res = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ input: ssml ? { ssml } : { text }, voice, audioConfig: { audioEncoding: 'MP3', speakingRate: 0.95, sampleRateHertz: 24000 } }),
  })
  if (!res.ok) {
    console.error('readAloud: speech service refused', res.status, (await res.text()).slice(0, 300))
    throw new HttpsError('unavailable', 'speech')
  }
  return Buffer.from((await res.json()).audioContent, 'base64')
}

export const readAloud = onCallAgreed(async (request) => {
  const { lessonId, place } = request.data || {}
  if (typeof place !== 'string' || !/^\d+-t\d+$/.test(place)) throw new HttpsError('invalid-argument', 'place')
  // Only someone the lesson is open to: its students and teachers (D-133).
  const { lesson, version, v } = await lessonForStudent(request.auth, lessonId)
  // Not in exams: an exam's passages must not be heard before it opens (code review 2026-12-15).
  if (lesson.type === 'exam') throw new HttpsError('failed-precondition', 'exam')
  if (!v.details?.readAloud) throw new HttpsError('failed-precondition', 'not-read-aloud')
  const paragraphs = passageParagraphsAt(v.topics, place)
  if (!paragraphs?.length) throw new HttpsError('not-found', 'no-passage')
  const language = VOICES[v.details.language] ? v.details.language : 'he'
  const voice = VOICES[language]
  // Kept per voice, word list and pause (D-141, D-145): a change to any of them makes new sound.
  const sig = createHash('sha256').update(JSON.stringify([voice.name, SPOKEN_WORDS[language] || {}, 'brackets', 'paragraphs', PARAGRAPH_PAUSE_MS, 24000])).digest('hex').slice(0, 10)
  const file = getStorage().bucket().file(`readAloud/${lessonId}/${version}/${sig}/${place}.mp3`)
  const [exists] = await file.exists()
  if (!exists) {
    // Each paragraph is read on its own, with exactly 0.75 seconds of silence between (D-145): a pause
    // mark inside one reading was measured and isn't reliable.
    const pause = paragraphs.length > 1 ? await speak('', voice, `<speak><break time="${PARAGRAPH_PAUSE_MS}ms"/></speak>`) : null
    const sound = []
    for (const [i, paragraph] of paragraphs.entries()) {
      if (i && pause) sound.push(pause)
      for (const piece of speechPieces(spokenText(paragraph, language))) sound.push(await speak(piece, voice))
    }
    // MP3 pieces can simply be joined one after another.
    await file.save(Buffer.concat(sound), { contentType: 'audio/mpeg', resumable: false })
  }
  // Each press is counted per lesson, to see after the trial how much it was used.
  await db
    .doc(`readAloudCounts/${lessonId}`)
    .set({ presses: FieldValue.increment(1), byPlace: { [place]: FieldValue.increment(1) }, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
    .catch(() => {})
  return { url: await privateLink(file), made: !exists }
})
