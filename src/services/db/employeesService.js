import { deleteDoc, runTransaction, updateDoc } from 'firebase/firestore'
import { COLLECTIONS, colRef, createdStamp, db, docRef, listen, updatedStamp } from './firestore.js'

const formatCode = (n) => `GL-${String(n).padStart(3, '0')}`

export function subscribeEmployees(onData, onError) {
  return listen(colRef(COLLECTIONS.employees), onData, onError)
}

/**
 * Creates an employee with the next sequential code (GL-001, GL-002 …).
 * The counter and the employee are written in one transaction, so two people
 * adding at the same time never get the same code.
 */
export async function createEmployee(data) {
  const counterRef = docRef(COLLECTIONS.counters, 'employees')
  const employeeRef = docRef(COLLECTIONS.employees, crypto.randomUUID())
  const customCode = String(data.code || '').trim()

  const code = await runTransaction(db, async (tx) => {
    const counter = await tx.get(counterRef)
    const next = counter.exists() ? counter.data().next : 1
    const finalCode = customCode || formatCode(next)
    tx.set(counterRef, { next: next + 1 })
    tx.set(employeeRef, { ...data, code: finalCode, ...createdStamp() })
    return finalCode
  })

  return { ...data, id: employeeRef.id, code }
}

export function updateEmployee(id, patch) {
  return updateDoc(docRef(COLLECTIONS.employees, id), { ...patch, ...updatedStamp() })
}

export function deleteEmployee(id) {
  return deleteDoc(docRef(COLLECTIONS.employees, id))
}
