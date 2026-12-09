import { useEffect, useState } from "react";
import { Star, Shield, Truck, Headphones, Award, ArrowLeftRight, Menu } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { listProducts, getProduct, categories as categoryApi } from "../../services/catalog-service.js";
import { API_URL } from "../../services/http-client.js";
import { useOrderService } from "../../context/OrderServiceContext.jsx";
import ProductCard from "../../components/ProductCard";
import { groupCategories } from "../../utils/category-groups.js";

// Danh mục nổi bật: 8 ô + ô "Xem thêm" thành lưới 3x3 ở trang chủ (theo slug, thứ tự cố định); còn lại nằm trong "Xem thêm".
// Hình minh hoạ: client/public/categories/<slug>.svg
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

// Ảnh sản phẩm thật của danh mục (nếu có); lỗi tải hoặc danh mục chưa có sản phẩm thì dùng hình minh hoạ.
function CategoryArt({ src, icon, pending = false, className = "" }) {
  const [failed, setFailed] = useState(false);
  if (pending) return null; // chờ dữ liệu sản phẩm, tránh nháy icon rồi mới ra ảnh
  return src && !failed
    ? <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} className={`h-full w-full object-contain p-gutter-md transition-transform duration-250 group-hover:scale-105 ${className}`} />
    : <img src={icon} alt="" loading="lazy" className={`h-1/2 w-auto transition-transform duration-250 group-hover:scale-110 ${className}`} />;
}

