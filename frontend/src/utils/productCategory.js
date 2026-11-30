export function getProductCategory(product) {
  const category = product?.category?.trim()
  const deprecatedCategories = new Set([
    'Other',
    'Mobile Accessories',
    'Fashion',
    'Beauty & Health',
    'Mother & Baby',
    'Sports & Outdoors',
    'Groceries',
  ])
  return category && !deprecatedCategories.has(category) ? category : 'Electronics'
}
