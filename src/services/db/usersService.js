import { serverTimestamp, setDoc } from 'firebase/firestore'
import { COLLECTIONS, docRef } from './firestore.js'

/** Keeps users/{uid} in sync with the signed-in account (called on every sign-in). */
export function saveUserProfile(user) {
  return setDoc(
    docRef(COLLECTIONS.users, user.id),
    {
      name: user.name,
      email: user.email,
      photoURL: user.photoURL || null,
      provider: user.provider,
      lastLoginAt: serverTimestamp(),
    },
    { merge: true },
  )
}
