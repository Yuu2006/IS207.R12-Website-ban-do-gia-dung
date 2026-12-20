import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import './StorefrontPageHero.css';

// Failed or missing photos leave a neutral background, never an unrelated device image.
function HeroPhoto({ image, imagePosition }) {
  const [failed, setFailed] = useState(false);
  return failed ? null : <img className="storefront-page-hero__image" src={image} alt="" style={{ objectPosition: imagePosition }} fetchPriority="high" decoding="async" onError={() => setFailed(true)} />;
}

// Keep storefront introductions consistent while each page owns its copy and local photograph.
export default function StorefrontPageHero({ title, description, image, imagePosition = 'center 53%', breadcrumb = title, breadcrumbs, imageLayout = 'photo' }) {
  const trail = [{ label: "Trang chủ", to: "/" }, ...(breadcrumbs || [{ label: breadcrumb }])];
  return (
    <section className={`storefront-page-hero${imageLayout === "product" ? " storefront-page-hero--product" : ""}`} aria-labelledby="storefront-page-title">
      {image && <HeroPhoto key={image} image={image} imagePosition={imagePosition} />}
      <div className="storefront-page-hero__inner mx-auto max-w-7xl px-4">
        <nav aria-label="Đường dẫn" className="storefront-page-hero__breadcrumb">
          {trail.map((item, index) => <Fragment key={`${item.label}-${index}`}>
            {index > 0 && <span aria-hidden="true">/</span>}
            {item.to ? <Link to={item.to}>{item.label}</Link> : <span aria-current={index === trail.length - 1 ? "page" : undefined}>{item.label}</span>}
          </Fragment>)}
        </nav>
        <div className="storefront-page-hero__copy">
          <h1 id="storefront-page-title">{title}</h1>
          {description && <p>{description}</p>}
        </div>
      </div>
    </section>
  );
}
