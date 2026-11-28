import { addDoc, deleteDoc, updateDoc } from 'firebase/firestore'
import { COLLECTIONS, colRef, createdStamp, docRef, listen, updatedStamp } from './firestore.js'

export function subscribeClients(onData, onError) {
  return listen(colRef(COLLECTIONS.clients), onData, onError)
}

export async function createClient(data) {
  const ref = await addDoc(colRef(COLLECTIONS.clients), { ...data, ...createdStamp() })
  return { ...data, id: ref.id }
}

export function updateClient(id, patch) {
  return updateDoc(docRef(COLLECTIONS.clients, id), { ...patch, ...updatedStamp() })
}

export function deleteClient(id) {
  return deleteDoc(docRef(COLLECTIONS.clients, id))
}
