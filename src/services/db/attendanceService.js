import { deleteDoc, query, runTransaction, setDoc, where, writeBatch } from 'firebase/firestore'
import { mergeDevicePunches } from '../../utils/devicePunches.js'
import { COLLECTIONS, colRef, db, docRef, fromDoc, listen, updatedStamp } from './firestore.js'

/** One document per employee per day: attendance/{date}_{employeeId}. */
const attendanceId = (date, employeeId) => `${date}_${employeeId}`

export function subscribeAttendanceByDate(date, onData, onError) {
  return listen(query(colRef(COLLECTIONS.attendance), where('date', '==', date)), onData, onError)
}

export function subscribeAttendanceByEmployee(employeeId, onData, onError) {
  return listen(
    query(colRef(COLLECTIONS.attendance), where('employeeId', '==', employeeId)),
    onData,
    onError,
  )
}

export function subscribeAllAttendance(onData, onError) {
  return listen(colRef(COLLECTIONS.attendance), onData, onError)
}

/**
 * Creates or merges one day's record. Only the fields in `patch` change,
 * so saving a check-out time never wipes the stored check-in.
 */
export function saveAttendance(date, employeeId, patch) {
  return setDoc(
    docRef(COLLECTIONS.attendance, attendanceId(date, employeeId)),
    { ...patch, date, employeeId, ...updatedStamp() },
    { merge: true },
  )
}

export function clearAttendance(date, employeeId) {
  return deleteDoc(docRef(COLLECTIONS.attendance, attendanceId(date, employeeId)))
}

/** Saves many records for one day in a single batch. entries: [{ employeeId, patch }] */
export function saveAttendanceBatch(date, entries) {
  const batch = writeBatch(db)
  entries.forEach(({ employeeId, patch }) => {
    batch.set(
      docRef(COLLECTIONS.attendance, attendanceId(date, employeeId)),
      { ...patch, date, employeeId, ...updatedStamp() },
      { merge: true },
    )
  })
  return batch.commit()
}

/**
 * Merges device scans into attendance (see mergeDevicePunches for the rules).
 * Each record is read and written in one transaction, so a manual edit made at the
 * same moment is never overwritten. Rejects if a save fails. Returns changed records.
 */
export async function saveDevicePunches(groups) {
  const CHUNK_SIZE = 100
  let changed = 0
  for (let i = 0; i < groups.length; i += CHUNK_SIZE) {
    const chunk = groups.slice(i, i + CHUNK_SIZE)
    changed += await runTransaction(db, async (tx) => {
      const refs = chunk.map((g) => docRef(COLLECTIONS.attendance, attendanceId(g.date, g.employeeId)))
      const snaps = await Promise.all(refs.map((ref) => tx.get(ref)))
      let count = 0
      chunk.forEach((group, index) => {
        const existing = snaps[index].exists() ? fromDoc(snaps[index]) : null
        const patch = mergeDevicePunches(existing, group)
        if (!patch) return
        count += 1
        tx.set(
          refs[index],
          { ...patch, date: group.date, employeeId: group.employeeId, ...updatedStamp() },
          { merge: true },
        )
      })
      return count
    })
  }
  return changed
}
