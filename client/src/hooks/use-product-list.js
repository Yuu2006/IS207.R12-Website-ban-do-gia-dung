
import { useEffect, useState } from "react";
import { loadProductListing } from "../services/storefront-service.js";
import { loadCategoryProductListing } from "../services/category-page-service.js";

export function useProductList(filters, { enabled = true, categorySlug = "" } = {}) {
  const [data, setData] = useState({
    products: [],
    categories: [],
    brands: [],
    pagination: {
      page: 1,
      page_size: 12,
      total_items: 0,
      total_pages: 0,
    },
  });

  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return undefined;
    }
    let live = true;

    async function load() {
      setLoading(true);
      setError(null);

      try {
        const result = categorySlug ? await loadCategoryProductListing(categorySlug, filters) : await loadProductListing(filters);

        if (live) {
          setData(result);
        }
      } catch (err) {
        if (live) {
          setError(err);
        }
      } finally {
        if (live) {
          setLoading(false);
        }
      }
    }

    load();

    return () => {
      live = false;
    };
  }, [
    enabled,
    categorySlug,
    filters.keyword,
    filters.category_id,
    filters.brand_id,
    filters.min_price,
    filters.max_price,
    filters.warranty_months,
    filters.promotion,
    filters.room_profile_id,
    filters.sort,
    filters.page,
    filters.page_size,
  ]);

  return { ...data, loading, error };
}
