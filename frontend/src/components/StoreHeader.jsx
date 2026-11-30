import ThemeToggle from './ThemeToggle'

export default function StoreHeader({
  search,
  itemCount,
  onSearch,
  onCart,
  view,
  isDark,
  onToggleTheme,
}) {
  return (
    <header className="store-header">
      <div className="store-header-main">
        <a className="store-logo" href="/" aria-label="Gramer Bazar home">
          <img className="store-logo-mark" src="/wordmark.svg" alt="Gramer Bazar" />
        </a>
        <label className="store-search">
          <span className="sr-only">Search products</span>
          <input
            type="search"
            placeholder="Search products, brands and more"
            value={search}
            onChange={onSearch}
          />
          <span aria-hidden="true">⌕</span>
        </label>
        <div className="store-actions">
          <ThemeToggle isDark={isDark} onToggle={onToggleTheme} />
          <button type="button" className="header-cart" onClick={onCart} aria-label={view === 'checkout' ? 'Continue shopping' : `Cart, ${itemCount} items`}>
            <span aria-hidden="true">{view === 'checkout' ? '←' : '🛒'}</span>
            <span className="header-cart-label">{view === 'checkout' ? 'Shop' : 'Cart'}</span>
            <span className="badge">{itemCount}</span>
          </button>
        </div>
      </div>
      <div className="store-benefits">
        <span>🚚 Reliable delivery</span>
        <span>💵 Cash on delivery</span>
        <span>🛍️ Shop local</span>
      </div>
    </header>
  )
}
