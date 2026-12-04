'use client'

import Link from 'next/link'
import { FormEvent, useEffect, useState } from 'react'
import { useCart } from '@/lib/cart'
import { createClient } from '@/lib/supabase-browser'
import { useRouter } from 'next/navigation'

type CustomerBalance = {
  customer_id: number
  full_name: string
  contact_no: string | null
  address: string | null
  credit_limit: number
  balance: number
}

export default function CheckoutPage() {
  const router = useRouter()
  const supabase = createClient()
  const { items, total, clear } = useCart()
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [orderId, setOrderId] = useState<number | null>(null)
  const [method, setMethod] = useState<'cash' | 'gcash' | 'credit'>('cash')
  const [customer, setCustomer] = useState<CustomerBalance | null>(null)

  useEffect(() => {
    async function loadCustomer() {
      const { data: userData } = await supabase.auth.getUser()
      if (!userData.user) return

      const { data: customerRow } = await supabase
        .from('customer')
        .select('customer_id, full_name, contact_no, address')
        .eq('auth_user_id', userData.user.id)
        .maybeSingle()

      if (!customerRow) return

      const { data: balanceRow } = await supabase
        .from('v_customer_balance')
        .select('customer_id, full_name, credit_limit, balance')
        .eq('customer_id', customerRow.customer_id)
        .maybeSingle()

      if (balanceRow) {
        setCustomer({
          ...balanceRow,
          contact_no: customerRow.contact_no,
          address: customerRow.address,
          credit_limit: Number(balanceRow.credit_limit),
          balance: Number(balanceRow.balance),
        })
      }
    }

    loadCustomer()
  }, [supabase])

  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    setLoading(true)
    setMessage('')

    const { data: userData } = await supabase.auth.getUser()
    if (!userData.user) {
      setLoading(false)
      router.push('/login')
      return
    }

    if (items.length === 0) {
      setMessage('Your cart is empty.')
      setLoading(false)
      return
    }

    const { data, error } = await supabase.rpc('place_order', {
      items: items.map((item) => ({
        product_id: item.product_id,
        quantity: item.quantity,
      })),
      payment_method: method,
      p_customer_name: String(formData.get('name') ?? ''),
      p_contact_no: String(formData.get('phone') ?? ''),
      p_delivery_address: String(formData.get('address') ?? ''),
    })

    if (error) {
      setMessage(error.message)
      setLoading(false)
      return
    }

    setOrderId(data as number)
    clear()
    router.refresh()
    setLoading(false)
  }

  if (orderId !== null) {
    return (
      <main className="checkout-success">
        <div className="checkout-success-card">
          <b aria-hidden="true">✓</b>
          <h1>Payment confirmed</h1>
          <p>Order #{orderId} has been placed successfully.</p>
          <Link href="/">Continue shopping</Link>
        </div>
      </main>
    )
  }

  return (
    <main className="checkout-page">
      <div className="checkout-shell">
        <Link className="checkout-back" href="/cart">← Back to cart</Link>

        <div className="checkout-layout">
          <section className="checkout-card">
            <h1>Checkout</h1>
            <form className="checkout-form" onSubmit={submitPayment}>
              <div className="checkout-row">
                <label className="checkout-field">
                  Full name
                  <input name="name" required autoComplete="name" defaultValue={customer?.full_name ?? ''} />
                </label>
                <label className="checkout-field">
                  Phone number
                  <input name="phone" required autoComplete="tel" defaultValue={customer?.contact_no ?? ''} />
                </label>
              </div>

              <label className="checkout-field">
                Delivery address
                <input name="address" required autoComplete="street-address" defaultValue={customer?.address ?? ''} />
              </label>

              <label className="checkout-field">
                Payment method
                <select
                  name="paymentMethod"
                  value={method}
                  onChange={(event) => setMethod(event.target.value as 'cash' | 'gcash' | 'credit')}
                >
                  <option value="cash">Cash</option>
                  <option value="gcash">GCash</option>
                  <option value="credit">Credit</option>
                </select>
              </label>

              {method === 'credit' && (
                <div className="credit-summary">
                  <div>
                    <span>Credit limit</span>
                    <strong>₱{(customer?.credit_limit ?? 0).toFixed(2)}</strong>
                  </div>
                  <div>
                    <span>Current balance</span>
                    <strong>₱{(customer?.balance ?? 0).toFixed(2)}</strong>
                  </div>
                  <div>
                    <span>Available credit</span>
                    <strong>₱{Math.max(0, (customer?.credit_limit ?? 0) - (customer?.balance ?? 0)).toFixed(2)}</strong>
                  </div>
                </div>
              )}

              {method === 'gcash' && (
                <p className="payment-note">This GCash sale will be recorded in the daily GCash report.</p>
              )}

              <button className="checkout-pay" type="submit" disabled={loading}>
                {loading ? 'Processing...' : `Pay ₱${total.toFixed(2)}`}
              </button>
              {message && <p className="checkout-message">{message}</p>}
            </form>
          </section>

          <aside className="checkout-card">
            <h2>Order summary</h2>
            {items.length === 0 ? (
              <p>Your cart is empty.</p>
            ) : (
              items.map((item) => (
                <div className="checkout-item" key={item.product_id}>
                  <div>
                    <strong>{item.name}</strong>
                    <small>Qty {item.quantity} × ₱{item.price.toFixed(2)}</small>
                  </div>
                  <strong>₱{(item.price * item.quantity).toFixed(2)}</strong>
                </div>
              ))
            )}
            <div className="checkout-total">
              <span>Total</span>
              <span>₱{total.toFixed(2)}</span>
            </div>
          </aside>
        </div>
      </div>
    </main>
  )
}
