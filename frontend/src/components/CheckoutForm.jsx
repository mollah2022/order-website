import { getProductImages } from '../utils/productImages'

const money = (value) => `৳${Number(value).toLocaleString('en-US')}`

export default function CheckoutForm({
  form,
  setField,
  deliveryAreas,
  areasLoading,
  selected,
  qty,
  onChange,
  itemCount,
  subtotal,
  delivery,
  total,
  error,
  availabilityError,
  loading,
  onSubmit,
  onBack,
}) {
  return (
    <div className="checkout-page">
      <button type="button" className="checkout-back" onClick={onBack}>← Continue shopping</button>
      <div className="checkout-page-heading">
        <span className="section-eyebrow">ALMOST THERE</span>
        <h1>Checkout</h1>
        <p>Review your cart and add delivery details to place your order.</p>
      </div>
      <form id="checkout" onSubmit={onSubmit} className="checkout">
      <section className="checkout-fields">
        <div className="checkout-heading">
          <span className="checkout-step">01</span>
          <div>
            <h2>Delivery information</h2>
            <p>Where should we deliver your order?</p>
          </div>
        </div>
        <label htmlFor="customer-name">Full name *</label>
        <input
          id="customer-name"
          required
          placeholder="Enter your full name"
          value={form.customer_name}
          onChange={setField('customer_name')}
        />
        <label htmlFor="customer-phone">Phone number *</label>
        <input
          id="customer-phone"
          required
          type="tel"
          placeholder="01XXXXXXXXX"
          pattern="01[3-9][0-9]{8}"
          title="Enter a valid 11-digit Bangladeshi mobile number"
          value={form.phone}
          onChange={setField('phone')}
        />
        <label htmlFor="delivery-area">Delivery area *</label>
        {availabilityError && <p className="error" role="alert">{availabilityError}</p>}
        <select
          id="delivery-area"
          required
          value={form.area}
          onChange={setField('area')}
          disabled={areasLoading || deliveryAreas.length === 0}
        >
          {areasLoading && <option value="">Loading areas...</option>}
          {!areasLoading && deliveryAreas.length === 0 && <option value="">No delivery areas available</option>}
          {deliveryAreas.map((area) => (
            <option key={area.id} value={area.id}>{area.name} ({money(area.fee)})</option>
          ))}
        </select>
        <label htmlFor="delivery-address">Full address *</label>
        <textarea
          id="delivery-address"
          required
          rows="3"
          placeholder="House, road, area, district"
          value={form.address}
          onChange={setField('address')}
        />
        <label htmlFor="order-note">Note <span>(optional)</span></label>
        <textarea
          id="order-note"
          rows="2"
          placeholder="Any special instruction?"
          value={form.note}
          onChange={setField('note')}
        />
      </section>

      <section className="checkout-summary">
        <div className="checkout-heading">
          <span className="checkout-step">02</span>
          <div>
            <h2>Your order</h2>
            <p>{itemCount} item{itemCount === 1 ? '' : 's'} in your cart</p>
          </div>
        </div>
        {selected.length === 0 ? (
          <p className="empty-cart">Your cart is empty. Choose a product to get started.</p>
        ) : (
          <div className="checkout-items">
            {selected.map((product) => (
              <div className="checkout-item" key={product.id}>
                <div className="checkout-item-image">
                  {getProductImages(product)[0]
                    ? <img src={getProductImages(product)[0]} alt="" />
                    : <span>{product.name.charAt(0)}</span>}
                </div>
                <div className="checkout-item-info">
                  <b>{product.name}</b>
                  <span>{qty[product.id]} pcs × {money(product.price)} each</span>
                </div>
                <strong className="checkout-item-total">
                  {money(product.price * qty[product.id])}
                </strong>
                <div className="stepper checkout-stepper">
                  <button type="button" aria-label={`Remove one ${product.name}`} onClick={() => onChange(product.id, -1)}>−</button>
                  <span>{qty[product.id]}</span>
                  <button type="button" aria-label={`Add one ${product.name}`} onClick={() => onChange(product.id, 1)}>+</button>
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="checkout-totals">
          <div className="row"><span>Subtotal</span><span>{money(subtotal)}</span></div>
          <div className="row"><span>Delivery fee</span><span>{money(delivery)}</span></div>
          <div className="row total"><span>Total</span><span>{money(total)}</span></div>
        </div>
        <div className="cod">💵 Cash on delivery</div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn checkout-submit" disabled={loading || selected.length === 0}>
          {loading ? 'PLACING ORDER...' : 'PLACE ORDER'}
        </button>
        <p className="checkout-secure">🔒 Your information is only used to deliver your order.</p>
      </section>
      </form>
    </div>
  )
}
