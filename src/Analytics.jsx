import { useState } from 'react'

/* ---------- small helpers ---------- */
export const peso = (n) =>
  '₱' + Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const short = (n) =>
  n >= 1e6 ? '₱' + (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? '₱' + Math.round(n / 1e3) + 'k' : '₱' + Math.round(n)
const one = (x) => (Array.isArray(x) ? x[0] : x)
const dateText = (d) => new Date(d).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })
const shortId = (id) => String(id || '').slice(0, 8).toUpperCase()
const dayLabel = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const midnight = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
const dayKey = (d) => {
  const x = new Date(d)
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0')
}
const COLORS = ['#0f9488', '#2563eb', '#d97706', '#7c3aed', '#dc2626', '#475569', '#16a34a', '#db2777']

/* ---------- order classification ---------- */
const payOf = (o) => one(o.payment_transaction)
const isActive = (o) => o.status !== 'cancelled'
const isPaid = (o) => isActive(o) && payOf(o)?.status === 'completed'
const isPending = (o) => isActive(o) && payOf(o)?.status === 'pending'
const startOf = (days) => { const t = midnight(new Date()); t.setDate(t.getDate() - (days - 1)); return t }
const inRange = (o, days) => new Date(o.created_at) >= startOf(days)
const sum = (list, f) => list.reduce((s, x) => s + Number(f(x) || 0), 0)

function dailySeries(orders, n) {
  const today = midnight(new Date())
  const days = []
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(today); d.setDate(today.getDate() - i)
    days.push({ key: dayKey(d), label: dayLabel(d), value: 0 })
  }
  const byKey = Object.fromEntries(days.map((d) => [d.key, d]))
  orders.filter(isPaid).forEach((o) => {
    const d = byKey[dayKey(o.created_at)]
    if (d) d.value += Number(o.total_amount)
  })
  return days
}

function weeklySeries(orders) {
  const labels = ['-3 Wk', '-2 Wk', '-1 Wk', 'This Wk']
  const out = labels.map((label) => ({ label, value: 0 }))
  const t0 = midnight(new Date())
  orders.filter(isPaid).forEach((o) => {
    const diff = Math.round((t0 - midnight(o.created_at)) / 86400000)
    const idx = Math.floor(diff / 7)
    if (idx >= 0 && idx < 4) out[3 - idx].value += Number(o.total_amount)
  })
  return out
}

function categoryTotals(orders) {
  const map = {}
  orders.filter(isPaid).forEach((o) =>
    (o.order_item || []).forEach((i) => {
      const name = one(i.product)?.category?.name || 'Other'
      map[name] = (map[name] || 0) + i.quantity * Number(i.unit_price)
    })
  )
  return Object.entries(map).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value)
}

/* ---------- charts (plain SVG) ---------- */
function niceMax(v) {
  if (v <= 0) return 100
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p
}

function Axes({ max, W, H, L, B, T }) {
  const ticks = [0, 0.25, 0.5, 0.75, 1]
  return ticks.map((t) => {
    const y = T + (H - T - B) * (1 - t)
    return (
      <g key={t}>
        <line x1={L} x2={W} y1={y} y2={y} stroke="#e3ebec" strokeDasharray="3 3" />
        <text x={L - 6} y={y + 4} textAnchor="end" fontSize="11" fill="#61757a">{short(max * t)}</text>
      </g>
    )
  })
}

