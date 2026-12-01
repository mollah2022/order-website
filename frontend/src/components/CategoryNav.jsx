const CATEGORY_ICONS = {
  TV: '📺',
  Fridge: '🧊',
  'Air Conditioner': '❄️',
  Mobile: '📱',
  Smartphone: '📲',
  'Laptop & Computer': '💻',
  'Audio & Speaker': '🔊',
  'Washing Machine': '🧺',
  Fan: '🌀',
  'Home Appliance': '🏠',
  Electronics: '⚡',
}

export default function CategoryNav({ categories, selected, onSelect }) {
  const allSelected = !selected

  return (
    <nav className="category-nav" aria-label="Product categories">
      <div className="category-nav-heading">
        <b>Categories</b>
        <span>Choose one category</span>
      </div>
      <div className="category-nav-inner">
        <button
          type="button"
          className={allSelected ? 'category-chip selected' : 'category-chip'}
          aria-pressed={allSelected}
          onClick={() => onSelect('')}
        >
          <span aria-hidden="true">✦</span>
          All products
        </button>
        {categories.map((category) => (
          <button
            key={category}
            type="button"
            className={selected === category ? 'category-chip selected' : 'category-chip'}
            aria-pressed={selected === category}
            onClick={() => onSelect(category)}
          >
            <span aria-hidden="true">
              {selected === category ? '✓' : CATEGORY_ICONS[category] || '•'}
            </span>
            {category}
          </button>
        ))}
      </div>
    </nav>
  )
}
