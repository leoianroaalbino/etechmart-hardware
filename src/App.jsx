import { useEffect, useState, useCallback } from 'react'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_KEY
)

const peso = (n) =>
  '₱' + Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const one = (x) => (Array.isArray(x) ? x[0] : x)
const shortId = (id) => String(id || '').slice(0, 8).toUpperCase()
const dateText = (d) => new Date(d).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })

const PAYMENT_METHODS = ['GCash', 'PayMaya', 'Credit Card', 'Bank Transfer', 'Cash on Delivery']
const ORDER_STATUSES = ['pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled']

export default function App() {
  const [session, setSession] = useState(null)
  const [ready, setReady] = useState(false)
  const [me, setMe] = useState(null)
  const [view, setView] = useState('login')
  const [product, setProduct] = useState(null)
  const [orderId, setOrderId] = useState(null)
  const [cartCount, setCartCount] = useState(0)
  const [toast, setToast] = useState('')

  const flash = useCallback((msg) => {
    setToast(msg)
    setTimeout(() => setToast(''), 3000)
  }, [])

  // ---- auth ----
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) {
      setMe(null)
      setCartCount(0)
      return
    }
    ;(async () => {
      const { data: user } = await supabase
        .from('app_user').select('*').eq('auth_id', session.user.id).maybeSingle()
      if (!user) return
      const { data: customer } = await supabase
        .from('customer').select('*').eq('user_id', user.user_id).maybeSingle()
      setMe({ user, customer })
      setView((v) => (v === 'login' ? (user.role === 'customer' ? 'shop' : 'admin') : v))
    })()
  }, [session])

  const isAdmin = me && me.user.role !== 'customer'

  // ---- cart helpers ----
  const getCartId = useCallback(async (create) => {
    const { data } = await supabase
      .from('cart').select('cart_id').eq('customer_id', me.customer.customer_id).limit(1).maybeSingle()
    if (data) return data.cart_id
    if (!create) return null
    const { data: c, error } = await supabase
      .from('cart')
      .insert({ org_id: me.user.org_id, customer_id: me.customer.customer_id })
      .select('cart_id').single()
    if (error) throw error
    return c.cart_id
  }, [me])

  const refreshCount = useCallback(async () => {
    if (!me?.customer) return
    const cartId = await getCartId(false)
    if (!cartId) return setCartCount(0)
    const { data } = await supabase.from('cart_item').select('quantity').eq('cart_id', cartId)
    setCartCount((data || []).reduce((s, i) => s + i.quantity, 0))
  }, [me, getCartId])

  useEffect(() => { refreshCount() }, [refreshCount])

  async function addToCart(p, qty = 1) {
    if (!me?.customer) { setView('login'); return }
    const inv = one(p.inventory)
    const stock = inv ? inv.qty_in_stock : 0
    try {
      const cartId = await getCartId(true)
      const { data: existing } = await supabase
        .from('cart_item').select('cart_item_id, quantity')
        .eq('cart_id', cartId).eq('product_id', p.product_id).maybeSingle()
      const newQty = (existing ? existing.quantity : 0) + qty
      if (newQty > stock) return flash(`Only ${stock} in stock`)
      const { error } = existing
        ? await supabase.from('cart_item').update({ quantity: newQty }).eq('cart_item_id', existing.cart_item_id)
        : await supabase.from('cart_item').insert({
            cart_id: cartId, org_id: me.user.org_id, product_id: p.product_id, quantity: qty,
          })
      if (error) throw error
      flash('Added to cart')
      refreshCount()
    } catch (e) {
      flash(e.message)
    }
  }

  async function logout() {
    await supabase.auth.signOut()
    setView('login')
  }

  if (!ready) return <div className="center">Loading...</div>

  return (
    <div className="app">
      <header className="nav">
        <div className="brand" onClick={() => setView(me ? 'shop' : 'login')}>
          E-TechMart <span>Hardware</span>
        </div>
        {view !== 'login' && (
          <nav>
            <button className={view === 'shop' ? 'on' : ''} onClick={() => setView('shop')}>Shop</button>
            {me && <button className={view === 'cart' ? 'on' : ''} onClick={() => setView('cart')}>Cart ({cartCount})</button>}
            {me && <button className={view === 'orders' ? 'on' : ''} onClick={() => setView('orders')}>My Orders</button>}
            {isAdmin && <button className={view === 'admin' ? 'on' : ''} onClick={() => setView('admin')}>Admin</button>}
            {me ? <button onClick={logout}>Logout ({me.user.full_name})</button>
                : <button onClick={() => setView('login')}>Sign in</button>}
          </nav>
        )}
      </header>

      <main>
        {view === 'login' && <Login onGuest={() => setView('shop')} flash={flash} />}
        {view === 'shop' && <Shop onOpen={(p) => { setProduct(p); setView('product') }} onAdd={addToCart} />}
        {view === 'product' && product && (
          <ProductPage product={product} onBack={() => setView('shop')} onAdd={addToCart} />
        )}
        {view === 'cart' && me && (
          <Cart getCartId={getCartId} refreshCount={refreshCount} flash={flash}
                onCheckout={() => setView('checkout')} onShop={() => setView('shop')} />
        )}
        {view === 'checkout' && me && (
          <Checkout getCartId={getCartId} flash={flash}
                    onDone={(id) => { setOrderId(id); refreshCount(); setView('confirmed') }}
                    onBack={() => setView('cart')} />
        )}
        {view === 'confirmed' && (
          <Confirmed orderId={orderId} onShop={() => setView('shop')} onOrders={() => setView('orders')} />
        )}
        {view === 'orders' && me && <Orders me={me} />}
        {view === 'admin' && isAdmin && <Admin flash={flash} onShop={() => setView('shop')} />}
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

/* ---------------- Login ---------------- */
function Login({ onGuest, flash }) {
  const [mode, setMode] = useState('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    if (mode === 'in') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) flash(error.message)
    } else {
      const { data, error } = await supabase.auth.signUp({
        email, password, options: { data: { full_name: name } },
      })
      if (error) flash(error.message)
      else if (!data.session) flash('Account created. Check your email to confirm, then sign in.')
    }
    setBusy(false)
  }

  return (
    <div className="login">
      <h1>E-TechMart <span>Hardware</span></h1>
      <p className="muted">Tools, paint, plumbing, electrical and building supplies.</p>
      <form className="card" onSubmit={submit}>
        <h2>{mode === 'in' ? 'Sign in' : 'Create account'}</h2>
        {mode === 'up' && (
          <label>Full name
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
        )}
        <label>Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>Password
          <input type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <button className="primary" disabled={busy}>{mode === 'in' ? 'Sign in' : 'Sign up'}</button>
        <button type="button" className="link" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
          {mode === 'in' ? 'New here? Create an account' : 'Already have an account? Sign in'}
        </button>
        <button type="button" className="link" onClick={onGuest}>Just browse the shop</button>
      </form>
    </div>
  )
}

