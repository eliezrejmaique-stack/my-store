import CartLink from '@/components/CartLink'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase-server'

export default async function AuthStatus() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  const user = data.user

  async function logout() {
    'use server'
    const supabase = await createClient()
    await supabase.auth.signOut()
    redirect('/')
  }

  return (
    <div className="account-actions">
      {user ? (
        <>
          <span className="account-name">Hi, {user.email?.split('@')[0]}</span>
          <form className="logout-form" action={logout}>
            <button type="submit">Log out</button>
          </form>
        </>
      ) : (
        <Link href="/login" className="login-link">Log in</Link>
      )}
      <CartLink />
    </div>
  )
}