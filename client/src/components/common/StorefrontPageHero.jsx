import { Link } from 'react-router-dom';
import './StorefrontPageHero.css';

// Keep storefront introductions consistent while each page owns its copy and local photograph.
export default function StorefrontPageHero({ title, description, image, imagePosition = 'center 53%', breadcrumb = title }) {
  return (
    <section className="storefront-page-hero" aria-labelledby="storefront-page-title">
      <img className="storefront-page-hero__image" src={image} alt="" style={{ objectPosition: imagePosition }} fetchPriority="high" decoding="async" />
      <div className="storefront-page-hero__shade" aria-hidden="true" />
      <div className="storefront-page-hero__inner mx-auto max-w-7xl px-4">
        <nav aria-label="Đường dẫn" className="storefront-page-hero__breadcrumb">
          <Link to="/">Trang chủ</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{breadcrumb}</span>
        </nav>
        <div className="storefront-page-hero__copy">
          <h1 id="storefront-page-title">{title}</h1>
          {description && <p>{description}</p>}
        </div>
      </div>
    </section>
  );
}
