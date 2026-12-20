import { useEffect, useState } from "react";
import { Star, Shield, Truck, Headphones, Award } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { listProducts, getProduct, categories as categoryApi } from "../../services/catalog-service.js";
import { getActivePromotion } from "../../services/promotion-service.js";
import { API_URL } from "../../services/http-client.js";
import { useOrderService } from "../../context/OrderServiceContext.jsx";
import ProductCard from "../../components/ProductCard";
import HomeHero from "../../components/home/HomeHero.jsx";
import HomeCategoryImage from "../../components/home/HomeCategoryImage.jsx";
import "../../components/home/HomeCategories.css";
import { categoryPath } from '../../utils/category-path.js';
import { groupCategories, visibleCategories } from "../../utils/category-groups.js";
import { redirectToLoginOnUnauthorized } from "../../utils/customer-session.js";

// Tám danh mục nổi bật và ô khám phá lớn trong lưới ảnh; danh mục còn lại mở qua "Xem thêm".
// Ảnh chụp và nguồn: client/public/categories/<slug>.jpg, docs/guide/HOME-CATEGORY-PHOTOS.md
const FEATURED = [
  "tu-lanh", "may-giat", "may-lanh", "tivi", "bep-tu", "noi-com-dien", "robot-hut-bui", "may-loc-nuoc",
];

const reviews = [
  {
    name: "Nguyễn Thị Hoa",
    rating: 5,
    text: "Sản phẩm chính hãng, giao hàng nhanh. Kỹ thuật viên đến lắp đặt rất chuyên nghiệp và nhiệt tình. Sẽ ủng hộ HomeCare dài dài!",
    product: "Điều hòa Daikin 1.5HP",
    avatar: "H",
  },
  {
    name: "Trần Văn Bình",
    rating: 5,
    text: "Mua tủ lạnh Samsung, được bảo hành 2 năm. Sau khi mua có vấn đề nhỏ, gọi hotline là có kỹ thuật đến nhà ngay trong ngày. Rất hài lòng!",
    product: "Tủ lạnh Samsung 382L",
    avatar: "B",
  },
  {
    name: "Lê Thị Lan",
    rating: 4,
    text: "Máy giặt LG dùng rất êm, tiết kiệm điện. Giá tốt hơn chỗ khác, lại còn được tặng nước giặt. Dịch vụ sau bán hàng chu đáo.",
    product: "Máy giặt LG 9kg",
    avatar: "L",
  },
];

