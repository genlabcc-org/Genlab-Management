import { addDoc, deleteDoc, updateDoc } from 'firebase/firestore'
import { COLLECTIONS, colRef, createdStamp, docRef, listen, updatedStamp } from './firestore.js'

export function subscribeProjects(onData, onError) {
  return listen(colRef(COLLECTIONS.projects), onData, onError)
}

export async function createProject(data) {
  const ref = await addDoc(colRef(COLLECTIONS.projects), { ...data, ...createdStamp() })
  return { ...data, id: ref.id }
}

export function updateProject(id, patch) {
  return updateDoc(docRef(COLLECTIONS.projects, id), { ...patch, ...updatedStamp() })
}

export function deleteProject(id) {
  return deleteDoc(docRef(COLLECTIONS.projects, id))
}
