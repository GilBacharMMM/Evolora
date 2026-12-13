// Agreeing to the terms of use (REQ-10.8, D-75, D-76).

import { FieldValue } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { db } from './common.js'

// Agreeing to the terms of use (REQ-10.8, D-74, D-75). Saved only here, with the version the
// person saw and the time; the database rules don't let anyone write it directly.
export const acceptTerms = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const current = await db.doc('terms/current').get()
  if (!current.exists) throw new HttpsError('failed-precondition', 'no-terms')
  const version = current.data().version
  if (request.data?.version !== version) throw new HttpsError('failed-precondition', 'old-version')
  await db.doc(`users/${request.auth.uid}`).set({ termsAccepted: { version, at: FieldValue.serverTimestamp() } }, { merge: true })
  return { version }
})
