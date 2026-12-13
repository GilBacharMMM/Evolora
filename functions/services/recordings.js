// Recorded answers and audio comments (REQ-6.6, 5.13, 10.5, D-67).

import { onSchedule } from 'firebase-functions/v2/scheduler'
import { getStorage } from 'firebase-admin/storage'

// Recordings are kept until the end of the school year (REQ-10.5, D-67): every day at 03:00
// (Israel time), files recorded before the last 31 July are deleted.
export function lastEndOfYear(now = new Date()) {
  const israel = new Date(now.getTime() + 3 * 3600 * 1000) // Israel summer time; precise enough for a daily run
  const y = israel.getUTCMonth() >= 7 ? israel.getUTCFullYear() : israel.getUTCFullYear() - 1
  return Date.UTC(y, 6, 31, 21, 0, 0) // 31 July, midnight in Israel (UTC+3)
}

export const deleteOldRecordings = onSchedule({ schedule: '0 3 * * *', timeZone: 'Asia/Jerusalem' }, async () => {
  const cutoff = lastEndOfYear()
  const bucket = getStorage().bucket()
  for (const prefix of ['recordings/', 'comments/']) {
    const [files] = await bucket.getFiles({ prefix })
    for (const f of files) if (new Date(f.metadata.timeCreated).getTime() < cutoff) await f.delete().catch(() => {})
  }
})

export { audioFormat } from './common.js'
