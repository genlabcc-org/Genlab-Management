// Run from the project root, after logging in to the Supabase CLI as a project admin.
// Keep the server credential off the console, out of command arguments and out of Git.
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { loadEnv } from 'vite'
import { createClient } from '@supabase/supabase-js'

function ensure(ok, message) {
  if (!ok) throw new Error(message)
}

function projectKeys(ref) {
  const bin = ['supabase', 'supabase-go'].find(
    (name) => spawnSync(name, ['--version'], { stdio: 'ignore' }).status === 0,
  )
  ensure(bin, 'Install the Supabase CLI and sign in as a project administrator.')
  const version = spawnSync(bin, ['--version'], { encoding: 'utf8' }).stdout.trim()
  const modern = Number.parseInt(version, 10) >= 3
  // CLI 3 masks secrets by default and wraps the response in a keys object.
  // Capture output privately. Neither output stream should be logged, even on failure.
  const flags = modern
    ? ['--remote=' + ref, '--reveal', '--output-format', 'json']
    : ['--project-ref', ref, '-o', 'json']
  const result = spawnSync(bin, ['projects', 'api-keys', ...flags], {
    encoding: 'utf8',
    timeout: 45000,
  })
  ensure(
    result.status === 0,
    'Cannot read project credentials. Sign in to the Supabase CLI with a project admin account.',
  )
  try {
    const payload = JSON.parse(result.stdout)
    const keys = Array.isArray(payload) ? payload : payload.keys
    if (!Array.isArray(keys)) throw new Error()
    return keys
  } catch {
    throw new Error('Unexpected CLI output. No key was written.')
  }
}

async function configure() {
  const env = loadEnv('development', process.cwd(), '')
  const ref = readFileSync('supabase/.temp/project-ref', 'utf8').trim()
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  ensure(
    /^[a-z0-9]{20}$/.test(ref) &&
      url === 'https://' + ref + '.supabase.co' &&
      url === env.VITE_SUPABASE_URL,
    'The linked project and the frontend and server URLs must match.',
  )
  let key = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY
  const needsKey = !key
  if (needsKey) {
    ensure(
      spawnSync('git', ['check-ignore', '-q', '.env.local']).status === 0,
      'Git must ignore .env.local.',
    )
    const keys = projectKeys(ref)
    key =
      keys.find(
        (k) => k.type === 'secret' && k.name === 'default' && k.api_key?.startsWith('sb_secret_'),
      )?.api_key || keys.find((k) => k.name === 'service_role')?.api_key
  }
  ensure(
    typeof key === 'string' &&
      /^(sb_secret_[\w-]+|eyJ[\w.-]+)$/.test(key) &&
      key !== env.VITE_SUPABASE_PUBLISHABLE_KEY,
    'No usable server key. Check project access or set the server key manually.',
  )
  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
  for (const table of ['organizations', 'finance_access', 'finance_records', 'finance_history']) {
    const { error } = await db.from(table).select('*').limit(0)
    if (error?.code === 'PGRST205')
      throw new Error('Missing table ' + table + '. Apply the manual Finance migration first.')
    ensure(!error, 'Cannot read ' + table + '. Check the server key, access grants and connection.')
  }
  if (needsKey) {
    writeFileSync('.env.local', 'SUPABASE_SECRET_KEY=' + key + '\n', { mode: 0o600, flag: 'wx' })
    console.log('Configured the server credential in .env.local. Restart Vite.')
  }
  console.log('Finance tables are reachable. Each user also needs an organization membership.')
}

configure().catch((error) => {
  console.error(
    error.code === 'EEXIST'
      ? 'Existing .env.local preserved. Add the server key manually.'
      : error.message,
  )
  process.exitCode = 1
})
