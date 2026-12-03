'use client'

import { useSyncExternalStore } from 'react'

export type CartItem = {
  product_id: number
  name: string
  unit: string
  price: number
  stock: number
  quantity: number
}

const KEY = 'my-store-cart'
const EMPTY: CartItem[] = []
const listeners = new Set<() => void>()

let lastRaw: string | null = null
let lastItems: CartItem[] = EMPTY

function read(): CartItem[] {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    // ignore (storage blocked)
  }
  if (raw !== lastRaw) {
    lastRaw = raw
    try {
      lastItems = raw ? JSON.parse(raw) : EMPTY
    } catch {
      lastItems = EMPTY
    }
  }
  return lastItems
}

function write(items: CartItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items))
  } catch {
    // ignore (storage blocked)
  }
  listeners.forEach((fn) => fn())
}

function subscribe(callback: () => void) {
  listeners.add(callback)
  window.addEventListener('storage', callback)
  return () => {
    listeners.delete(callback)
    window.removeEventListener('storage', callback)
  }
}

function getServerSnapshot() {
  return EMPTY
}

function clamp(quantity: number, stock: number) {
  return Math.max(1, Math.min(Math.floor(quantity) || 1, stock))
}

export function useCart() {
  const items = useSyncExternalStore(subscribe, read, getServerSnapshot)

  function add(product: Omit<CartItem, 'quantity'>) {
    const current = read()
    const found = current.find((i) => i.product_id === product.product_id)
    if (found) {
      write(
        current.map((i) =>
          i.product_id === product.product_id
            ? { ...i, price: product.price, stock: product.stock, quantity: clamp(i.quantity + 1, product.stock) }
            : i
        )
      )
    } else {
      write([...current, { ...product, quantity: 1 }])
    }
  }

  function setQuantity(productId: number, quantity: number) {
    write(read().map((i) => (i.product_id === productId ? { ...i, quantity: clamp(quantity, i.stock) } : i)))
  }

  function remove(productId: number) {
    write(read().filter((i) => i.product_id !== productId))
  }

  function clear() {
    write([])
  }

  const count = items.reduce((n, i) => n + i.quantity, 0)
  const total = items.reduce((sum, i) => sum + i.price * i.quantity, 0)

  return { items, count, total, add, setQuantity, remove, clear }
}