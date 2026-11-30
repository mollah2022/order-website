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
  return (
    <nav className="category-nav" aria-label="Product categories">
      <div className="category-nav-inner">
        {categories.map((category) => (
          <button
            key={category}
            type="button"
            className={selected === category ? 'category-chip selected' : 'category-chip'}
            aria-pressed={selected === category}
            onClick={() => onSelect(category)}
          >
            <span aria-hidden="true">{category === 'All products' ? '✦' : CATEGORY_ICONS[category] || '•'}</span>
            {category}
          </button>
        ))}
      </div>
    </nav>
  )
}
