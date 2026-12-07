import { requestApi } from './http-client.js';

export { uploadImage } from './http-client.js';

// API quản trị catalog (Lan Chi + bổ sung task 12) và kho; quyền kiểm tra ở PHP.
const collection = name => ({
  list: () => requestApi(`/api/${name}`),
  save: (id, values) => requestApi(`/api/${name}${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: values }),
  remove: id => requestApi(`/api/${name}/${id}`, { method: 'DELETE' }),
});

export const categories = collection('categories');
export const brands = collection('brands');
export const banners = { ...collection('banners'), list: () => requestApi('/api/admin/banners') };
export const products = collection('products');

// Lấy danh sách tồn kho, hỗ trợ tìm kiếm và phân trang.
// Tương thích cả cách gọi cũ listInventory(true/false).
export const listInventory = async (filters = false) => {
  const legacy = typeof filters === 'boolean';

  const params = legacy
    ? {
        low_stock: filters ? 1 : '',
        pageSize: 100
      }
    : {
        pageSize: 20,
        ...filters
      };

  const cleanParams = Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) =>
        value !== '' &&
        value !== null &&
        value !== undefined
    )
  );

  const fetchPage = page => {
    const query = new URLSearchParams({
      ...cleanParams,
      page: String(page)
    });

    return requestApi(`/api/inventory?${query.toString()}`);
  };

  const first = await fetchPage(1);

  // Giữ tương thích với các component cũ đang nhận mảng SKU.
  if (legacy) {
    const allItems = [...(first.items || [])];
    const totalPages = first.pagination?.totalPages || 1;

    for (let page = 2; page <= totalPages; page++) {
      const result = await fetchPage(page);
      allItems.push(...(result.items || []));
    }

    return allItems;
  }

  // Component mới nhận danh sách và thông tin phân trang.
  return first;
};
// Lấy danh sách sản phẩm.
export const listProducts = (filters = {}) =>
  requestApi(
    `/api/products?${new URLSearchParams(
      Object.entries(filters).filter(
        ([, value]) => value !== '' && value !== null && value !== undefined
      )
    )}`
  );

// Tìm kiếm, lọc, sắp xếp và phân trang sản phẩm.
export const searchProducts = (filters = {}) =>
  requestApi(
    `/api/products/search?${new URLSearchParams(
      Object.entries(filters).filter(([, value]) =>
        value !== "" && value !== null && value !== undefined))}`
  );
export const getProduct = productId => requestApi(`/api/products/${encodeURIComponent(productId)}`);
export const listVariants = productId => requestApi(`/api/products/${productId}/variants`);
export const saveVariant = (productId, id, values) => requestApi(id ? `/api/variants/${id}` : `/api/products/${productId}/variants`, { method: id ? 'PUT' : 'POST', body: values });
export const deleteVariant = id => requestApi(`/api/variants/${id}`, { method: 'DELETE' });
export const listCategoryAttributes = categoryId => requestApi(`/api/categories/${categoryId}/attributes`);
export const createCategoryAttribute = (categoryId, values) => requestApi(`/api/categories/${categoryId}/attributes`, { method: 'POST', body: values });
export const getProductAttributes = productId => requestApi(`/api/products/${productId}/attributes`);
export const saveProductAttributes = (productId, attributes) => requestApi(`/api/products/${productId}/attributes`, { method: 'PUT', body: { attributes } });
export const listProductImages = productId => requestApi(`/api/products/${productId}/images`);
export const addProductImage = (productId, values) => requestApi(`/api/products/${productId}/images`, { method: 'POST', body: values });
export const updateProductImage = (id, values) => requestApi(`/api/product-images/${id}`, { method: 'PUT', body: values });
export const deleteProductImage = id => requestApi(`/api/product-images/${id}`, { method: 'DELETE' });
// Trả { items, pagination } (page, pageSize, totalItems, totalPages).
export const listMovements = (filters = {}) => requestApi(`/api/inventory/movements?${new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== ''))}`);
export const adjustStock = values => requestApi('/api/inventory/movements', { method: 'POST', body: values });