/* ---------------- Shop ---------------- */
function StockBadge({ inv }) {
  const s = inv ? inv.stock_status : 'out_of_stock'
  const text = s === 'in_stock' ? 'In stock' : s === 'low_stock' ? `Low stock (${inv.qty_in_stock})` : 'Out of stock'
  return <span className={'badge ' + s}>{text}</span>
}

function Shop({ onOpen, onAdd }) {
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [cat, setCat] = useState('All')
  const [q, setQ] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    ;(async () => {
      const [c, p] = await Promise.all([
        supabase.from('category').select('name').order('name'),
        supabase.from('product')
          .select('*, category(name), inventory(qty_in_stock, stock_status)')
          .eq('status', 'active').order('name'),
      ])
      if (c.error || p.error) return setErr((c.error || p.error).message)
      setCategories(c.data.map((x) => x.name))
      setProducts(p.data)
    })()
  }, [])

  const shown = products.filter(
    (p) =>
      (cat === 'All' || p.category?.name === cat) &&
      (p.name + ' ' + (p.brand || '')).toLowerCase().includes(q.toLowerCase())
  )

  return (
    <div>
      <div className="bar">
        <input className="search" placeholder="Search tools, brands..." value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="chips">
        {['All', ...categories].map((c) => (
          <button key={c} className={'chip' + (cat === c ? ' on' : '')} onClick={() => setCat(c)}>{c}</button>
        ))}
      </div>
      {err && <p className="error">{err}</p>}
      <div className="grid">
        {shown.map((p) => {
          const inv = one(p.inventory)
          return (
            <div key={p.product_id} className="card product">
              <div className="thumb" onClick={() => onOpen(p)}>{p.category?.name}</div>
              <h3 onClick={() => onOpen(p)}>{p.name}</h3>
              <p className="muted">{p.brand}</p>
              <div className="row">
                <strong>{peso(p.price)}</strong>
                <StockBadge inv={inv} />
              </div>
              <button className="primary" disabled={!inv || inv.qty_in_stock === 0} onClick={() => onAdd(p)}>
                Add to Cart
              </button>
            </div>
          )
        })}
      </div>
      {!err && shown.length === 0 && <p className="muted">No products found.</p>}
    </div>
  )
}

