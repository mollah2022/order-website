import { useEffect, useState } from 'react'
import { getProductImages } from '../utils/productImages'
import { getProductCategory } from '../utils/productCategory'

const money = (value) => `৳${Number(value).toLocaleString('en-US')}`

export default function ProductDetails({ product, quantity, onClose, onChange, onCheckout }) {
  const [activeImage, setActiveImage] = useState(0)
  useEffect(() => {
    if (!product) return undefined

    const closeOnEscape = (event) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', closeOnEscape)
    document.body.classList.add('dialog-open')
    return () => {
      document.removeEventListener('keydown', closeOnEscape)
      document.body.classList.remove('dialog-open')
    }
  }, [product, onClose])

  useEffect(() => {
    setActiveImage(0)
  }, [product?.id])

  if (!product) return null
  const images = getProductImages(product)
  const selectedImage = images[Math.min(activeImage, images.length - 1)]

  return (
    <div className="details-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section
        className="details-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-dialog-title"
      >
        <button type="button" className="details-close" onClick={onClose} aria-label="Close product details">×</button>
        <div className="details-gallery">
          <div className="details-image">
            {selectedImage ? (
              <img src={selectedImage} alt={`${product.name}, image ${activeImage + 1}`} />
            ) : (
              <span className="market-no-image">{product.name.charAt(0)}</span>
            )}
          </div>
          <div className="details-thumbnails" aria-label="Product images">
            {Array.from({ length: 4 }, (_, index) => {
              const image = images[index]
              return image ? (
                <button
                  type="button"
                  key={`${image}-${index}`}
                  className={index === activeImage ? 'details-thumbnail active' : 'details-thumbnail'}
                  onClick={() => setActiveImage(index)}
                  aria-label={`Show product image ${index + 1}`}
                  aria-pressed={index === activeImage}
                >
                  <img src={image} alt="" />
                </button>
              ) : (
                <div className="details-thumbnail empty" key={`empty-${index}`} aria-label={`Image ${index + 1} can be added in Admin`}>
                  <span aria-hidden="true">+</span>
                  <small>Add in Admin</small>
                </div>
              )
            })}
          </div>
        </div>
        <div className="details-content">
          <span className="market-category">{getProductCategory(product)}</span>
          <h2 id="product-dialog-title">{product.name}</h2>
          <div className="details-rating">★ <span>New at Gramer Bazar</span></div>
          <p className="details-price">{money(product.price)}</p>
          <p className="details-description">{product.description || 'A quality product selected for your everyday needs.'}</p>
          <p className="details-stock">✓ Available to order</p>
          {quantity > 0 ? (
            <>
              <div className="stepper market-stepper details-stepper">
                <button type="button" aria-label="Remove one" onClick={() => onChange(product.id, -1)}>−</button>
                <span>{quantity} in cart</span>
                <button type="button" aria-label="Add one" onClick={() => onChange(product.id, 1)}>+</button>
              </div>
              <button type="button" className="details-cart-button" onClick={onCheckout}>
                Continue to cart
              </button>
            </>
          ) : (
            <button type="button" className="market-add" onClick={() => onChange(product.id, 1)}>
              Add to cart
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