export default function HomePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const orderService = useOrderService();
  const [activePromotion, setActivePromotion] = useState(null);
  const [festiveProducts, setFestiveProducts] = useState([]);
  const [festiveLoading, setFestiveLoading] = useState(true);
  const [cartMessage, setCartMessage] = useState("");
  const [cartError, setCartError] = useState(false);
  const [addingProductId, setAddingProductId] = useState("");
  const [allCategories, setAllCategories] = useState([]);
  const [showAllCategories, setShowAllCategories] = useState(false);

  useEffect(() => {
    let active = true;
    categoryApi.list().then((rows) => { if (active && Array.isArray(rows)) setAllCategories(rows); }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setFestiveLoading(true);
    getActivePromotion()
      .then(async (promo) => {
        if (!active) return;
        setActivePromotion(promo || null);
        if (!promo?.slug) {
          setFestiveProducts([]);
          return;
        }
        const result = await listProducts({ is_active: 1, promotion: promo.slug });
        if (!active) return;
        if (!Array.isArray(result)) throw new Error("Danh sách sản phẩm khuyến mãi không đúng định dạng.");
        setFestiveProducts(
          result
            .filter((item) => Number(item.variant_count) > 0)
            .slice(0, 4)
            .map((item) => {
              const effectivePrice = Number(item.min_price);
              const rawOriginal = item.original_price != null ? Number(item.original_price) : null;
              const rawSale = item.sale_price != null ? Number(item.sale_price) : null;
              const hasSale = rawSale !== null && rawOriginal !== null && rawSale < rawOriginal;
              return {
                ...item,
                id: String(item.id),
                brand: item.brand_name,
                image: !item.primary_image ? "" : /^https?:\/\//i.test(item.primary_image) ? item.primary_image : `${API_URL}${item.primary_image.startsWith("/") ? item.primary_image : `/${item.primary_image}`}`,
                price: effectivePrice,
                originalPrice: hasSale ? rawOriginal : effectivePrice,
                salePrice: hasSale ? rawSale : null,
                discount: hasSale ? Math.max(1, Math.round(Number(item.discount_percent ?? (((rawOriginal - rawSale) * 100) / rawOriginal)))) : 0,
                rating: null,
                reviews: 0,
                inStock: Number(item.total_stock) > 0,
                variant_count: Number(item.variant_count),
              };
            }),
        );
      })
      .catch(() => {
        if (active) {
          setActivePromotion(null);
          setFestiveProducts([]);
        }
      })
      .finally(() => { if (active) setFestiveLoading(false); });
    return () => { active = false; };
  }, []);

  const publicCategories = visibleCategories(allCategories);
  const featuredCategories = FEATURED
    .map((slug) => ({ category: publicCategories.find((item) => item.slug === slug) }))
    .filter((item) => item.category);
  const groups = groupCategories(allCategories);

  const goProductDetail = (id) => {
    navigate(`/products/${id}`);
  };

  const addToCart = async (product) => {
    setCartMessage("");
    setCartError(false);
    if (!product.inStock) {
      setCartError(true);
      setCartMessage("Sản phẩm hiện đã hết hàng.");
      return;
    }
    if (product.variant_count !== 1) {
      goProductDetail(product.id);
      return;
    }
    setAddingProductId(product.id);
    try {
      const detail = await getProduct(product.id);
      const variant = detail.variants?.find((item) => Number(item.stock_quantity) > 0);
      if (!variant) throw new Error("SKU của sản phẩm hiện đã hết hàng.");
      await orderService.addCartItem(String(variant.id), 1);
      setCartMessage(`Đã thêm ${product.name} vào giỏ hàng.`);
    } catch (error) {
      if (redirectToLoginOnUnauthorized(error, navigate, location)) return;
      setCartError(true);
      setCartMessage(error.message || "Không thể thêm sản phẩm vào giỏ hàng.");
    } finally {
      setAddingProductId("");
    }
  };

  const container = "mx-auto max-w-page px-gutter-md lg:px-page-margin";
  const sectionTitle = "font-display text-headline-md text-light-on-surface";
  const viewAll = "text-label-lg text-light-primary hover:underline";
  const productGrid = (list) => (
    <div className="grid grid-cols-1 items-stretch gap-gutter-lg sm:grid-cols-2 lg:grid-cols-4">
      {list.map((product) => (
        <ProductCard
          key={product.id}
          product={product}
          navigate={goProductDetail}
          onAddToCart={addToCart}
          adding={addingProductId === product.id}
        />
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-light-surface">
      {/* ================= HERO ================= */}
      <section className={`${container} pt-gutter-lg`}>
        <HomeHero />
      </section>

      {/* ================= FESTIVE PROMOTION ================= */}
      {(festiveLoading || (activePromotion && festiveProducts.length > 0)) && (
        <section className={`${container} pt-section`}>
          <div className="mb-gutter-lg flex items-center justify-between gap-gutter-md">
            <div>
              <h2 className={sectionTitle}>Mùa lễ hội</h2>
              <p className="mt-gutter-xs text-body-md text-light-on-surface-variant">
                {activePromotion?.name || "Ưu đãi cuối năm cho các thiết bị gia dụng chính hãng"}
              </p>
            </div>
            <Link to="/sale" className={viewAll}>Xem tất cả</Link>
          </div>

          {festiveLoading ? (
            <p className="py-10 text-center text-body-md text-light-on-surface-variant" role="status">Đang tải ưu đãi Mùa lễ hội…</p>
          ) : (
            productGrid(festiveProducts)
          )}
        </section>
      )}

      {/* ================= SERVICE COMMITMENTS ================= */}
      <section className={`${container}`}>
        <div className="grid grid-cols-2 gap-gutter-lg border-b border-light-outline-variant py-gutter-xl lg:grid-cols-4">
          {[
            [<Truck key="t" size={28} />, "Giao hàng miễn phí", "Đơn từ 500.000₫"],
            [<Shield key="s" size={28} />, "Bảo hành chính hãng", "Đến 36 tháng"],
            [<Headphones key="h" size={28} />, "Hỗ trợ 24/7", "Hotline 1800 6868"],
            [<Award key="a" size={28} />, "100% chính hãng", "Cam kết hoàn tiền"],
          ].map(([icon, title, sub]) => (
            <div key={title} className="flex flex-col items-center gap-gutter-xs text-center">
              <span className="text-light-on-surface">{icon}</span>
              <h3 className="text-title-sm text-light-on-surface">{title}</h3>
              <p className="text-body-sm text-light-on-surface-variant">{sub}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ================= CATEGORIES ================= */}
      <section className={`${container} py-section`} aria-labelledby="home-categories-title">
        <h2 id="home-categories-title" className={`${sectionTitle} mb-gutter-lg`}>Danh mục sản phẩm</h2>

        <div className="home-categories-grid">
          {featuredCategories.map(({ category }) => (
            <Link key={category.id} to={categoryPath(category)} aria-label={category.name} className="group home-category-tile">
              <HomeCategoryImage slug={category.slug} immersive />
              <span className="home-category-tile__label">{category.name}</span>
            </Link>
          ))}
          <button type="button" onClick={() => setShowAllCategories((open) => !open)} aria-expanded={showAllCategories} aria-controls="home-all-categories" className="group home-category-tile home-category-tile--more">
            <img src="/homecare-compare-hero.jpg" alt="" loading="lazy" decoding="async" className="home-category-photo h-full w-full object-cover object-[center_65%] transition-transform duration-300 group-hover:scale-105 motion-reduce:transform-none motion-reduce:transition-none" />
            <span className="home-category-tile__label">{showAllCategories ? "Thu gọn danh mục" : "Xem thêm danh mục"}</span>
          </button>
        </div>

        {showAllCategories && (
          <div id="home-all-categories" className="mt-gutter-lg grid gap-gutter-lg border-t border-light-outline-variant pt-gutter-lg sm:grid-cols-2 lg:grid-cols-3">
            {groups.map((group) => (
              <div key={group.id}>
                <div className="mb-gutter-sm text-title-sm text-light-on-surface">{group.name}</div>
                <ul className="space-y-gutter-xs">
                  {group.items.map((category) => (
                    <li key={category.id}>
                      <Link to={categoryPath(category)} className="text-body-sm text-light-on-surface-variant hover:text-light-primary hover:underline">{category.name}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ================= EDITORIAL: COMPARE + WARRANTY + FITCHECK ================= */}
      <section className={`${container} pb-section`}>
        <h2 className={`${sectionTitle} mb-gutter-lg`}>Cùng HomeCare</h2>
        <div className="grid grid-cols-1 gap-gutter-lg md:grid-cols-3">
          {[
            {
              src: "/home/compare.jpg",
              alt: "Khách hàng đang xem và chọn thiết bị gia dụng trong cửa hàng",
              title: "So sánh trước khi chọn mua",
              text: "Chọn hai đến bốn sản phẩm cùng loại để xem giá, hãng và các thông số cạnh nhau.",
              to: "/compare",
              cta: "Bắt đầu so sánh",
            },
            {
              src: "/home/warranty.jpg",
              alt: "Kỹ thuật viên đang kiểm tra và sửa chữa thiết bị gia dụng",
              title: "Bảo hành tự động, hỗ trợ tận tâm",
              text: "Mọi sản phẩm mua tại HomeCare đều được đăng ký bảo hành tự động. Tra cứu tình trạng bảo hành bất cứ lúc nào.",
              to: "/warranty",
              cta: "Tra cứu bảo hành",
            },
            {
              src: "/home/fitcheck.jpg",
              alt: "Kỹ thuật viên mở kiểm tra kích thước và lắp đặt thiết bị gia dụng",
              title: "FitCheck – vừa nhà rồi mới mua",
              text: "Kiểm tra kích thước, khoảng hở lắp đặt, điện nước so với hồ sơ không gian, trả về 3 mức Phù hợp / Cần kiểm tra thêm / Không phù hợp kèm giải thích.",
              to: "/account/profile#fitcheck",
              cta: "Kiểm tra ngay",
            },
          ].map((item) => (
            <article key={item.to} className="flex flex-col gap-gutter-md">
              <div className="aspect-[16/10] overflow-hidden rounded-sm bg-light-surface-low">
                <img
                  src={item.src}
                  alt={item.alt}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover transition-transform duration-300 hover:scale-105 motion-reduce:transform-none motion-reduce:transition-none"
                />
              </div>
              <div className="flex flex-1 flex-col items-start gap-gutter-sm">
                <h3 className="text-title-lg text-light-on-surface">{item.title}</h3>
                <p className="text-pretty text-body-md text-light-on-surface-variant">{item.text}</p>
                <Link to={item.to} className="mt-auto inline-flex items-center justify-center rounded-sm border border-light-outline-variant bg-light-surface-lowest px-gutter-lg py-gutter-sm text-label-md text-light-on-surface transition-colors duration-120 hover:bg-light-surface-low">{item.cta}</Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ================= REVIEWS ================= */}
      <section className="border-t border-light-outline-variant bg-light-surface-low">
        <div className={`${container} py-section`}>
          <div className="mb-gutter-xl text-center">
            <h2 className={sectionTitle}>Khách hàng nói gì về HomeCare?</h2>
            <div className="mt-gutter-sm flex items-center justify-center gap-gutter-sm">
              <div className="flex">
                {[1, 2, 3, 4, 5].map((item) => <Star key={item} size={16} className="fill-light-tertiary text-light-tertiary" />)}
              </div>
              <span className="text-body-md text-light-on-surface-variant">4.8/5 từ 2.300+ đánh giá</span>
            </div>
          </div>

          <div className="grid gap-gutter-lg md:grid-cols-3">
            {reviews.map((review) => (
              <div key={review.name} className="rounded-sm border border-light-outline-variant bg-light-surface-lowest p-gutter-lg">
                <div className="mb-gutter-md flex items-center gap-gutter-md">
                  <div className="flex h-10 w-10 items-center justify-center bg-light-primary font-display text-light-on-primary">{review.avatar}</div>
                  <div>
                    <div className="text-title-sm text-light-on-surface">{review.name}</div>
                    <div className="text-body-sm text-light-on-surface-variant">{review.product}</div>
                  </div>
                  <div className="ml-auto flex">
                    {[1, 2, 3, 4, 5].map((item) => <Star key={item} size={12} className={item <= review.rating ? "fill-light-tertiary text-light-tertiary" : "text-light-outline-variant"} />)}
                  </div>
                </div>
                <p className="text-body-md text-light-on-surface-variant">"{review.text}"</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {cartMessage && (
        <div
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-sm border px-gutter-md py-gutter-md text-body-md shadow-lg ${cartError ? "border-accent-sale bg-[#FFDAD6] text-[#93000A]" : "border-light-outline-variant bg-light-surface-lowest text-light-on-surface"}`}
          role={cartError ? "alert" : "status"}
        >
          {cartMessage}{!cartError && <Link to="/checkout" className="ml-gutter-sm text-label-lg text-light-primary underline">Thanh toán</Link>}
        </div>
      )}
    </div>
  );
}