export function BarChart({ data }) {
  const W = 600, H = 220, L = 52, B = 28, T = 10
  const max = niceMax(Math.max(...data.map((d) => d.value), 0))
  const bw = (W - L) / data.length
  const step = Math.ceil(data.length / 7)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Bar chart">
      <Axes max={max} W={W} H={H} L={L} B={B} T={T} />
      {data.map((d, i) => {
        const h = (H - T - B) * (d.value / max)
        return (
          <g key={i}>
            <rect x={L + i * bw + bw * 0.2} y={H - B - h} width={bw * 0.6} height={Math.max(h, d.value > 0 ? 2 : 0)} rx="3" fill="#0f9488">
              <title>{d.label}: {peso(d.value)}</title>
            </rect>
            {i % step === 0 && (
              <text x={L + i * bw + bw / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="#61757a">{d.label}</text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

export function LineChart({ data }) {
  const W = 600, H = 220, L = 52, B = 28, T = 10
  const max = niceMax(Math.max(...data.map((d) => d.value), 0))
  const x = (i) => L + ((W - L - 30) * i) / Math.max(data.length - 1, 1) + 8
  const y = (v) => T + (H - T - B) * (1 - v / max)
  const pts = data.map((d, i) => `${x(i)},${y(d.value)}`).join(' ')
  const area = `${x(0)},${H - B} ${pts} ${x(data.length - 1)},${H - B}`
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Line chart">
      <Axes max={max} W={W} H={H} L={L} B={B} T={T} />
      <polygon points={area} fill="#0f9488" opacity="0.12" />
      <polyline points={pts} fill="none" stroke="#0f9488" strokeWidth="2.5" />
      {data.map((d, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(d.value)} r="4" fill="#0f9488"><title>{d.label}: {peso(d.value)}</title></circle>
          <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#61757a">{d.label}</text>
        </g>
      ))}
    </svg>
  )
}

export function Donut({ slices }) {
  const total = sum(slices, (s) => s.value)
  const R = 70, C = 2 * Math.PI * R
  let acc = 0
  return (
    <div className="donutwrap">
      {total === 0 ? (
        <p className="muted">No paid sales in this period yet.</p>
      ) : (
        <svg viewBox="0 0 200 200" className="donut" role="img" aria-label="Sales by category">
          <g transform="rotate(-90 100 100)">
            {slices.map((s, i) => {
              const len = (s.value / total) * C
              const el = (
                <circle key={s.label} cx="100" cy="100" r={R} fill="none" stroke={COLORS[i % COLORS.length]}
                        strokeWidth="26" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc}>
                  <title>{s.label}: {peso(s.value)}</title>
                </circle>
              )
              acc += len
              return el
            })}
          </g>
          <text x="100" y="95" textAnchor="middle" fontSize="11" fill="#61757a">PAID TOTAL</text>
          <text x="100" y="116" textAnchor="middle" fontSize="18" fontWeight="700" fill="#17262b">{short(total)}</text>
        </svg>
      )}
      <div className="legend">
        {slices.map((s, i) => (
          <div className="row" key={s.label}>
            <span><i className="dot" style={{ background: COLORS[i % COLORS.length] }} />{s.label}</span>
            <span>{peso(s.value)} <span className="muted">({total ? ((s.value / total) * 100).toFixed(1) : '0.0'}%)</span></span>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------- Overview tab ---------- */
export function Overview({ orders, stock }) {
  const last30 = orders.filter((o) => inRange(o, 30))
  const lowItems = stock.filter((p) => one(p.inventory) && one(p.inventory).stock_status !== 'in_stock')
  return (
    <>
      <div className="stats">
        <div className="card stat"><span>Paid sales (30 days)</span><strong>{peso(sum(last30.filter(isPaid), (o) => o.total_amount))}</strong></div>
        <div className="card stat"><span>Pending (30 days)</span><strong>{peso(sum(last30.filter(isPending), (o) => o.total_amount))}</strong></div>
        <div className="card stat"><span>Active orders (30 days)</span><strong>{last30.filter(isActive).length}</strong></div>
        <div className="card stat"><span>Low / out of stock</span><strong>{lowItems.length}</strong></div>
      </div>
      <div className="two even">
        <div className="card">
          <p className="eyebrow">Last 7 days</p>
          <h3>Daily Paid Sales</h3>
          <LineChart data={dailySeries(orders, 7)} />
        </div>
        <div className="card">
          <p className="eyebrow">Revenue mix</p>
          <h3>Sales by Category</h3>
          <Donut slices={categoryTotals(last30)} />
        </div>
      </div>
      <h3>Needs restock ({lowItems.length})</h3>
      {lowItems.length === 0 && <p className="muted">Everything is stocked.</p>}
      {lowItems.map((p) => {
        const inv = one(p.inventory)
        return (
          <div key={p.product_id} className="card row">
            <span>{p.name} <span className="muted">({p.sku}) · {one(p.supplier)?.name || 'no supplier'}</span></span>
            <span className={'badge ' + inv.stock_status}>
              {inv.stock_status === 'out_of_stock' ? 'Out of stock' : `${inv.qty_in_stock} left`}
            </span>
          </div>
        )
      })}
    </>
  )
}

/* ---------- Reports tab ---------- */
function download(name, headers, rows) {
  const esc = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'
  const csv = [headers, ...rows].map((r) => r.map(esc).join(',')).join('\n')
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

const TABS = ['Sales', 'Best sellers', 'Inventory', 'Customers', 'Suppliers', 'Transactions']

function buildReport(tab, orders, stock, suppliers) {
  const paid = orders.filter(isPaid)
  if (tab === 'Sales') {
    const methods = {}
    orders.filter(isActive).forEach((o) => {
      const m = payOf(o)?.method || 'Unknown'
      methods[m] = methods[m] || { paid: 0, pending: 0 }
      if (isPaid(o)) methods[m].paid += Number(o.total_amount)
      else if (isPending(o)) methods[m].pending += Number(o.total_amount)
    })
    const totalPaid = sum(Object.values(methods), (m) => m.paid)
    return {
      cols: [{ h: 'Revenue stream' }, { h: 'Paid revenue', money: true }, { h: 'Pending amount', money: true }, { h: 'Share of paid', pct: true }],
      rows: Object.entries(methods).sort((a, b) => b[1].paid - a[1].paid)
        .map(([m, v]) => [m, v.paid, v.pending, totalPaid ? (v.paid / totalPaid) * 100 : 0]),
    }
  }
  if (tab === 'Best sellers') {
    const map = {}
    paid.forEach((o) => (o.order_item || []).forEach((i) => {
      const p = one(i.product); if (!p) return
      map[p.product_id] = map[p.product_id] || { p, qty: 0, rev: 0 }
      map[p.product_id].qty += i.quantity
      map[p.product_id].rev += i.quantity * Number(i.unit_price)
    }))
    return {
      cols: [{ h: 'Rank' }, { h: 'Product' }, { h: 'SKU' }, { h: 'Category' }, { h: 'Units sold' }, { h: 'Revenue', money: true }],
      rows: Object.values(map).sort((a, b) => b.rev - a.rev).slice(0, 10)
        .map((x, i) => [i + 1, x.p.name, x.p.sku, one(x.p.category)?.name || '', x.qty, x.rev]),
    }
  }
  if (tab === 'Inventory') {
    return {
      cols: [{ h: 'SKU' }, { h: 'Product' }, { h: 'Category' }, { h: 'In stock' }, { h: 'Restock level' }, { h: 'Total sold' }, { h: 'Stock value', money: true }, { h: 'Status' }],
      rows: stock.filter((p) => one(p.inventory)).map((p) => {
        const inv = one(p.inventory)
        return [p.sku, p.name, one(p.category)?.name || '', inv.qty_in_stock, inv.restock_level, inv.total_sold,
          inv.qty_in_stock * Number(p.price), inv.stock_status.replace('_', ' ')]
      }),
    }
  }
  if (tab === 'Customers') {
    const map = {}
    orders.filter(isActive).forEach((o) => {
      const c = one(o.customer); const u = one(c?.app_user)
      const k = c?.customer_id || 'unknown'
      map[k] = map[k] || { name: u?.full_name || 'Unknown', email: u?.email || '', n: 0, spent: 0, last: o.created_at }
      map[k].n += 1
      if (isPaid(o)) map[k].spent += Number(o.total_amount)
      if (new Date(o.created_at) > new Date(map[k].last)) map[k].last = o.created_at
    })
    return {
      cols: [{ h: 'Customer' }, { h: 'Email' }, { h: 'Orders' }, { h: 'Total paid', money: true }, { h: 'Last order', date: true }],
      rows: Object.values(map).sort((a, b) => b.spent - a.spent).map((c) => [c.name, c.email, c.n, c.spent, c.last]),
    }
  }
  if (tab === 'Suppliers') {
    const sold = {}
    paid.forEach((o) => (o.order_item || []).forEach((i) => {
      const s = one(one(i.product)?.supplier)?.name || 'No supplier'
      sold[s] = sold[s] || { qty: 0, rev: 0 }
      sold[s].qty += i.quantity
      sold[s].rev += i.quantity * Number(i.unit_price)
    }))
    return {
      cols: [{ h: 'Supplier' }, { h: 'Contact' }, { h: 'Products supplied' }, { h: 'Units sold' }, { h: 'Revenue', money: true }, { h: 'Open purchase orders' }],
      rows: suppliers.map((s) => [
        s.name, s.contact_email || s.contact_phone || '',
        stock.filter((p) => one(p.supplier)?.name === s.name).length,
        sold[s.name]?.qty || 0, sold[s.name]?.rev || 0,
        (s.purchase_order || []).filter((p) => p.status === 'ordered').length,
      ]),
    }
  }
  // Transactions
  return {
    cols: [{ h: 'Date', date: true }, { h: 'Order' }, { h: 'Customer' }, { h: 'Method' }, { h: 'Amount', money: true }, { h: 'Payment status' }, { h: 'Order status' }],
    rows: orders.map((o) => [
      o.created_at, '#' + shortId(o.order_id), one(one(o.customer)?.app_user)?.full_name || '',
      payOf(o)?.method || '', Number(o.total_amount), payOf(o)?.status || '', o.status,
    ]),
  }
}

export function Reports({ orders, stock, suppliers, flash }) {
  const [tab, setTab] = useState('Sales')
  const [days, setDays] = useState(30)
  const inPeriod = orders.filter((o) => inRange(o, days))
  const report = buildReport(tab, inPeriod, stock, suppliers)

  const show = (c, v) =>
    c.money ? peso(v) : c.pct ? Number(v).toFixed(1) + '%' : c.date ? dateText(v) : v

  function exportCsv() {
    if (report.rows.length === 0) return flash('Nothing to export for this report')
    const file = `hardware-${tab.toLowerCase().replace(' ', '-')}-${days}d.csv`
    download(file, report.cols.map((c) => c.h), report.rows)
  }

  return (
    <div>
      <div className="card">
        <div className="chips">
          {TABS.map((t) => (
            <button key={t} className={'chip' + (tab === t ? ' on' : '')} onClick={() => setTab(t)}>{t}</button>
          ))}
        </div>
        <div className="chips">
          {[7, 14, 30].map((d) => (
            <button key={d} className={'chip' + (days === d ? ' on' : '')} onClick={() => setDays(d)}>{d} Days</button>
          ))}
        </div>
        <button className="primary" onClick={exportCsv}>Export CSV</button>
      </div>

      {tab === 'Sales' && (
        <>
          <div className="stats">
            <div className="card stat"><span>Paid sales ({days} days)</span><strong>{peso(sum(inPeriod.filter(isPaid), (o) => o.total_amount))}</strong></div>
            <div className="card stat"><span>Pending ({days} days)</span><strong>{peso(sum(inPeriod.filter(isPending), (o) => o.total_amount))}</strong></div>
            <div className="card stat"><span>Active orders ({days} days)</span><strong>{inPeriod.filter(isActive).length}</strong></div>
          </div>
          <div className="two even">
            <div className="card">
              <p className="eyebrow">Daily bar chart (up to 14 days)</p>
              <h3>Daily Paid Revenue</h3>
              <BarChart data={dailySeries(orders, Math.min(days, 14))} />
            </div>
            <div className="card">
              <p className="eyebrow">4-week trend</p>
              <h3>Weekly Paid Revenue</h3>
              <BarChart data={weeklySeries(orders)} />
            </div>
          </div>
        </>
      )}

      <div className="scroll">
        <table className="table">
          <thead><tr>{report.cols.map((c) => <th key={c.h}>{c.h}</th>)}</tr></thead>
          <tbody>
            {report.rows.map((r, i) => (
              <tr key={i}>{r.map((v, k) => <td key={k}>{show(report.cols[k], v)}</td>)}</tr>
            ))}
          </tbody>
        </table>
        {report.rows.length === 0 && <p className="muted">No data for this period yet.</p>}
      </div>
    </div>
  )
}