/* ---------------- Product details ---------------- */
function ProductPage({ product: p, onBack, onAdd }) {
  const [qty, setQty] = useState(1)
  const [reviews, setReviews] = useState([])
  const inv = one(p.inventory)
  const specs = Object.entries(p.specifications || {})

  useEffect(() => {
    supabase.from('product_review').select('rating, comment, created_at')
      .eq('product_id', p.product_id).order('created_at', { ascending: false })
      .then(({ data }) => setReviews(data || []))
  }, [p])

  return (
    <div>
      <button className="link" onClick={onBack}>← Back to Shop</button>
      <div className="detail">
        <div className="thumb big">{p.category?.name}</div>
        <div>
          <h2>{p.name}</h2>
          <p className="muted">{[p.brand, p.model].filter(Boolean).join(' · ')} · SKU {p.sku}</p>
          <p className="price">{peso(p.price)} <span className="muted">/ {p.unit}</span></p>
          <p>Rating: {Number(p.rating || 0).toFixed(1)} / 5 <StockBadge inv={inv} /></p>
          <p>{p.description}</p>
          {specs.length > 0 && (
            <table className="table">
              <tbody>
                {specs.map(([k, v]) => (
                  <tr key={k}><td>{k}</td><td>{String(v)}</td></tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="row left">
            <input type="number" min="1" max={inv?.qty_in_stock || 1} value={qty}
                   onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))} className="qty" />
            <button className="primary" disabled={!inv || inv.qty_in_stock === 0} onClick={() => onAdd(p, qty)}>
              Add to Cart
            </button>
          </div>
        </div>
      </div>
      <h3>Reviews</h3>
      {reviews.length === 0 && <p className="muted">No reviews yet.</p>}
      {reviews.map((r, i) => (
        <div key={i} className="card"><strong>{'★'.repeat(r.rating)}</strong> {r.comment}</div>
      ))}
    </div>
  )
}

/* ---------------- Cart ---------------- */
function Cart({ getCartId, refreshCount, flash, onCheckout, onShop }) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    const cartId = await getCartId(false)
    if (!cartId) { setItems([]); setLoading(false); return }
    const { data } = await supabase
      .from('cart_item')
      .select('cart_item_id, quantity, product(product_id, name, price, unit, inventory(qty_in_stock))')
      .eq('cart_id', cartId)
    setItems(data || [])
    setLoading(false)
  }, [getCartId])

  useEffect(() => { load() }, [load])

  async function setQty(item, q) {
    const stock = one(item.product.inventory)?.qty_in_stock ?? 0
    if (q > stock) return flash(`Only ${stock} in stock`)
    if (q < 1) {
      await supabase.from('cart_item').delete().eq('cart_item_id', item.cart_item_id)
    } else {
      await supabase.from('cart_item').update({ quantity: q }).eq('cart_item_id', item.cart_item_id)
    }
    await load()
    refreshCount()
  }

  const total = items.reduce((s, i) => s + i.quantity * i.product.price, 0)
  if (loading) return <p>Loading cart...</p>

  return (
    <div>
      <h2>Your Cart</h2>
      {items.length === 0 ? (
        <p className="muted">Your cart is empty. <button className="link" onClick={onShop}>Go to the shop</button></p>
      ) : (
        <>
          <table className="table">
            <thead><tr><th>Item</th><th>Price</th><th>Qty</th><th>Subtotal</th><th></th></tr></thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.cart_item_id}>
                  <td>{i.product.name}</td>
                  <td>{peso(i.product.price)}</td>
                  <td>
                    <button className="small" onClick={() => setQty(i, i.quantity - 1)}>−</button>
                    <span className="qtynum">{i.quantity}</span>
                    <button className="small" onClick={() => setQty(i, i.quantity + 1)}>+</button>
                  </td>
                  <td>{peso(i.quantity * i.product.price)}</td>
                  <td><button className="small danger" onClick={() => setQty(i, 0)}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row">
            <h3>Total: {peso(total)}</h3>
            <button className="primary" onClick={onCheckout}>Checkout</button>
          </div>
        </>
      )}
    </div>
  )
}

