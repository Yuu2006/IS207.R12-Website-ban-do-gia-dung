import { useParams } from 'react-router-dom';
import ProductListPage from './ProductListPage.jsx';

// Reuse the listing UI; key resets page/filter state when navigating between category routes.
export default function CategoryPage() {
  const { categorySlug } = useParams();
  return <ProductListPage key={categorySlug} categorySlug={categorySlug} />;
}
