/**
 * Shared Firestore helpers.
 *
 * Collections
 * ───────────
 *  users/{uid}                     profile of everyone who signs in
 *  employees/{id}                  employee records (code GL-001, GL-002 …)
 *  counters/employees              { next } — source of the next employee code
 *  attendance/{date}_{employeeId}  one record per employee per day
 *  projects/{id}                   client projects
 *  clients/{id}                    client contacts / companies
 *  tasks/{id}                      personal tasks (owned by one user)
 */
import { collection, doc, onSnapshot, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '../firebase.js'

export const COLLECTIONS = {
  users: 'users',
  employees: 'employees',
  counters: 'counters',
  attendance: 'attendance',
  projects: 'projects',
  clients: 'clients',
  tasks: 'tasks',
}

export { db }

export const colRef = (name) => collection(db, name)
export const docRef = (name, id) => doc(db, name, id)

/** Firestore document → plain object with `id`, timestamps converted to millis. */
export function fromDoc(snapshot) {
  const data = snapshot.data()
  const plain = { id: snapshot.id }
  Object.entries(data).forEach(([key, value]) => {
    plain[key] = value && typeof value.toMillis === 'function' ? value.toMillis() : value
  })
  return plain
}

/** Fields stamped on every create. */
export const createdStamp = () => ({
  createdAt: serverTimestamp(),
  createdBy: auth.currentUser?.uid ?? null,
  updatedAt: serverTimestamp(),
})

/** Fields stamped on every update. */
export const updatedStamp = () => ({
  updatedAt: serverTimestamp(),
  updatedBy: auth.currentUser?.uid ?? null,
})

/** Live listener for a query → array of plain objects. Returns the unsubscribe function. */
export function listen(queryRef, onData, onError) {
  return onSnapshot(
    queryRef,
    (snap) => onData(snap.docs.map(fromDoc)),
    (error) => onError?.(error),
  )
}