/* ---------------- Checkout ---------------- */
function Checkout({ getCartId, flash, onDone, onBack }) {
  const [items, setItems] = useState([])
  const [f, setF] = useState({ street: '', barangay: '', city: '', province: '', postal: '' })
  const [method, setMethod] = useState('GCash')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    ;(async () => {
      const cartId = await getCartId(false)
      if (!cartId) return
      const { data } = await supabase
        .from('cart_item').select('quantity, product(name, price)').eq('cart_id', cartId)
      setItems(data || [])
    })()
  }, [getCartId])

  const total = items.reduce((s, i) => s + i.quantity * i.product.price, 0)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  async function place(e) {
    e.preventDefault()
    setBusy(true)
    const { data, error } = await supabase.rpc('place_order', {
      p_method: method, p_street: f.street, p_barangay: f.barangay,
      p_city: f.city, p_province: f.province, p_postal: f.postal,
    })
    setBusy(false)
    if (error) return flash(error.message)
    onDone(data)
  }

  return (
    <div>
      <button className="link" onClick={onBack}>← Back to cart</button>
      <h2>Checkout</h2>
      <div className="two">
        <form className="card" onSubmit={place}>
          <h3>Delivery address</h3>
          <label>Street<input value={f.street} onChange={set('street')} required /></label>
          <label>Barangay<input value={f.barangay} onChange={set('barangay')} /></label>
          <label>City<input value={f.city} onChange={set('city')} required /></label>
          <label>Province<input value={f.province} onChange={set('province')} /></label>
          <label>Postal code<input value={f.postal} onChange={set('postal')} /></label>
          <h3>Payment method</h3>
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            {PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}
          </select>
          <button className="primary" disabled={busy || items.length === 0}>Place Order</button>
        </form>
        <div className="card">
          <h3>Order summary</h3>
          {items.map((i, k) => (
            <div className="row" key={k}>
              <span>{i.quantity} × {i.product.name}</span>
              <span>{peso(i.quantity * i.product.price)}</span>
            </div>
          ))}
          <hr />
          <div className="row"><strong>Total</strong><strong>{peso(total)}</strong></div>
        </div>
      </div>
    </div>
  )
}

/* ---------------- Order confirmed ---------------- */
function Confirmed({ orderId, onShop, onOrders }) {
  const [order, setOrder] = useState(null)
  useEffect(() => {
    if (!orderId) return
    supabase.from('orders').select('*').eq('order_id', orderId).maybeSingle()
      .then(({ data }) => setOrder(data))
  }, [orderId])
  return (
    <div className="center card narrow">
      <div className="check">✓</div>
      <h2>Order Confirmed</h2>
      <p>Order #{shortId(orderId)}</p>
      {order && <p>Total: <strong>{peso(order.total_amount)}</strong> · Status: {order.status}</p>}
      <div className="row">
        <button onClick={onOrders}>View my orders</button>
        <button className="primary" onClick={onShop}>Back to Shop</button>
      </div>
    </div>
  )
}

