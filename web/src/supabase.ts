import { createClient } from '@supabase/supabase-js'

// Only the publishable (anon) key belongs in the browser. Every table has row level security
// with no public policies, so this key alone can't read or write data. The API holds the secret key.
// Live (#30), the API's /env.js sets window.__PATTERNS_ENV__ at runtime, so one build serves both
// patterns-journal and patterns-demo. In development, web/.env.local's VITE_ settings are used.
declare global {
  interface Window {
    __PATTERNS_ENV__?: { supabaseUrl?: string; publishableKey?: string }
  }
}

const runtime = typeof window === 'undefined' ? undefined : window.__PATTERNS_ENV__
const url = runtime?.supabaseUrl || import.meta.env.VITE_SUPABASE_URL || ''
const key = runtime?.publishableKey || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || ''

/** False until both settings are known; the app then shows a setup message. */
export const isConfigured = Boolean(url && key)

// createClient throws on a blank URL, so a placeholder keeps the import safe when not configured.
export const supabase = createClient(url || 'http://localhost', key || 'not-configured')
