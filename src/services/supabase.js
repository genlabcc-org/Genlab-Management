import { createClient } from '@supabase/supabase-js'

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

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    // Firebase Auth handles user sessions; Supabase is used purely as the data store.
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
})