/* ---------------- My orders ---------------- */
function Orders({ me }) {
  const [orders, setOrders] = useState(null)
  useEffect(() => {
    supabase.from('orders')
      .select('*, order_item(quantity, unit_price, product(name)), payment_transaction(method, status)')
      .eq('customer_id', me.customer.customer_id)
      .order('created_at', { ascending: false })
      .then(({ data }) => setOrders(data || []))
  }, [me])

  if (!orders) return <p>Loading orders...</p>
  return (
    <div>
      <h2>My Orders</h2>
      {orders.length === 0 && <p className="muted">No orders yet.</p>}
      {orders.map((o) => (
        <div key={o.order_id} className="card">
          <div className="row">
            <strong>#{shortId(o.order_id)}</strong>
            <span className={'badge s-' + o.status}>{o.status}</span>
          </div>
          <p className="muted">
            {dateText(o.created_at)} · {one(o.payment_transaction)?.method}
          </p>
          {o.order_item.map((i, k) => (
            <div className="row" key={k}>
              <span>{i.quantity} × {i.product?.name}</span>
              <span>{peso(i.quantity * i.unit_price)}</span>
            </div>
          ))}
          <hr />
          <div className="row"><strong>Total</strong><strong>{peso(o.total_amount)}</strong></div>
        </div>
      ))}
    </div>
  )
}

