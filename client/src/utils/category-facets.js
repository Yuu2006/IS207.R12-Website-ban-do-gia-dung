// Bộ lọc riêng của từng loại sản phẩm, dựng từ chính các sản phẩm của loại đó:
// hãng có bán, các mức bảo hành có thật và khoảng giá thật của loại.
// Giá thấp nhất/cao nhất của loại và bước kéo thanh trượt (làm tròn ra bước để hai đầu thanh chứa đủ sản phẩm).
export function buildPriceBounds(prices) {
  const valid = prices.filter((price) => price > 0);
  if (valid.length < 2) return null;
  const top = Math.max(...valid);
  const step = top >= 2e7 ? 1e6 : top >= 5e6 ? 5e5 : top >= 1e6 ? 1e5 : top >= 3e5 ? 2e4 : 1e4;
  const min = Math.floor(Math.min(...valid) / step) * step;
  const max = Math.ceil(top / step) * step;
  return max > min ? { min, max, step } : null;
}

// products: hàng của API /api/products (brand_id, brand_name, warranty_months, min_price).
export function buildCategoryFacets(products) {
  const brands = new Map();
  products.forEach((product) => {
    const entry = brands.get(product.brand_id) ?? { id: String(product.brand_id), name: product.brand_name, count: 0 };
    entry.count += 1;
    brands.set(product.brand_id, entry);
  });
  const warranties = [...new Set(products.map((product) => Number(product.warranty_months)).filter((months) => months > 0))].sort((a, b) => a - b);
  return {
    brands: brands.size >= 2 ? [...brands.values()].sort((a, b) => a.name.localeCompare(b.name, "vi")) : [],
    warranties: warranties.length >= 2 ? warranties : [],
    priceBounds: buildPriceBounds(products.map((product) => Number(product.min_price))),
  };
}
