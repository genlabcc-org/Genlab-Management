import { addDoc, deleteDoc, query, updateDoc, where } from 'firebase/firestore'
import { auth } from '../firebase.js'
import { COLLECTIONS, colRef, createdStamp, docRef, listen, updatedStamp } from './firestore.js'

/** Tasks are personal: each user only sees the tasks they own. */
export function subscribeMyTasks(uid, onData, onError) {
  return listen(query(colRef(COLLECTIONS.tasks), where('ownerUid', '==', uid)), onData, onError)
}

export async function createTask(data) {
  const task = { ...data, done: false, ownerUid: auth.currentUser.uid }
  const ref = await addDoc(colRef(COLLECTIONS.tasks), { ...task, ...createdStamp() })
  return { ...task, id: ref.id }
}

export function updateTask(id, patch) {
  return updateDoc(docRef(COLLECTIONS.tasks, id), { ...patch, ...updatedStamp() })
}

export function deleteTask(id) {
  return deleteDoc(docRef(COLLECTIONS.tasks, id))
}
