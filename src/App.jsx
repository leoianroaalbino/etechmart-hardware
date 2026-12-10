import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_KEY
)

export default function App() {
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [active, setActive] = useState('All')
  const [error, setError] = useState('')

  useEffect(() => {
    async function load() {
      const { data: cats } = await supabase.from('category').select('name').order('name')
      const { data, error } = await supabase
        .from('product')
        .select('product_id, sku, name, brand, price, unit, category(name), inventory(qty_in_stock, stock_status)')
        .order('name')
      if (error) setError(error.message)
      setCategories(cats || [])
      setProducts(data || [])
    }
    load()
  }, [])

  const shown = active === 'All' ? products : products.filter(p => p.category?.name === active)
  const label = s => (s === 'in_stock' ? 'In stock' : s === 'low_stock' ? 'Low stock' : 'Out of stock')

  return (
    <div style={{ fontFamily: 'Arial, sans-serif', background: '#f4f7f7', minHeight: '100vh' }}>
      <header style={{ background: '#0f9488', color: 'white', padding: '16px 32px' }}>
        <h1 style={{ margin: 0 }}>E-TechMart Hardware</h1>
        <p style={{ margin: 0 }}>Hardware Store (Albino)</p>
      </header>
      <main style={{ padding: 32 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 24 }}>
          {['All', ...categories.map(c => c.name)].map(c => (
            <button key={c} onClick={() => setActive(c)}
              style={{ padding: '8px 14px', borderRadius: 20, border: 'none', cursor: 'pointer',
                background: active === c ? '#0f9488' : 'white', color: active === c ? 'white' : '#222' }}>
              {c}
            </button>
          ))}
        </div>
        {error && <p style={{ color: 'red' }}>Error: {error}</p>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 16 }}>
          {shown.map(p => (
            <div key={p.product_id} style={{ background: 'white', borderRadius: 12, padding: 16 }}>
              <div style={{ height: 90, background: '#e3eeee', borderRadius: 8, marginBottom: 10 }} />
              <strong>{p.name}</strong>
              <div style={{ color: '#666', fontSize: 13 }}>{p.brand} · {p.category?.name}</div>
              <div style={{ color: '#0f9488', fontWeight: 'bold', fontSize: 18, margin: '6px 0' }}>
                ₱{Number(p.price).toLocaleString()} <small style={{ color: '#666', fontWeight: 'normal' }}>/ {p.unit}</small>
              </div>
              <div style={{ fontSize: 12 }}>{label(p.inventory?.stock_status)}</div>
            </div>
          ))}
        </div>
      </main>
    </div>
  )
}