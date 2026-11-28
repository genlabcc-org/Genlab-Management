import { deleteDoc, query, setDoc, where, writeBatch } from 'firebase/firestore'
import { COLLECTIONS, colRef, db, docRef, listen, updatedStamp } from './firestore.js'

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