/* ---------------- Admin dashboard ---------------- */
function Admin({ flash, onShop }) {
  const [tab, setTab] = useState('overview')
  const [orders, setOrders] = useState([])
  const [stock, setStock] = useState([])
  const [syncs, setSyncs] = useState([])
  const [lastSync, setLastSync] = useState(null)

  const load = useCallback(async () => {
    const [o, s, l] = await Promise.all([
      supabase.from('orders')
        .select('*, customer(app_user(full_name, email)), payment_transaction(method, status)')
        .order('created_at', { ascending: false }),
      supabase.from('product')
        .select('product_id, sku, name, price, status, category(name), inventory(inventory_id, qty_in_stock, restock_level, stock_status, total_sold)')
        .order('name'),
      supabase.from('central_sync_log').select('*').order('synced_at', { ascending: false }).limit(10),
    ])
    if (o.error) flash(o.error.message)
    setOrders(o.data || [])
    setStock(s.data || [])
    setSyncs(l.data || [])
  }, [flash])

  useEffect(() => { load() }, [load])

  const revenue = orders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + Number(o.total_amount), 0)
  const pending = orders.filter((o) => o.status === 'pending' || o.status === 'paid').length
  const lowItems = stock.filter((p) => one(p.inventory) && one(p.inventory).stock_status !== 'in_stock')

  async function changeStatus(o, status) {
    if (status === o.status) return
    const { error } = await supabase.from('orders').update({ status }).eq('order_id', o.order_id)
    if (error) return flash(error.message)
    const pay = one(o.payment_transaction)
    if (status === 'delivered' && pay?.status === 'pending') {
      await supabase.from('payment_transaction')
        .update({ status: 'completed', paid_at: new Date().toISOString() }).eq('order_id', o.order_id)
    }
    if (status === 'cancelled') {
      const { data: its } = await supabase.from('order_item').select('product_id, quantity').eq('order_id', o.order_id)
      for (const it of its || []) {
        const { data: inv } = await supabase.from('inventory')
          .select('qty_in_stock, total_sold').eq('product_id', it.product_id).single()
        await supabase.from('inventory').update({
          qty_in_stock: inv.qty_in_stock + it.quantity,
          total_sold: Math.max(0, inv.total_sold - it.quantity),
          updated_at: new Date().toISOString(),
        }).eq('product_id', it.product_id)
      }
    }
    flash('Order updated')
    load()
  }

  async function saveStock(p, qty, price) {
    const inv = one(p.inventory)
    const a = await supabase.from('inventory')
      .update({ qty_in_stock: qty, updated_at: new Date().toISOString() }).eq('inventory_id', inv.inventory_id)
    const b = await supabase.from('product').update({ price }).eq('product_id', p.product_id)
    if (a.error || b.error) return flash((a.error || b.error).message)
    flash('Saved')
    load()
  }

  async function sync() {
    const { data, error } = await supabase.rpc('sync_to_central')
    if (error) return flash(error.message)
    setLastSync(data)
    flash('Synced to central')
    load()
  }

  return (
    <div>
      <div className="row">
        <h2>Admin Dashboard</h2>
        <button onClick={onShop}>View Shop</button>
      </div>
      <div className="chips">
        {['overview', 'orders', 'inventory', 'central'].map((t) => (
          <button key={t} className={'chip' + (tab === t ? ' on' : '')} onClick={() => setTab(t)}>
            {t === 'central' ? 'central sync' : t}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <>
          <div className="stats">
            <div className="card stat"><span>Revenue</span><strong>{peso(revenue)}</strong></div>
            <div className="card stat"><span>Orders</span><strong>{orders.length}</strong></div>
            <div className="card stat"><span>To process</span><strong>{pending}</strong></div>
            <div className="card stat"><span>Low / out of stock</span><strong>{lowItems.length}</strong></div>
          </div>
          <h3>Needs restocking</h3>
          {lowItems.length === 0 && <p className="muted">Everything is stocked.</p>}
          {lowItems.map((p) => (
            <div key={p.product_id} className="card row">
              <span>{p.name} <span className="muted">({p.sku})</span></span>
              <StockBadge inv={one(p.inventory)} />
            </div>
          ))}
        </>
      )}

      {tab === 'orders' && (
        <div className="scroll">
          <table className="table">
            <thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Payment</th><th>Total</th><th>Status</th></tr></thead>
            <tbody>
              {orders.map((o) => {
                const u = one(o.customer)?.app_user
                const pay = one(o.payment_transaction)
                return (
                  <tr key={o.order_id}>
                    <td>#{shortId(o.order_id)}</td>
                    <td>{one(u)?.full_name}<br /><span className="muted">{one(u)?.email}</span></td>
                    <td>{dateText(o.created_at)}</td>
                    <td>{pay?.method}<br /><span className="muted">{pay?.status}</span></td>
                    <td>{peso(o.total_amount)}</td>
                    <td>
                      <select value={o.status} onChange={(e) => changeStatus(o, e.target.value)}>
                        {ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}
                      </select>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {orders.length === 0 && <p className="muted">No orders yet.</p>}
        </div>
      )}

      {tab === 'inventory' && (
        <div className="scroll">
          <table className="table">
            <thead><tr><th>SKU</th><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Sold</th><th></th></tr></thead>
            <tbody>
              {stock.map((p) => <StockRow key={p.product_id} p={p} onSave={saveStock} />)}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'central' && (
        <div>
          <p className="muted">
            Sends the store totals to the central log that the super admin reads.
          </p>
          <button className="primary" onClick={sync}>Sync to central</button>
          {lastSync && (
            <div className="card">
              <strong>Last sync sent</strong>
              <p>
                {lastSync.orders} orders · {lastSync.products} products · revenue {peso(lastSync.revenue)} ·{' '}
                {lastSync.low_or_out_of_stock} low or out of stock
              </p>
            </div>
          )}
          <h3>Sync history</h3>
          {syncs.length === 0 && <p className="muted">No syncs yet.</p>}
          {syncs.map((s) => (
            <div key={s.sync_id} className="card row">
              <span>{dateText(s.synced_at)}</span>
              <span>{s.records_synced} records · {s.status}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function StockRow({ p, onSave }) {
  const inv = one(p.inventory)
  const [qty, setQty] = useState(inv ? inv.qty_in_stock : 0)
  const [price, setPrice] = useState(p.price)
  if (!inv) return null
  const changed = Number(qty) !== inv.qty_in_stock || Number(price) !== Number(p.price)
  return (
    <tr>
      <td>{p.sku}</td>
      <td>{p.name}</td>
      <td>{p.category?.name}</td>
      <td><input className="qty wide" type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} /></td>
      <td>
        <input className="qty" type="number" min="0" value={qty} onChange={(e) => setQty(e.target.value)} />{' '}
        <StockBadge inv={inv} />
      </td>
      <td>{inv.total_sold}</td>
      <td><button className="small" disabled={!changed} onClick={() => onSave(p, Number(qty), Number(price))}>Save</button></td>
    </tr>
  )
}
