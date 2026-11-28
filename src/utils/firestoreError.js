const MESSAGES = {
  'permission-denied': "You don't have permission to do that. Check the Firestore security rules.",
  unavailable: "Can't reach the database. Changes will sync when you're back online.",
  'failed-precondition': 'The database is not ready yet. Please try again.',
  'resource-exhausted': 'Database quota exceeded. Please try again later.',
  unauthenticated: 'Your session has expired. Please sign in again.',
}

/** Any Firestore error → a short, user-friendly sentence. */
export function firestoreMessage(error) {
  return MESSAGES[error?.code] || 'Something went wrong while saving. Please try again.'
}
