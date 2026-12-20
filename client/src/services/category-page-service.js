import { API_URL, requestApi } from './http-client.js';
import { mapStorefrontProduct } from './storefront-service.js';
import { buildPriceBounds } from '../utils/category-facets.js';

export const categoryImageUrl = path => path?.startsWith('/uploads/') ? `${API_URL}${path}` : path;

// A dedicated category API owns the category scope and returns metadata with the filtered listing.
export async function loadCategoryProductListing(slug, filters = {}) {
  const allowed = ['keyword', 'brand_id', 'min_price', 'max_price', 'warranty_months', 'sort', 'page', 'page_size', 'room_profile_id'];
  const query = new URLSearchParams(Object.entries(filters).filter(([key, value]) => allowed.includes(key) && value !== '' && value != null));
  const data = await requestApi(`/api/catalog/categories/${encodeURIComponent(slug)}?${query}`);
  const brands = data.facets.brands.map(brand => ({ ...brand, id: String(brand.id) })).sort((a, b) => a.name.localeCompare(b.name, "vi"));
  return {
    products: data.items.map(mapStorefrontProduct),
    categories: [data.category],
    brands,
    pagination: data.pagination,
    categoryPage: { ...data.category, hero: { ...data.category.hero, url: categoryImageUrl(data.category.hero.url) } },
    categoryFacets: {
      brands: brands.length >= 2 ? brands : [],
      warranties: data.facets.warranties.length >= 2 ? data.facets.warranties : [],
      priceBounds: Number(data.facets.min_price) < Number(data.facets.max_price) ? buildPriceBounds([Number(data.facets.min_price), Number(data.facets.max_price)]) : null,
    },
  };
}

export const getCategoryPresentation = id => requestApi(`/api/admin/categories/${encodeURIComponent(id)}/presentation`);
export const saveCategoryPresentation = (id, values) => requestApi(`/api/admin/categories/${encodeURIComponent(id)}/presentation`, { method: 'PATCH', body: values });
