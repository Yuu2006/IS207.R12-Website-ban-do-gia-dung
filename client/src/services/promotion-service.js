import { requestApi } from './http-client.js';

export const getActivePromotion = (slug = '', options = {}) => {
  const query = slug ? `?slug=${encodeURIComponent(slug)}` : '';
  return requestApi(`/api/promotions/active${query}`, options);
};

export const listPromotions = () => requestApi('/api/admin/promotions');
export const getPromotion = id => requestApi(`/api/admin/promotions/${encodeURIComponent(id)}`);
export const listPromotionSkuOptions = (keyword = '') => {
  const query = keyword.trim() ? `?keyword=${encodeURIComponent(keyword.trim())}` : '';
  return requestApi(`/api/admin/promotions/sku-options${query}`);
};
export const createPromotion = body => requestApi('/api/admin/promotions', { method: 'POST', body });
export const updatePromotion = (id, body) => requestApi(`/api/admin/promotions/${encodeURIComponent(id)}`, { method: 'PUT', body });
export const togglePromotion = (id, isActive) => requestApi(`/api/admin/promotions/${encodeURIComponent(id)}/toggle`, { method: 'PATCH', body: { is_active: isActive } });
