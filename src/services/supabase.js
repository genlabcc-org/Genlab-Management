import { createClient } from '@supabase/supabase-js'
import { onIdTokenChanged } from 'firebase/auth'
import { auth } from './firebase.js'

const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL || import.meta.env.NEXT_PUBLIC_SUPABASE_URL || ''

const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  ''

if (!supabaseUrl || !supabaseKey) {
  console.warn(
    'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.',
  )
}

/**
 * Firebase Auth handles sign-in; Supabase is only the data store. Every request carries the
 * person's Firebase token, and the database rules decide what that person may see or change.
 */
export const supabase = createClient(supabaseUrl, supabaseKey, {
  accessToken: async () => (await auth.currentUser?.getIdToken()) ?? null,
})

// Live updates use a separate connection, so give it the new token on sign-in and refresh.
onIdTokenChanged(auth, () => {
  supabase.realtime.setAuth().catch(() => {})
})
