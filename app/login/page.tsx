'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase-browser'

export default function LoginPage() {
  const router = useRouter()
  const supabase = createClient()
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setLoading(true)
    setMessage('')

    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) {
        setMessage(error.message)
      } else {
        router.push('/')
        router.refresh()
      }
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${location.origin}/auth/callback`,
          data: { full_name: fullName },
        },
      })
      if (error) {
        setMessage(error.message)
      } else if (data.session) {
        router.push('/')
        router.refresh()
      } else {
        setMessage('Check your email to confirm your account, then log in.')
      }
    }

    setLoading(false)
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-brand">
          <span className="brand-mark">G</span>
          <span>Gelai POS</span>
        </div>
        <p className="login-eyebrow">CLICK, COLLECT, CARRY</p>
        <h1>{mode === 'login' ? 'WELCOME KAIBIGAN!!' : 'Create your account'}</h1>
        <p className="login-intro">
          {mode === 'login'
            ? 'Log in to browse the store and shop our products.'
            : 'Sign up to get started with Gelai POS.'}
        </p>

        <form onSubmit={handleSubmit} className="login-form">
        {mode === 'signup' && (
          <label className="login-field">
            Full name
            <input
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </label>
        )}
          <label className="login-field">
            Email
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="login-field">
            Password
            <input
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
            />
          </label>
          <button type="submit" disabled={loading} className="login-submit">
            {loading ? 'Please wait...' : mode === 'login' ? 'Log in' : 'Sign up'}
          </button>
        </form>

        {message && <p className="login-message" role="status">{message}</p>}

        <p className="login-switch">
          {mode === 'login' ? 'No account yet?' : 'Already have an account?'}
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'signup' : 'login')
              setMessage('')
            }}
          >
            {mode === 'login' ? 'Sign up' : 'Log in'}
          </button>
        </p>
      </section>
    </main>
  )
}