import { useCallback, useEffect, useMemo, useState } from 'react'
import useTheme from './useTheme'
import { apiUrl } from './api'
import { DEFAULT_CATEGORIES } from './data/categories'
import CategoryNav from './components/CategoryNav'
import CheckoutForm from './components/CheckoutForm'
import ProductCard from './components/ProductCard'
import ProductDetails from './components/ProductDetails'
import StoreHeader from './components/StoreHeader'
import { getProductCategory } from './utils/productCategory'

const money = (value) => `৳${Number(value).toLocaleString('en-US')}`
const NON_ELECTRONICS_CATEGORIES = new Set([
  'Mobile Accessories',
  'Fashion',
  'Beauty & Health',
  'Mother & Baby',
  'Sports & Outdoors',
  'Groceries',
  'Other',
])

export default function App() {
  const { isDark, toggleTheme } = useTheme()
  const [products, setProducts] = useState([])
  const [deliveryAreas, setDeliveryAreas] = useState([])
  const [productsLoading, setProductsLoading] = useState(true)
  const [areasLoading, setAreasLoading] = useState(true)
  const [qty, setQty] = useState({})
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All products')
  const [view, setView] = useState('shop')
  const [activeProduct, setActiveProduct] = useState(null)
  const [form, setForm] = useState({
    customer_name: '',
    phone: '',
    address: '',
    area: '',
    note: '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [done, setDone] = useState(null)

  useEffect(() => {
    fetch(apiUrl('/api/products'))
      .then((response) => {
        if (!response.ok) throw new Error('Could not load products.')
        return response.json()
      })
      .then(setProducts)
      .catch((requestError) => setLoadError(requestError.message))
      .finally(() => setProductsLoading(false))

    fetch(apiUrl('/api/delivery-areas'))
      .then((response) => {
        if (!response.ok) throw new Error('Could not load delivery areas.')
        return response.json()
      })
      .then((areas) => {
        setDeliveryAreas(areas)
        setForm((current) => ({
          ...current,
          area: areas.some((area) => String(area.id) === current.area)
            ? current.area
            : String(areas[0]?.id || ''),
        }))
      })
      .catch((requestError) => setLoadError(requestError.message))
      .finally(() => setAreasLoading(false))
  }, [])

  const change = (id, delta) => {
    setQty((current) => ({
      ...current,
      [id]: Math.min(100, Math.max(0, (current[id] || 0) + delta)),
    }))
  }

  const selected = products.filter((product) => (qty[product.id] || 0) > 0)
  const itemCount = selected.reduce((sum, product) => sum + qty[product.id], 0)
  const subtotal = selected.reduce((sum, product) => sum + product.price * qty[product.id], 0)
  const selectedArea = deliveryAreas.find((area) => String(area.id) === form.area)
  const delivery = selected.length ? Number(selectedArea?.fee || 0) : 0
  const total = subtotal + delivery

  const categories = useMemo(() => {
    const assigned = products
      .map((product) => product.category?.trim())
      .filter(Boolean)
    const custom = [...new Set(assigned)]
      .filter((name) =>
        !DEFAULT_CATEGORIES.includes(name) &&
        !NON_ELECTRONICS_CATEGORIES.has(name)
      )
      .sort((left, right) => left.localeCompare(right))
    return ['All products', ...DEFAULT_CATEGORIES, ...custom]
  }, [products])

  const visible = products.filter((product) => {
    const matchesSearch = product.name.toLowerCase().includes(search.trim().toLowerCase())
    const matchesCategory =
      category === 'All products' || getProductCategory(product) === category
    return matchesSearch && matchesCategory
  })

  const setField = (field) => (event) =>
    setForm((current) => ({ ...current, [field]: event.target.value }))

  const goCheckout = () => {
    setActiveProduct(null)
    setView('checkout')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const closeProduct = useCallback(() => setActiveProduct(null), [])

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (!selected.length) {
      setError('Please add at least one product to your cart.')
      return
    }

    setLoading(true)
    try {
      const response = await fetch(apiUrl('/api/orders'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          items: selected.map((product) => ({
            product_id: product.id,
            quantity: qty[product.id],
          })),
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        throw new Error(
          typeof data.detail === 'string'
            ? data.detail
            : 'Please check your information (phone number must be 11 digits).'
        )
      }
      setDone(data)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="storefront">
      <StoreHeader
        search={search}
        itemCount={itemCount}
        onSearch={(event) => setSearch(event.target.value)}
        onCart={() => setView((current) => current === 'checkout' ? 'shop' : 'checkout')}
        view={view}
        isDark={isDark}
        onToggleTheme={toggleTheme}
      />

      <main>
        {done ? (
          <section className="order-success">
            <div className="success-icon" aria-hidden="true">✓</div>
            <span className="success-eyebrow">ORDER CONFIRMED</span>
            <h1>Thank you for shopping with us!</h1>
            <p>Your order has been received. Our team will call you to confirm delivery.</p>
            <div className="success-order-number">Order #{done.order_id}</div>
            <div className="success-total">Cash on delivery · {money(done.total)}</div>
            <button type="button" className="market-add success-continue" onClick={() => window.location.reload()}>
              Continue shopping
            </button>
          </section>
        ) : (
          view === 'checkout' ? (
            <div className="market-main">
              <CheckoutForm
                form={form}
                setField={setField}
                deliveryAreas={deliveryAreas}
                areasLoading={areasLoading}
                selected={selected}
                qty={qty}
                onChange={change}
                itemCount={itemCount}
                subtotal={subtotal}
                delivery={delivery}
                total={total}
                error={error}
                availabilityError={loadError}
                loading={loading}
                onSubmit={submit}
                onBack={() => setView('shop')}
              />
            </div>
          ) : (
          <>
            <section className="market-hero">
              <div className="market-hero-copy">
                <span className="hero-kicker"><span aria-hidden="true">✦</span> FROM OUR GRAM TO YOUR HOME</span>
                <h1>ঘরের বাজার<br /><em>এখন হাতের মুঠোয়</em></h1>
                <p>টিভি, ফ্রিজ, মোবাইল—ঘরের পছন্দের ইলেকট্রনিক্স কিনুন সহজে, নিজের Gramer Bazar থেকে।</p>
                <button type="button" className="hero-cta" onClick={() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })}>
                  বাজার ঘুরে দেখুন <span aria-hidden="true">→</span>
                </button>
                <div className="hero-promises">
                  <span><b aria-hidden="true">✓</b> ক্যাশ অন ডেলিভারি</span>
                  <span><b aria-hidden="true">✓</b> নির্ভরযোগ্য পণ্য</span>
                </div>
              </div>
              <div className="market-hero-art" aria-hidden="true">
                <span className="hero-float-card hero-float-tv"><span>📺</span><b>টিভি</b></span>
                <span className="hero-float-card hero-float-fridge"><span>🧊</span><b>ফ্রিজ</b></span>
                <span className="hero-float-card hero-float-mobile"><span>📱</span><b>মোবাইল</b></span>
                <svg className="village-scene" viewBox="0 0 390 270" role="presentation">
                  <circle cx="291" cy="59" r="31" fill="#F6C95F" />
                  <path d="M5 163c51-44 97-47 145-18 50-42 102-49 160-6 28-19 53-18 80-3v91H5v-64Z" fill="#9BCB79" />
                  <path d="M5 184c58-33 113-20 162 9 60-36 119-35 223 5v38H5v-52Z" fill="#5FA66A" />
                  <path d="M3 221c67-18 117-8 168 19 70-35 125-38 221-7v30H3v-42Z" fill="#E5BE78" />
                  <path d="M0 247c64-13 111-8 157 12 50-16 108-17 233-4v15H0v-23Z" fill="#70A95D" />
                  <path d="M179 246c22-21 25-41 5-64-15-17-12-34 7-49" fill="none" stroke="#F8E7B5" strokeWidth="13" strokeLinecap="round" />
                  <path d="M61 155V96l47-38 51 38v60H61Z" fill="#F5E8C9" stroke="#9D633A" strokeWidth="3" />
                  <path d="m51 100 57-48 61 48-10 8-51-39-48 39-9-8Z" fill="#B94E36" />
                  <path d="M99 155v-37c0-10 17-10 17 0v37" fill="#8C573A" />
                  <rect x="69" y="106" width="23" height="19" rx="2" fill="#99C9C0" stroke="#fff4dd" strokeWidth="3" />
                  <rect x="126" y="106" width="22" height="19" rx="2" fill="#99C9C0" stroke="#fff4dd" strokeWidth="3" />
                  <path d="M75 143h21" stroke="#D7A94F" strokeWidth="4" strokeLinecap="round" />
                  <path d="M47 164h133" stroke="#8A5B38" strokeWidth="6" strokeLinecap="round" />
                  <path d="M54 164v15m121-15v15" stroke="#8A5B38" strokeWidth="5" />
                  <path d="M57 93c-4-29 12-45 32-42 12-24 47-20 53 5 18-3 29 12 26 31-31-10-73-9-111 6Z" fill="#538B49" />
                  <path d="M51 88c-9-14-4-29 8-34 0-19 21-27 34-17 11-11 30-7 35 6 18-3 31 12 27 28-33-4-68 3-104 17Z" fill="#72A957" />
                  <rect x="240" y="135" width="101" height="73" rx="5" fill="#FFF1D0" stroke="#9D633A" strokeWidth="3" />
                  <path d="m231 140 59-42 61 42H231Z" fill="#D95C3F" />
                  <path d="M249 139h81" stroke="#F4C86A" strokeWidth="8" />
                  <rect x="256" y="151" width="69" height="22" rx="4" fill="#1C7C4D" />
                  <text x="290.5" y="166" fill="#fff" fontFamily="Arial,sans-serif" fontSize="10" fontWeight="700" textAnchor="middle">GRAMER BAZAR</text>
                  <path d="M266 182h48v26h-48z" fill="#B66A3D" />
                  <path d="M274 188h31m-31 7h31m-31 7h31" stroke="#F4D398" strokeWidth="3" />
                  <path d="M220 207c-8-28-2-45 14-58m-20 28c-12-16-11-28-2-36m8 16c3-17 12-26 24-28" fill="none" stroke="#397C49" strokeWidth="7" strokeLinecap="round" />
                  <circle cx="214" cy="139" r="16" fill="#70A957" />
                  <circle cx="238" cy="143" r="18" fill="#5E9B50" />
                  <circle cx="218" cy="160" r="16" fill="#7DB35D" />
                  <path d="M354 203c-3-18 3-30 17-36m-15 17c-10-10-9-20-2-27m0 12c8-12 16-14 25-11" fill="none" stroke="#397C49" strokeWidth="5" strokeLinecap="round" />
                  <circle cx="352" cy="154" r="12" fill="#76AD55" />
                  <circle cx="371" cy="160" r="13" fill="#5D984B" />
                </svg>
              </div>
            </section>

            <div className="market-main">
              <section id="catalog" className="catalog-section">
                <div className="catalog-heading">
                  <div>
                    <span className="section-eyebrow">FIND YOUR FAVOURITES</span>
                    <h2>Shop by category</h2>
                  </div>
                  <span className="catalog-count">{products.length} products</span>
                </div>
                <CategoryNav categories={categories} selected={category} onSelect={setCategory} />

                <div className="products-heading">
                  <h2>{category === 'All products' ? 'Picked for you' : category}</h2>
                  <span>{visible.length} items</span>
                </div>
                {productsLoading ? (
                  <p className="catalog-message">Loading products...</p>
                ) : visible.length ? (
                  <div className="market-grid">
                    {visible.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        quantity={qty[product.id] || 0}
                        onOpen={setActiveProduct}
                        onChange={change}
                      />
                    ))}
                  </div>
                ) : (
                  <div className={loadError ? 'catalog-empty catalog-error' : 'catalog-empty'}>
                    <span aria-hidden="true">⌕</span>
                    <p>
                      {loadError
                        ? loadError
                        : products.length
                        ? category !== 'All products'
                          ? `No products in ${category} yet.`
                          : 'No products match your search.'
                        : 'Products will appear here soon.'}
                    </p>
                  </div>
                )}
              </section>

            </div>
          </>
          )
        )}
      </main>

      <footer className="store-footer">
        <a className="footer-brand" href="/" aria-label="Gramer Bazar home">
          <img src="/wordmark.svg" alt="Gramer Bazar" />
        </a>
        <span>Good things for every day.</span>
        <div className="footer-credit">
          <a href="https://github.com/mollah2022" target="_blank" rel="noreferrer">
            © 2026 Sajib Ahmed <span aria-hidden="true">↗</span>
          </a>
        </div>
      </footer>

      <ProductDetails
        product={activeProduct}
        quantity={activeProduct ? qty[activeProduct.id] || 0 : 0}
        onClose={closeProduct}
        onChange={change}
        onCheckout={goCheckout}
      />

      {itemCount > 0 && !done && view === 'shop' && (
        <div className="mobile-bar">
          <div><small>{itemCount} items</small><b>{money(total)}</b></div>
          <button type="button" onClick={goCheckout}>View cart</button>
        </div>
      )}
    </div>
  )
}
