'use client'

import Link from 'next/link'
import Image from 'next/image'
import { useCart } from '@/lib/cart'

export default function CartPage() {
  const { items, total, setQuantity, remove } = useCart()

  return (
    <main className="cart-page">
      <div className="checkout-shell">
        <Link className="checkout-back" href="/">← Back to store</Link>

        <div className="cart-layout">
          <section className="checkout-card cart-card">
            <div className="cart-heading">
              <Image
                src="/cart-logo.png"
                alt=""
                width={72}
                height={72}
                className="cart-heading-logo"
              />
              <h1>Your Cart</h1>
            </div>

            {items.length === 0 ? (
              <div className="cart-empty">
                <Image
                  src="/cart-logo.png"
                  alt="Empty shopping cart"
                  width={140}
                  height={140}
                  className="cart-empty-logo"
                />
                <h2>Your cart is empty</h2>
                <p>Add products before proceeding to checkout.</p>
                <Link href="/">Browse products</Link>
              </div>
            ) : (
              items.map((item) => (
                <div className="cart-item" key={item.product_id}>
                  <div className="cart-item-details">
                    <strong>{item.name}</strong>
                    <small>₱{item.price.toFixed(2)} / {item.unit}</small>
                  </div>

                  <label className="cart-quantity">
                    <span>Quantity</span>
                    <input
                      type="number"
                      min={1}
                      max={item.stock}
                      value={item.quantity}
                      onChange={(event) => setQuantity(item.product_id, Number(event.target.value))}
                    />
                  </label>

                  <button
                    className="cart-remove"
                    type="button"
                    onClick={() => remove(item.product_id)}
                  >
                    Remove
                  </button>
                </div>
              ))
            )}
          </section>

          {items.length > 0 && (
            <aside className="checkout-card cart-summary">
              <h2>Order summary</h2>
              {items.map((item) => (
                <div className="checkout-item" key={item.product_id}>
                  <div>
                    <strong>{item.name}</strong>
                    <small>Qty {item.quantity} × ₱{item.price.toFixed(2)}</small>
                  </div>
                  <strong>₱{(item.price * item.quantity).toFixed(2)}</strong>
                </div>
              ))}
              <div className="checkout-total">
                <span>Total</span>
                <span>₱{total.toFixed(2)}</span>
              </div>
              <Link className="checkout-pay cart-checkout" href="/checkout">
                Proceed to checkout
              </Link>
            </aside>
          )}
        </div>
      </div>
    </main>
  )
}