export function getProductImages(product) {
  const images = Array.isArray(product?.image_urls)
    ? product.image_urls.filter(Boolean)
    : []
  if (images.length) return images.slice(0, 4)
  return product?.image_url ? [product.image_url] : []
}
