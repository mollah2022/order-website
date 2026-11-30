import { getProductImages } from '../utils/productImages'

import { getProductCategory } from '../utils/productCategory'

const money = (value) => `৳${Number(value).toLocaleString('en-US')}`

export default function ProductCard({ product, quantity, onOpen, onChange }) {
  const images = getProductImages(product)
  return (
    <article className="market-card">
      <button
        type="button"
        className="market-card-open"
        onClick={() => onOpen(product)}
        aria-label={`View ${product.name} details`}
      >
        <span className="market-image">
          {images[0] ? (
            <img src={images[0]} alt={product.name} loading="lazy" />
          ) : (
            <span className="market-no-image">{product.name.charAt(0)}</span>
          )}
          <span className="market-image-hint">View details</span>
        </span>
        <span className="market-card-info">
          <span className="market-category">{getProductCategory(product)}</span>
          <span className="market-name">{product.name}</span>
          <span className="market-rating" aria-label="New product">★ <span>New</span></span>
          <span className="market-price">{money(product.price)}</span>
          <span className="market-stock">Available to order</span>
        </span>
      </button>
      {quantity > 0 ? (
        <div className="stepper market-stepper" aria-label={`Quantity ${quantity}`}>
          <button type="button" aria-label={`Remove one ${product.name}`} onClick={() => onChange(product.id, -1)}>−</button>
          <span>{quantity}</span>
          <button type="button" aria-label={`Add one ${product.name}`} onClick={() => onChange(product.id, 1)}>+</button>
        </div>
      ) : (
        <button type="button" className="market-add" onClick={() => onChange(product.id, 1)}>
          Add to cart
        </button>
      )}
    </article>
  )
}
