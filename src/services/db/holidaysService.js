import { supabase } from '../supabase.js'
import { assertOk, notifyTable, subscribeTable, TABLES } from './supabaseDb.js'
import { logActivity } from './activityLogsService.js'

export function subscribeHolidays(onData, onError) {
  return subscribeTable(TABLES.holidays, { onData, onError })
}

// Moving a holiday is a single update. Match the original values so that a stale
// editor cannot overwrite a change made by another admin.
export async function saveHoliday(original, replacement) {
  const table = supabase.from(TABLES.holidays)
  const values = replacement && {
    date: replacement.date,
    name: replacement.name.trim(),
    type: replacement.type,
  }
  let query
  if (original.id) {
    const { id, date, name, type } = original
    query = (values ? table.update(values) : table.delete()).match({ id, date, name, type })
  } else {
    query = table.insert(values)
  }
  const result = await query.select('id')
  notifyTable(TABLES.holidays)
  if (result.error?.code === '23505') throw new Error('This date already has a holiday.')
  const rows = assertOk(result)
  if (!rows.length) throw new Error('This holiday changed or you no longer have access. Reopen the calendar and try again.')
  logActivity({
    module: 'Calendar',
    action: !values ? 'Removed holiday' : original.id ? 'Updated holiday' : 'Added holiday',
    target: (values || original).name,
    details: (values || original).date,
  })
}
