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
  const [productLoadError, setProductLoadError] = useState('')
  const [areasLoading, setAreasLoading] = useState(true)
  const [qty, setQty] = useState({})
  const [search, setSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('')
  const [searchDescription, setSearchDescription] = useState(true)
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [sortOrder, setSortOrder] = useState('featured')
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
      .then((items) => {
        setProducts(items)
        setProductLoadError('')
      })
      .catch((requestError) => {
        setProductLoadError(requestError.message)
        setLoadError(requestError.message)
      })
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
    const available = new Set(products.map(getProductCategory))
    const standard = DEFAULT_CATEGORIES.filter((name) => available.has(name))
    const custom = [...available]
      .filter((name) =>
        !DEFAULT_CATEGORIES.includes(name) &&
        !NON_ELECTRONICS_CATEGORIES.has(name)
      )
      .sort((left, right) => left.localeCompare(right))
    return [...standard, ...custom]
  }, [products])

  const visible = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    const minimum = minPrice === '' ? null : Number(minPrice)
    const maximum = maxPrice === '' ? null : Number(maxPrice)
    const filtered = products.filter((product) => {
      const name = product.name.toLocaleLowerCase()
      const description = (product.description || '').toLocaleLowerCase()
      const matchesSearch = !query || name.includes(query) ||
        (searchDescription && description.includes(query))
      const matchesCategory = !selectedCategory ||
        selectedCategory === getProductCategory(product)
      const price = Number(product.price)
      const matchesPrice = (minimum === null || price >= minimum) &&
        (maximum === null || price <= maximum)
      return matchesSearch && matchesCategory && matchesPrice
    })

    return filtered.sort((left, right) => {
      if (sortOrder === 'price-asc') return Number(left.price) - Number(right.price)
      if (sortOrder === 'price-desc') return Number(right.price) - Number(left.price)
      if (sortOrder === 'name-asc') return left.name.localeCompare(right.name)
      if (sortOrder === 'newest') {
        return new Date(right.created_at || 0).getTime() - new Date(left.created_at || 0).getTime()
      }
      return Number(left.id) - Number(right.id)
    })
  }, [products, search, searchDescription, selectedCategory, minPrice, maxPrice, sortOrder])

  const categoryHeading = selectedCategory || 'All products'

  const clearFilters = () => {
    setSearch('')
    setSelectedCategory('')
    setSearchDescription(true)
    setMinPrice('')
    setMaxPrice('')
    setSortOrder('featured')
  }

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
                <span className="hero-kicker"><span aria-hidden="true">✦</span> GRAMER BAZAR · আপনার বিশ্বস্ত অনলাইন বাজার</span>
                <h1>পছন্দের পণ্য,<br /><em>সহজ কেনাকাটা।</em></h1>
                <p>ঘরের প্রয়োজনীয় ইলেকট্রনিক্স বেছে নিন নিশ্চিন্তে। অর্ডার করুন সহজে, পেমেন্ট দিন পণ্য হাতে পেয়ে।</p>
                <button type="button" className="hero-cta" onClick={() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })}>
                  পণ্য দেখুন <span aria-hidden="true">→</span>
                </button>
                <div className="hero-promises">
                  <span><b aria-hidden="true">✓</b> ক্যাশ অন ডেলিভারি</span>
                  <span><b aria-hidden="true">✓</b> সারা বাংলাদেশে ডেলিভারি</span>
                </div>
              </div>
              <div className="market-hero-art" aria-label="Featured products">
                <div className="hero-art-orbit hero-art-orbit-one" />
                <div className="hero-art-orbit hero-art-orbit-two" />
                {products.filter((product) => product.image_url).slice(0, 3).map((product, index) => (
                  <button
                    className={`hero-product hero-product-${index + 1}`}
                    type="button"
                    key={product.id}
                    onClick={() => setActiveProduct(product)}
                    aria-label={`View ${product.name}`}
                  >
                    <span className="hero-product-image">
                      <img src={product.image_url} alt="" />
                    </span>
                    <span className="hero-product-info">
                      <small>{getProductCategory(product)}</small>
                      <b>{product.name}</b>
                    </span>
                  </button>
                ))}
                <div className="hero-art-badge">
                  <span aria-hidden="true">✓</span>
                  <span><b>সহজ ও নিরাপদ</b><small>ক্যাশ অন ডেলিভারি</small></span>
                </div>
              </div>
            </section>

            <div className="market-main">
              <section id="catalog" className="catalog-section">
                <div className="catalog-heading">
                  <div>
                    <span className="section-eyebrow">FIND YOUR FAVOURITES</span>
                    <h2>Shop by category</h2>
                  </div>
                  <span className="catalog-count">{visible.length} of {products.length} products</span>
                </div>
                <CategoryNav
                  categories={categories}
                  selected={selectedCategory}
                  onSelect={setSelectedCategory}
                />

                <section className="catalog-filters" aria-label="Product filters">
                  <div className="price-range">
                    <div className="price-range-heading">
                      <span className="filter-label">Price range</span>
                      <small>Set your budget</small>
                    </div>
                    <div className="price-range-fields">
                      <label className="price-input">
                        <span>Min</span>
                        <span className="price-currency" aria-hidden="true">৳</span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          placeholder="0"
                          value={minPrice}
                          onChange={(event) => setMinPrice(event.target.value)}
                          aria-label="Minimum price"
                        />
                      </label>
                      <span className="range-separator" aria-hidden="true">to</span>
                      <label className="price-input">
                        <span>Max</span>
                        <span className="price-currency" aria-hidden="true">৳</span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          placeholder="Any"
                          value={maxPrice}
                          onChange={(event) => setMaxPrice(event.target.value)}
                          aria-label="Maximum price"
                        />
                      </label>
                    </div>
                    {minPrice !== '' && maxPrice !== '' && Number(minPrice) > Number(maxPrice) && (
                      <span className="filter-error" role="alert">Minimum must be less than maximum.</span>
                    )}
                  </div>

                  <div className="description-filter">
                    <span className="filter-label">Search options</span>
                    <label className="description-search">
                      <input
                        type="checkbox"
                        checked={searchDescription}
                        onChange={(event) => setSearchDescription(event.target.checked)}
                      />
                      Search in descriptions
                    </label>
                  </div>

                  <label className="sort-filter">
                    <span>Sort by</span>
                    <select value={sortOrder} onChange={(event) => setSortOrder(event.target.value)}>
                      <option value="featured">Featured</option>
                      <option value="price-asc">Price: Low to High</option>
                      <option value="price-desc">Price: High to Low</option>
                      <option value="name-asc">Name: A to Z</option>
                      <option value="newest">Newest</option>
                    </select>
                  </label>

                  <button
                    type="button"
                    className="clear-filters"
                    onClick={clearFilters}
                    disabled={!search && !selectedCategory && minPrice === '' && maxPrice === '' && sortOrder === 'featured' && searchDescription}
                  >
                    Reset filters
                  </button>
                </section>

                <div className="products-heading">
                  <h2>{categoryHeading === 'All products' ? 'Picked for you' : categoryHeading}</h2>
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
                      {productLoadError
                        ? `${productLoadError} Please refresh the page or try again later.`
                        : products.length
                        ? 'No products match these filters.'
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
