'use client'

import { useCart } from '@/lib/cart'
import { useRouter } from 'next/navigation'

type Props = {
  product: { product_id: number; name: string; unit: string; price: number; stock: number }
}

export default function AddToCartButton({ product }: Props) {
  const { items, add } = useCart()
  const router = useRouter()
  const inCart = items.find((i) => i.product_id === product.product_id)?.quantity ?? 0
  const soldOut = product.stock <= 0
  const maxed = inCart >= product.stock

  function buyNow() {
    if (!soldOut && !maxed) {
      add(product)
      router.push('/checkout')
    }
  }

  return (
    <div className="product-actions">
      <button type="button" onClick={() => add(product)} disabled={soldOut || maxed}>
        {soldOut ? 'Out of stock' : maxed ? 'Stock limit reached' : 'Add to cart'}
      </button>
      <button type="button" onClick={buyNow} disabled={soldOut || maxed}>
        {soldOut ? 'Unavailable' : maxed ? 'Stock limit reached' : 'Buy now'}
      </button>
    </div>
  )
}