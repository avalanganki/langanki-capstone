import { afterEach, describe, expect, it, vi } from 'vitest'

const createClient = vi.fn(() => ({}))
vi.mock('@supabase/supabase-js', () => ({ createClient }))

describe('supabase settings (#30)', () => {
  afterEach(() => {
    delete window.__PATTERNS_ENV__
    vi.unstubAllEnvs()
    vi.resetModules()
    createClient.mockClear()
  })

  it("uses the API's runtime settings from /env.js first", async () => {
    window.__PATTERNS_ENV__ = { supabaseUrl: 'https://demo.supabase.co', publishableKey: 'sb_publishable_demo' }
    vi.stubEnv('VITE_SUPABASE_URL', 'https://dev.supabase.co')
    const mod = await import('./supabase')
    expect(mod.isConfigured).toBe(true)
    expect(createClient).toHaveBeenCalledWith('https://demo.supabase.co', 'sb_publishable_demo')
  })

  it('falls back to the VITE_ settings in development', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://dev.supabase.co')
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_dev')
    await import('./supabase')
    expect(createClient).toHaveBeenCalledWith('https://dev.supabase.co', 'sb_publishable_dev')
  })

  it('blank runtime values fall back too, and nothing set means not configured', async () => {
    window.__PATTERNS_ENV__ = { supabaseUrl: '', publishableKey: '' }
    vi.stubEnv('VITE_SUPABASE_URL', '')
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '')
    const mod = await import('./supabase')
    expect(mod.isConfigured).toBe(false)
  })
})
