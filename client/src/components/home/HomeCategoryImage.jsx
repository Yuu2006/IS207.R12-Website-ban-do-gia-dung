// Local photographs and focal points shared by the two category rows on the homepage.
export const HOME_CATEGORY_PHOTOS = {
  "tu-lanh": { position: "right center", alt: "Tủ lạnh hai cửa bằng thép trong căn bếp sáng" },
  "may-giat": { position: "center 60%", alt: "Máy giặt cửa trước màu trắng trong phòng giặt" },
  "may-lanh": { position: "center 57%", alt: "Máy điều hòa màu trắng lắp cạnh cửa sổ" },
  "tivi": { position: "center 52%", alt: "Tivi màn hình phẳng đặt trên kệ phòng khách" },
  "bep-tu": { position: "center 84%", alt: "Mặt bếp điện từ màu đen trên bàn bếp trắng" },
  "noi-com-dien": { position: "center 40%", alt: "Nồi cơm điện màu trắng đặt trên kệ bếp" },
  "robot-hut-bui": { position: "center center", alt: "Robot hút bụi màu trắng trên sàn gạch" },
  "may-loc-nuoc": { position: "center center", fit: "contain", alt: "Máy lọc nước Bluewater màu trắng" },
};

// The immersive variant fills a mosaic tile; default images keep the compact category-row ratio.
export default function HomeCategoryImage({ slug, immersive = false }) {
  const photo = HOME_CATEGORY_PHOTOS[slug];
  return (
    <div className={immersive ? "home-category-photo overflow-hidden bg-white" : "aspect-[16/10] overflow-hidden rounded-sm bg-white"}>
      <img
        src={`/categories/${slug}.jpg`}
        alt={photo.alt}
        loading="lazy"
        decoding="async"
        style={{ objectPosition: photo.position, objectFit: photo.fit || "cover" }}
        className="h-full w-full transition-transform duration-300 group-hover:scale-105 motion-reduce:transform-none motion-reduce:transition-none"
      />
    </div>
  );
}
