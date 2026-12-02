import { supabase } from '../supabase.js'
import { TABLES, assertOk } from './supabaseDb.js'

/** Keeps users/{uid} in sync with the signed-in Firebase account (called on every sign-in). */
export async function saveUserProfile(user) {
  if (!user?.id) return
  assertOk(
    await supabase.from(TABLES.users).upsert({
      id: user.id,
      data: {
        name: user.name,
        email: user.email,
        photoURL: user.photoURL || null,
        provider: user.provider,
        lastLoginAt: Date.now(),
      },
      updated_at: new Date().toISOString(),
    }),
  )
}
