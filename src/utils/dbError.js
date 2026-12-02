const MESSAGES = {
  '42P01': 'Supabase tables are not created yet. Run supabase/schema.sql in your Supabase SQL Editor.',
  PGRST205: 'Supabase tables are not created yet. Run supabase/schema.sql in your Supabase SQL Editor.',
  '42501': "You don't have permission to do that. Check the Supabase RLS policies.",
  'permission-denied': "You don't have permission to do that. Check the database policies.",
  '23505': 'A record with that value already exists.',
  unavailable: "Can't reach Supabase. Please check your internet connection.",
  unauthenticated: 'Your session has expired. Please sign in again.',
}

/** Any Supabase / DB error → a short, user-friendly sentence. */
export function dbErrorMessage(error) {
  if (!error) return 'Something went wrong while saving. Please try again.'
  if (MESSAGES[error.code]) return MESSAGES[error.code]
  if (typeof error.message === 'string' && error.message.trim()) return error.message
  return 'Something went wrong while saving. Please try again.'
}
