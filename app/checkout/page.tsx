'use client'

import Link from 'next/link'
import { FormEvent, useState } from 'react'
import { useCart } from '@/lib/cart'
import { createClient } from '@/lib/supabase-browser'
import { useRouter } from 'next/navigation'

export default function CheckoutPage() {
  const router = useRouter()
  const supabase = createClient()
  const { items, total, clear } = useCart()
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [orderId, setOrderId] = useState<number | null>(null)
  const [method, setMethod] = useState('Cash on delivery')

  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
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
    })

    if (error) {
      setMessage(error.message)
      setLoading(false)
      return
    }

    setOrderId(data as number)
    clear()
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
            <p style={{ marginTop: -10, marginBottom: 18, color: '#777b78', fontSize: 12 }}>
              Demo checkout: no real card details are processed or stored.
            </p>
            <form className="checkout-form" onSubmit={submitPayment}>
              <div className="checkout-row">
                <label className="checkout-field">
                  Full name
                  <input name="name" required autoComplete="name" />
                </label>
                <label className="checkout-field">
                  Phone number
                  <input name="phone" required autoComplete="tel" />
                </label>
              </div>

              <label className="checkout-field">
                Delivery address
                <input name="address" required autoComplete="street-address" />
              </label>

              <label className="checkout-field">
                Payment method
                <select
                  name="paymentMethod"
                  value={method}
                  onChange={(event) => setMethod(event.target.value)}
                >
                  <option>Cash on delivery</option>
                  <option>Card</option>
                </select>
              </label>

              {method === 'Card' && (
                <>
                  <label className="checkout-field">
                    Card number
                    <input
                      name="cardNumber"
                      inputMode="numeric"
                      autoComplete="cc-number"
                      placeholder="4242 4242 4242 4242"
                      pattern="[0-9 ]{12,19}"
                      required
                    />
                  </label>
                  <div className="checkout-row">
                    <label className="checkout-field">
                      Expiry
                      <input name="expiry" autoComplete="cc-exp" placeholder="MM/YY" required />
                    </label>
                    <label className="checkout-field">
                      CVC
                      <input
                        name="cvc"
                        inputMode="numeric"
                        autoComplete="cc-csc"
                        pattern="[0-9]{3,4}"
                        placeholder="123"
                        required
                      />
                    </label>
                  </div>
                </>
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
