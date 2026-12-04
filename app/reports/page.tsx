'use client'

import Link from 'next/link'
import { FormEvent, useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase-browser'

type Balance = {
  customer_id: number
  full_name: string
  credit_limit: number
  total_credit: number
  total_paid: number
  balance: number
}

type LowStock = {
  product_id: number
  name: string
  category: string
  unit: string
  stock_qty: number
  reorder_level: number
}

type DailySale = {
  sale_date: string
  cash_total: number
  credit_total: number
  grand_total: number
  gcash_total: number
}

type WeeklySale = {
  week_start: string
  cash_total: number
  credit_total: number
  grand_total: number
  gcash_total: number
}

type Gcash = {
  txn_date: string
  txn_type: string
  transactions: number
  total_amount: number
  total_fees: number
}

type Bestseller = {
  product_id: number
  name: string
  unit: string
  qty_sold: number
  sales_amount: number
}

export default function ReportsPage() {
  const supabase = createClient()
  const [balances, setBalances] = useState<Balance[]>([])
  const [lowStock, setLowStock] = useState<LowStock[]>([])
  const [dailySales, setDailySales] = useState<DailySale[]>([])
  const [weeklySales, setWeeklySales] = useState<WeeklySale[]>([])
  const [gcash, setGcash] = useState<Gcash[]>([])
  const [bestsellers, setBestsellers] = useState<Bestseller[]>([])
  const [paymentAmount, setPaymentAmount] = useState('')
  const [message, setMessage] = useState('')
  const [reportError, setReportError] = useState('')
  const [loading, setLoading] = useState(true)
  const [todayDate, setTodayDate] = useState('')

  const loadReports = useCallback(async () => {
    setLoading(true)
    try {
      const reportDate = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Manila',
      }).format(new Date())
      const [
        balancesResult,
        lowStockResult,
        dailyResult,
        weeklyResult,
        gcashResult,
        bestsellerResult,
      ] = await Promise.all([
        supabase.from('v_customers_with_balance').select('*').order('full_name'),
        supabase.from('v_low_stock').select('*').order('stock_qty'),
        supabase.from('v_daily_sales').select('*').order('sale_date', { ascending: false }).limit(7),
        supabase.from('v_weekly_sales').select('*').order('week_start', { ascending: false }).limit(8),
        supabase.from('v_daily_gcash').select('*').eq('txn_date', reportDate),
        supabase.from('v_best_sellers_this_week').select('*').order('qty_sold', { ascending: false }).limit(8),
      ])

      const failedResult = [
        balancesResult,
        lowStockResult,
        dailyResult,
        weeklyResult,
        gcashResult,
        bestsellerResult,
      ].find((result) => result.error)

      if (failedResult?.error) {
        setReportError(failedResult.error.message)
        return
      }

      setBalances((balancesResult.data ?? []).map((row) => ({
        ...row,
        credit_limit: Number(row.credit_limit),
        total_credit: Number(row.total_credit),
        total_paid: Number(row.total_paid),
        balance: Number(row.balance),
      })))
      setLowStock((lowStockResult.data ?? []).map((row) => ({
        ...row,
        stock_qty: Number(row.stock_qty),
        reorder_level: Number(row.reorder_level),
      })))
      setDailySales((dailyResult.data ?? []).map((row) => ({
        ...row,
        cash_total: Number(row.cash_total),
        credit_total: Number(row.credit_total),
        grand_total: Number(row.grand_total),
        gcash_total: Number(row.gcash_total),
      })))
      setWeeklySales((weeklyResult.data ?? []).map((row) => ({
        ...row,
        cash_total: Number(row.cash_total),
        credit_total: Number(row.credit_total),
        grand_total: Number(row.grand_total),
        gcash_total: Number(row.gcash_total),
      })))
      setGcash((gcashResult.data ?? []).map((row) => ({
        ...row,
        transactions: Number(row.transactions),
        total_amount: Number(row.total_amount),
        total_fees: Number(row.total_fees),
      })))
      setBestsellers((bestsellerResult.data ?? []).map((row) => ({
        ...row,
        qty_sold: Number(row.qty_sold),
        sales_amount: Number(row.sales_amount),
      })))
      setReportError('')
      setTodayDate(reportDate)
    } catch (error) {
      setReportError(error instanceof Error ? error.message : 'Unexpected error loading reports.')
    } finally {
      setLoading(false)
    }
  }, [supabase])

  useEffect(() => {
    void Promise.resolve().then(loadReports)
  }, [loadReports])

  async function recordPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    const amount = Number(paymentAmount)
    if (!amount || amount <= 0) {
      setMessage('Enter a valid payment amount.')
      return
    }

    const { error } = await supabase.rpc('record_credit_payment', { p_amount: amount })
    if (error) {
      setMessage(error.message)
      return
    }

    setPaymentAmount('')
    setMessage('Credit payment recorded.')
    await loadReports()
  }

  const today = dailySales.find((row) => row.sale_date === todayDate)
  const gcashToday = gcash.reduce(
    (totals, row) => ({
      transactions: totals.transactions + row.transactions,
      total_amount: totals.total_amount + row.total_amount,
      total_fees: totals.total_fees + row.total_fees,
    }),
    { transactions: 0, total_amount: 0, total_fees: 0 },
  )

  return (
    <main className="reports-page">
      <div className="reports-shell">
        <header className="reports-header">
          <h1>Sales &amp; Inventory</h1>
          <Link href="/">← Back to store</Link>
        </header>

        {reportError && <p className="reports-error" role="alert">Reports could not be loaded: {reportError}</p>}

        <section className="reports-grid">
          <article className="report-card">
            <h2>Today&apos;s Sales</h2>
            <div className="metric-grid">
              <div className="metric">
                <span>Cash</span>
                <strong>₱{(today?.cash_total ?? 0).toFixed(2)}</strong>
              </div>
              <div className="metric">
                <span>Credit</span>
                <strong>₱{(today?.credit_total ?? 0).toFixed(2)}</strong>
              </div>
              <div className="metric">
                <span>GCash</span>
                <strong>₱{(today?.gcash_total ?? 0).toFixed(2)}</strong>
              </div>
              <div className="metric">
                <span>Total</span>
                <strong>₱{(today?.grand_total ?? 0).toFixed(2)}</strong>
              </div>
            </div>
          </article>
          <article className="report-card">
            <h2>GCash Today</h2>
            <div className="metric-grid">
              <div className="metric">
                <span>Transactions</span>
                <strong>{gcashToday.transactions}</strong>
              </div>
              <div className="metric">
                <span>Total</span>
                <strong>₱{gcashToday.total_amount.toFixed(2)}</strong>
              </div>
              <div className="metric">
                <span>Fees</span>
                <strong>₱{gcashToday.total_fees.toFixed(2)}</strong>
              </div>
            </div>
          </article>
          <article className="report-card">
            <h2>Low Stock</h2>
            <div className="metric">
              <span>Items at or below reorder level</span>
              <strong>{lowStock.length}</strong>
            </div>
          </article>
        </section>

        <section className="report-columns">
          <article className="report-card table-card">
            <h3>Daily &amp; Weekly Sales</h3>
            <table>
              <thead>
                <tr><th>Period</th><th>Cash</th><th>Credit</th><th>GCash</th><th>Total</th></tr>
              </thead>
              <tbody>
                {dailySales.map((row) => (
                  <tr key={row.sale_date}>
                    <td>{row.sale_date}</td>
                    <td>₱{row.cash_total.toFixed(2)}</td>
                    <td>₱{row.credit_total.toFixed(2)}</td>
                    <td>₱{row.gcash_total.toFixed(2)}</td>
                    <td>₱{row.grand_total.toFixed(2)}</td>
                  </tr>
                ))}
                {weeklySales.map((row) => (
                  <tr key={row.week_start}>
                    <td>{row.week_start} <small>Week</small></td>
                    <td>₱{row.cash_total.toFixed(2)}</td>
                    <td>₱{row.credit_total.toFixed(2)}</td>
                    <td>₱{row.gcash_total.toFixed(2)}</td>
                    <td>₱{row.grand_total.toFixed(2)}</td>
                  </tr>
                ))}
                {!loading && dailySales.length === 0 && weeklySales.length === 0 && (
                  <tr><td colSpan={5}>No sales recorded yet.</td></tr>
                )}
                {loading && <tr><td colSpan={5}>Loading sales…</td></tr>}
              </tbody>
            </table>
          </article>

          <article className="report-card table-card">
            <h3>Best-Selling Products</h3>
            <table>
              <thead><tr><th>Product</th><th>Sold</th></tr></thead>
              <tbody>
                {bestsellers.map((row) => (
                  <tr key={row.product_id}>
                    <td>{row.name}<small>₱{row.sales_amount.toFixed(2)}</small></td>
                    <td>{row.qty_sold} {row.unit}</td>
                  </tr>
                ))}
                {!loading && bestsellers.length === 0 && (
                  <tr><td colSpan={2}>No products sold this week.</td></tr>
                )}
                {loading && <tr><td colSpan={2}>Loading products…</td></tr>}
              </tbody>
            </table>
          </article>
        </section>

        <section className="report-columns" id="stock">
          <article className="report-card table-card">
            <h3>Low-Stock Items</h3>
            <table>
              <thead><tr><th>Product</th><th>Category</th><th>Stock</th><th>Reorder</th></tr></thead>
              <tbody>
                {lowStock.map((row) => (
                  <tr key={row.product_id}>
                    <td>{row.name}</td>
                    <td>{row.category}</td>
                    <td>{row.stock_qty} {row.unit}</td>
                    <td>{row.reorder_level} {row.unit}</td>
                  </tr>
                ))}
                {!loading && lowStock.length === 0 && (
                  <tr><td colSpan={4}>No products are at or below reorder level.</td></tr>
                )}
                {loading && <tr><td colSpan={4}>Loading inventory…</td></tr>}
              </tbody>
            </table>
          </article>

          <article className="report-card">
            <h3>Credit Records &amp; Payment</h3>
            {balances.map((row) => (
              <div className="credit-payment-row" key={row.customer_id}>
                <div>
                  <strong>{row.full_name}</strong>
                  <small>Balance ₱{row.balance.toFixed(2)} / Limit ₱{row.credit_limit.toFixed(2)}</small>
                </div>
              </div>
            ))}
            {!loading && balances.length === 0 && (
              <p className="payment-message">No customers have an outstanding credit balance.</p>
            )}
            <form className="payment-form" onSubmit={recordPayment}>
              <input
                type="number"
                min="0.01"
                step="0.01"
                placeholder="Payment amount"
                value={paymentAmount}
                onChange={(event) => setPaymentAmount(event.target.value)}
              />
              <button type="submit">Record</button>
            </form>
            {message && <p className="payment-message">{message}</p>}
          </article>
        </section>
      </div>
    </main>
  )
}