export default function HomePage() {
  const navigate = useNavigate();
  const orderService = useOrderService();
  const [products, setProducts] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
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
    listProducts({ is_active: 1 })
      .then((result) => {
        if (!Array.isArray(result)) throw new Error("Danh sách sản phẩm không đúng định dạng.");
        if (active) setProducts(result.filter((item) => Number(item.variant_count) > 0).map((item) => ({
          ...item,
          id: String(item.id),
          brand: item.brand_name,
          image: !item.primary_image ? "" : /^https?:\/\//i.test(item.primary_image) ? item.primary_image : `${API_URL}${item.primary_image.startsWith("/") ? item.primary_image : `/${item.primary_image}`}`,
          price: Number(item.min_price),
          rating: null,
          reviews: 0,
          inStock: Number(item.total_stock) > 0,
          variant_count: Number(item.variant_count),
        })));
      })
      .catch((error) => { if (active) setCartMessage(error.message || "Không thể tải sản phẩm."); })
      .finally(() => { if (active) setCatalogLoading(false); });
    return () => { active = false; };
  }, []);

  const featured = products.slice(0, 4);
  const bestsellers = products.slice(4, 8);
  // slug danh mục -> ảnh của sản phẩm đầu tiên có ảnh
  const photoBySlug = {};
  products.forEach((product) => { if (product.image && product.category_slug && !photoBySlug[product.category_slug]) photoBySlug[product.category_slug] = product.image; });
  const featuredCategories = FEATURED
    .map((slug) => ({ category: allCategories.find((item) => item.slug === slug), icon: `/categories/${slug}.svg`, photo: photoBySlug[slug] }))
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
      setCartError(true);
      setCartMessage(error.message || "Không thể thêm sản phẩm vào giỏ hàng.");
    } finally {
      setAddingProductId("");
    }
  };

  const categoryLink = (slug) => {
    const found = allCategories.find((item) => item.slug === slug);
    return found ? `/products?category=${found.id}` : "/products";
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
      {/* ================= HERO + PROMO STRIP + SERVICES ================= */}
      <section className={`${container} pt-gutter-lg`}>
        <div className="relative flex min-h-[420px] items-center overflow-hidden rounded-sm bg-light-primary lg:min-h-[460px]">
          <img
            src="https://images.unsplash.com/photo-1588854337115-1c67d9247e4d?w=1600&q=75&auto=format&fit=crop"
            alt="Căn bếp hiện đại với tủ lạnh, lò nướng và lò vi sóng"
            className="absolute inset-0 h-full w-full -scale-x-100 object-cover object-[center_65%]"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-light-primary via-light-primary/85 to-transparent" />

          <div className="relative z-10 flex max-w-lg flex-col items-start gap-gutter-sm px-gutter-xl py-section lg:px-section-lg">
            <span className="text-title-md text-light-inverse-on-surface">Khuyến mãi lớn – Giảm đến 30%</span>
            <h1 className="font-display text-display-lg-mobile text-balance text-light-on-primary lg:text-display-lg">THIẾT BỊ GIA DỤNG CHÍNH HÃNG</h1>
            <p className="text-body-lg text-light-inverse-on-surface">Hơn 500 sản phẩm từ các thương hiệu hàng đầu · bảo hành chính hãng, lắp đặt tại nhà.</p>
          </div>

          <Link
            to="/products"
            className="absolute bottom-5 right-5 z-20 inline-flex items-center justify-center bg-light-inverse-surface px-gutter-xl py-gutter-md text-label-lg uppercase tracking-wider text-light-inverse-on-surface transition-colors duration-120 hover:bg-light-on-surface"
          >
            Mua ngay
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-gutter-lg pt-gutter-lg lg:grid-cols-4">
          {[
            ["Tủ lạnh", "tu-lanh"],
            ["Máy giặt", "may-giat"],
            ["Máy lạnh", "may-lanh"],
          ].map(([label, slug]) => (
            <Link key={slug} to={categoryLink(slug)} className="group flex flex-col gap-gutter-sm">
              <div className="flex aspect-[16/10] items-center justify-center overflow-hidden border border-light-outline-variant bg-light-surface-lowest">
                <CategoryArt src={photoBySlug[slug]} icon={`/categories/${slug}.svg`} pending={catalogLoading} />
              </div>
              <span className="text-title-sm text-light-on-surface group-hover:text-light-primary">{label}</span>
            </Link>
          ))}
          <Link to="/compare" className="group flex flex-col gap-gutter-sm">
            <div className="flex aspect-[16/10] items-center justify-center bg-light-primary text-light-on-primary">
              <ArrowLeftRight size={40} />
            </div>
            <span className="text-title-sm text-light-on-surface group-hover:text-light-primary">So sánh sản phẩm</span>
          </Link>
        </div>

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

      {/* ================= FEATURED PRODUCTS ================= */}
      <section className={`${container} py-section`}>
        <div className="mb-gutter-lg flex items-center justify-between">
          <div>
            <h2 className={sectionTitle}>Sản phẩm mới</h2>
            <p className="mt-gutter-xs text-body-md text-light-on-surface-variant">Sản phẩm hiện đang được niêm yết</p>
          </div>
          <Link to="/products" className={viewAll}>Xem tất cả</Link>
        </div>

        {catalogLoading ? <p className="py-10 text-center text-body-md text-light-on-surface-variant" role="status">Đang tải sản phẩm…</p> : featured.length ? productGrid(featured) : <p className="py-10 text-center text-body-md text-light-on-surface-variant">Chưa có sản phẩm đang bán.</p>}
      </section>

      {/* ================= CATEGORIES ================= */}
      <section className={`${container} pb-section`}>
        <h2 className={`${sectionTitle} mb-gutter-lg`}>Danh mục</h2>

        <div className="grid grid-cols-2 gap-gutter-lg sm:grid-cols-3">
          {featuredCategories.map(({ category, icon, photo }) => (
            <Link key={category.id} to={`/products?category=${category.id}`} className="group flex flex-col gap-gutter-xs">
              <div className={`flex aspect-[16/10] items-center justify-center overflow-hidden ${photo || catalogLoading ? "border border-light-outline-variant bg-light-surface-lowest" : "bg-light-surface-low"}`}>
                <CategoryArt src={photo} icon={icon} pending={catalogLoading} />
              </div>
              <span className="text-title-sm text-light-on-surface group-hover:text-light-primary">{category.name}</span>
            </Link>
          ))}
          <button type="button" onClick={() => setShowAllCategories((open) => !open)} aria-expanded={showAllCategories} className="group flex flex-col gap-gutter-xs text-left">
            <div className="flex aspect-[16/10] items-center justify-center bg-light-primary text-light-on-primary">
              <Menu size={32} />
            </div>
            <span className="text-title-sm text-light-on-surface group-hover:text-light-primary">Xem thêm</span>
          </button>
        </div>

        {showAllCategories && (
          <div className="mt-gutter-lg grid gap-gutter-lg border-t border-light-outline-variant pt-gutter-lg sm:grid-cols-2 lg:grid-cols-3">
            {groups.map((group) => (
              <div key={group.id}>
                <div className="mb-gutter-sm text-title-sm text-light-on-surface">{group.name}</div>
                <ul className="space-y-gutter-xs">
                  {group.items.map((category) => (
                    <li key={category.id}>
                      <Link to={`/products?category=${category.id}`} className="text-body-sm text-light-on-surface-variant hover:text-light-primary hover:underline">{category.name}</Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ================= MORE PRODUCTS ================= */}
      {(catalogLoading || bestsellers.length > 0) && <section className={`${container} pb-section`}>
        <div className="mb-gutter-lg flex items-center justify-between">
          <div>
            <h2 className={sectionTitle}>Thêm lựa chọn</h2>
            <p className="mt-gutter-xs text-body-md text-light-on-surface-variant">Một số sản phẩm khác đang được niêm yết</p>
          </div>
          <Link to="/products" className={viewAll}>Xem tất cả</Link>
        </div>
        {catalogLoading ? <p className="py-10 text-center text-body-md text-light-on-surface-variant" role="status">Đang tải sản phẩm…</p> : productGrid(bestsellers)}
      </section>}

      {/* ================= EDITORIAL: COMPARE + WARRANTY ================= */}
      <section className={`${container} pb-section`}>
        <h2 className={`${sectionTitle} mb-gutter-lg`}>Cùng HomeCare</h2>
        <div className="grid grid-cols-1 gap-gutter-lg md:grid-cols-2">
          {[
            {
              Icon: ArrowLeftRight,
              title: "So sánh trước khi chọn mua",
              text: "Chọn hai sản phẩm cùng loại để xem giá, hãng và các thông số cạnh nhau.",
              to: "/compare",
              cta: "Bắt đầu so sánh",
            },
            {
              Icon: Shield,
              title: "Bảo hành tự động, hỗ trợ tận tâm",
              text: "Mọi sản phẩm mua tại HomeCare đều được đăng ký bảo hành tự động. Tra cứu tình trạng bảo hành bất cứ lúc nào.",
              to: "/warranty",
              cta: "Tra cứu bảo hành",
            },
          ].map((item) => (
            <article key={item.to} className="flex flex-col gap-gutter-md">
              <div className="flex aspect-[16/10] items-center justify-center bg-light-surface-low text-light-primary">
                <item.Icon size={72} strokeWidth={1.25} />
              </div>
              <div className="flex flex-col items-start gap-gutter-sm">
                <h3 className="text-title-lg text-light-on-surface">{item.title}</h3>
                <p className="text-pretty text-body-md text-light-on-surface-variant">{item.text}</p>
                <Link to={item.to} className="inline-flex items-center justify-center rounded-sm border border-light-outline-variant bg-light-surface-lowest px-gutter-lg py-gutter-sm text-label-md text-light-on-surface transition-colors duration-120 hover:bg-light-surface-low">{item.cta}</Link>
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
