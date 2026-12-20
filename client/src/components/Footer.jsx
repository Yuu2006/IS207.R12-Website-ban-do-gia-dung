import { Link } from "react-router-dom";

const linkClass = "text-body-md leading-relaxed text-light-on-surface-variant hover:underline";
const headingClass = "mb-gutter-xs font-sans text-title-sm text-light-on-surface";

const productLinks = [
  ["tu-lanh", "Tủ lạnh"],
  ["may-giat", "Máy giặt"],
  ["may-lanh", "Máy lạnh"],
  ["may-loc-nuoc", "Máy lọc nước"],
  ["lo-vi-song", "Lò vi sóng"],
  ["may-hut-bui", "Máy hút bụi"],
];

export default function Footer() {
  return (
    <footer className="border-t border-light-outline-variant bg-light-surface-low">
      <div className="mx-auto max-w-page px-gutter-md py-section lg:px-page-margin">
        <div className="grid grid-cols-2 gap-gutter-xl border-b border-light-outline-variant pb-gutter-xl lg:grid-cols-4">
          <div className="flex flex-col gap-gutter-xs">
            <h3 className={headingClass}>Sản phẩm</h3>
            {productLinks.map(([slug, label]) => <Link key={slug} to={`/products/category/${slug}`} className={linkClass}>{label}</Link>)}
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <h3 className={headingClass}>Dịch vụ khách hàng</h3>
            <Link to="/warranty" className={linkClass}>Hướng dẫn bảo hành</Link>
            <Link to="/orders" className={linkClass}>Đơn hàng của tôi</Link>
            <Link to="/compare" className={linkClass}>So sánh sản phẩm</Link>
            <Link to="/products" className={linkClass}>Thông tin sản phẩm</Link>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <h3 className={headingClass}>Chính sách</h3>
            <a href="#privacy" className={linkClass}>Chính sách bảo mật</a>
            <a href="#terms" className={linkClass}>Điều khoản sử dụng</a>
            <a href="#return" className={linkClass}>Chính sách đổi trả</a>
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <h3 className={headingClass}>Liên hệ</h3>
            <p className={linkClass.replace(" hover:underline", "")}>
              HomeCare – Thiết bị tốt, chăm sóc tận tâm<br />
              123 Nguyễn Huệ, Q.1, TP. HCM<br />
              Hotline: 1800 6868 (miễn phí) · cskh@homecare.vn
            </p>
          </div>
        </div>

        <div className="flex flex-col items-center justify-between gap-gutter-md pt-gutter-lg sm:flex-row">
          <Link to="/" className="flex items-center gap-gutter-sm">
            <img src="/logo-mark.svg" alt="" className="h-8 w-8" />
            <span className="text-body-sm text-light-on-surface-variant">© 2024 HomeCare. Tất cả quyền được bảo lưu.</span>
          </Link>
          <p className="font-mono text-label-md text-light-on-surface-variant">VND (₫) · VI</p>
        </div>
      </div>
    </footer>
  );
}
