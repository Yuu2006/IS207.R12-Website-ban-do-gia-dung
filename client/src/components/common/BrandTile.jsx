import { useState } from 'react';
import { API_URL } from '../../services/http-client.js';

const resolveLogoSrc = (url) => (
  /^https?:\/\//i.test(url) ? url : `${API_URL}${url.startsWith('/') ? url : `/${url}`}`
);

// Ô chọn thương hiệu dùng chung cho /products và /rentals: ưu tiên logo hãng, lỗi hoặc thiếu logo hiện tên chữ.
export default function BrandTile({ brand, logo, active, onToggle }) {
  const [failed, setFailed] = useState(false);
  const rawLogo = logo ?? brand?.logoUrl ?? brand?.logo_url ?? '';

  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={brand.name}
      title={brand.name}
      onClick={onToggle}
      className={`flex h-12 w-28 items-center justify-center rounded-lg border bg-white p-2 transition-colors ${
        active
          ? 'border-[#022448] ring-2 ring-[#022448]/25'
          : 'border-[#E2E8F0] hover:border-[#022448]'
      }`}
    >
      {rawLogo && !failed ? (
        <img
          src={resolveLogoSrc(rawLogo)}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          className="max-h-full max-w-full object-contain"
        />
      ) : (
        <span className="line-clamp-2 text-center text-xs font-semibold leading-tight text-[#1F2937]">
          {brand.name}
        </span>
      )}
    </button>
  );
}
