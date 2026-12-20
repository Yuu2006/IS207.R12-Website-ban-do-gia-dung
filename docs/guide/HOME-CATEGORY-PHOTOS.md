# Ảnh danh mục trang chủ

`client/src/components/home/HomeCategoryImage.jsx` → ảnh JPEG cục bộ và điểm căn ảnh dùng chung cho hàng danh mục dưới banner và lưới Danh mục trong `HomePage.jsx`. Đầu vào `slug` thuộc tám danh mục nổi bật; biến thể mặc định là ảnh 16:10, biến thể `immersive` lấp đầy ô trong lưới. Ảnh có alt, lazy loading và zoom nhẹ khi hover; tôn trọng reduced motion. Trong khu vực **Danh mục sản phẩm**, tên màu trắng nằm ở góc dưới trái trên lớp chuyển sắc đen → trong suốt. `HomeCategories.css` quản lý lưới liền ảnh, lớp phủ và caption; hàng danh mục nhỏ dưới banner vẫn giữ tên bên dưới.

Ảnh thật được lưu tại `client/public/categories/<slug>.jpg`, không gọi nguồn ảnh bên ngoài lúc khách mở trang. Không dùng ảnh tạo sinh. Riêng máy lọc nước dùng `contain` để giữ toàn bộ thiết bị; các ảnh còn lại dùng `cover` và điểm căn riêng. Ô Xem thêm dùng lại ảnh phòng giặt của banner, vẫn là nút mở/đóng danh sách nhóm danh mục với `aria-expanded` và `aria-controls`.

| File JPEG | Tác giả | Trang ảnh gốc |
| --- | --- | --- |
| `tu-lanh.jpg` | Curtis Adams | [Silver French Door Refrigerator in the Kitchen](https://www.pexels.com/photo/silver-french-door-refrigerator-in-the-kitchen-4933255/) |
| `may-giat.jpg` | Lisa Anna | [White Washing Machine with Beige Towels](https://www.pexels.com/photo/white-washing-machine-with-beige-towels-19846385/) |
| `may-lanh.jpg` | Airam Dato-on | [Air Conditioner in a House](https://www.pexels.com/photo/air-conditioner-in-a-house-16592625/) |
| `tivi.jpg` | Viaceslav Kat | [Flat Screen TV](https://www.pexels.com/photo/flat-screen-tv-1571458/) |
| `bep-tu.jpg` | Rachel Claire | [Induction Stove on White Countertop](https://www.pexels.com/photo/induction-stove-on-white-countertop-4992469/) |
| `noi-com-dien.jpg` | Pew Nguyen | [Cozy Rustic Kitchen with Rice Cooker and Flowers](https://www.pexels.com/photo/cozy-rustic-kitchen-with-rice-cooker-and-flowers-31479830/) |
| `robot-hut-bui.jpg` | MART PRODUCTION | [White Round Robot Vacuum on Gray Tiled Floor](https://www.pexels.com/photo/white-round-robot-vacuum-on-gray-tiled-floor-7641488/) |
| `may-loc-nuoc.jpg` | Michael Holzinger / Bluewater Sweden | [Bluewater Spirit](https://unsplash.com/photos/a-white-rectangular-device-_UCE9QHsYEM) |

## Ảnh mục “Cùng HomeCare” (`client/public/home/`)

| File JPEG | Tác giả | Trang ảnh gốc | Giấy phép |
| --- | --- | --- | --- |
| `festive-hero.jpg` | Michelle Davis | [Cozy Christmas Living Room with Tree and Fireplace](https://www.pexels.com/photo/cozy-christmas-living-room-with-tree-and-fireplace-35280357/) | [Pexels License](https://www.pexels.com/license/) |
| `compare.jpg` | Sam (@samtakespictures) | [People browsing electronics in a modern store](https://unsplash.com/photos/people-browsing-electronics-in-a-modern-store-iER4g4JaNcw) | [Unsplash License](https://unsplash.com/license) |
| `warranty.jpg` | José Andrés Pacheco Cortes | [Man Checking an Air Conditioner](https://www.pexels.com/photo/man-checking-an-air-conditioner-5463575/) | [Pexels License](https://www.pexels.com/license/) |
| `fitcheck.jpg` | Kathleen Austin Kuhn | [Technician Inspecting Outdoor HVAC Unit](https://www.pexels.com/photo/technician-inspecting-outdoor-hvac-unit-32497161/) | [Pexels License](https://www.pexels.com/license/) |

Bảy ảnh Pexels dùng [Pexels License](https://www.pexels.com/license/), ảnh máy lọc nước dùng [Unsplash License](https://unsplash.com/license). Ảnh phòng giặt của ô So sánh/Xem thêm được ghi nguồn trong [HOME-HERO.md](HOME-HERO.md). Ảnh giới thiệu nhóm thiết bị, không cam kết model trong ảnh là SKU đang bán hoặc thể hiện hợp tác với nhãn hàng. Các SVG cũ giữ lại vì có thể còn được trang khác sử dụng.

Kiểm tra: tám file ảnh phải trả HTTP 200 với Content-Type image/jpeg; mỗi tên dẫn tới đúng `/products/category/<slug>`; nút Xem thêm mở/đóng các nhóm danh mục. Lưới Danh mục sản phẩm có hai cột trên điện thoại/tablet và bốn cột từ 1024px. Ở desktop ô Xem thêm chiếm hai cột × hai hàng, tám thiết bị xếp xung quanh; trên màn hình hẹp ô này nằm cuối và rộng hai cột. Kiểm tra build/SSR không thay thế kiểm tra giao diện thực tế trên trình duyệt.

Luồng điều hướng: `HomePage.jsx` và menu dùng `/products/category/<slug>`. Trang danh mục gọi API riêng `/api/catalog/categories/<slug>` để lấy tên, mô tả, ảnh và sản phẩm đúng loại; nút Xóa bộ lọc không thoát danh mục. `/products` vẫn là trang tổng. Link query cũ được chuyển sang URL mới. Cần migration 031 cho metadata banner; xem [API trang danh mục](../api/CATEGORY-PAGES.md).

Ảnh `tu-lanh.jpg` cũng được dùng làm nền đầu trang Sản phẩm qua `components/common/StorefrontPageHero.jsx` và `StorefrontPageHero.css`: chiều cao tối thiểu 284px (gấp đôi khung cũ khoảng 142px), breadcrumb ở trên, nhóm tiêu đề/mô tả trắng căn trái và nằm giữa chiều dọc của khung. Không dùng lớp phủ tối hoặc gradient trên ảnh; chữ có bóng nhẹ để dễ đọc. Ảnh tĩnh, không zoom; danh sách và bộ lọc phía dưới giữ nguyên luồng hiện có.

Trang Sản phẩm, Cho thuê và So sánh dùng chung `StorefrontPageHero` để đồng bộ chiều cao 284px, chữ căn trái/giữa chiều dọc và breadcrumb có hai lớp bóng chữ. Không có lớp phủ/gradient hoặc zoom ảnh. Props: `title`, `description`, `image`, `imagePosition`, `breadcrumb` (mặc định theo title). Mỗi trang mount đúng một header. Trang Sản phẩm tổng dùng `/homecare-hero.jpg`, Mùa lễ hội dùng `/home/festive-hero.jpg`, Cho thuê và So sánh giữ ảnh theo cấu hình riêng của mỗi trang; nguồn ảnh giữ như bảng và HOME-HERO.md. Nội dung và bộ lọc/bảng so sánh bên dưới giữ luồng hiện có.

## Ảnh đầu trang của tất cả danh mục

Tám ảnh khung cảnh trang chủ vẫn giữ bản chiều ngang 2400px. Riêng đầu trang của cả 95 danh mục dùng ảnh thiết bị riêng trong `client/public/category-banners/products/<slug>.webp`, tối ưu WebP, giữ nguyên tỉ lệ và không phóng tăng độ phân giải nguồn. Các ảnh thiết bị được chọn ưu tiên nền sáng và ít chi tiết phụ; ảnh Nồi áp suất là mẫu bố cục được duyệt. Ảnh vuông được hiển thị trọn thiết bị bên phải trên nền sáng, chữ bên trái, không kéo giãn ra toàn banner. Máy vắt cam dùng ảnh máy vắt cam; dụng cụ vắt cam dùng ảnh dụng cụ thủ công riêng, không dùng lại ảnh bếp/tủ lạnh.

Danh sách đầy đủ gồm nguồn ảnh gốc, trang nguồn, tên nguồn, kích thước và phạm vi sử dụng nằm trong [category-product-photos.json](../../server/config/category-product-photos.json). Phần lớn tận dụng ảnh cùng loại từ nguồn catalog demo Điện máy XANH/nhà sản xuất; những loại seed thiếu hoặc ghép nhầm được chọn lại từ trang sản phẩm tương ứng. Đây là ảnh sản phẩm có bản quyền cho dữ liệu minh họa đồ án theo phạm vi nguồn catalog sẵn có, không được ghi là ảnh stock miễn phí hoặc suy diễn thành quyền dùng thương mại. Không dùng AI tạo ảnh. Ảnh không cam kết model trong banner là SKU đang bán.

Ảnh nhóm chăm sóc cá nhân `category-banners/personal-care.jpg` là ảnh chụp của Daniil Kondrashin: [A Woman at a Hairdresser](https://www.pexels.com/photo/a-woman-at-a-hairdresser-14615063/), dùng [Pexels License](https://www.pexels.com/license/). Ảnh này dành cho nhóm cha; 95 danh mục con hiện tại đều có ảnh chính xác riêng. Danh mục mới chưa có ảnh có thể kế thừa nhóm cha, rồi được thay qua ADMIN → Catalog → Danh mục → Trang danh mục và ảnh đầu trang. Nguồn ảnh ngoài chỉ được truy cập lúc chuẩn bị asset, không tải từ retailer khi khách mở trang.

Đồng bộ đầu trang 95 danh mục theo mẫu Nồi áp suất: nền trắng, breadcrumb/tiêu đề/mô tả xanh đậm bên trái, ảnh đúng loại thiết bị bên phải dùng `object-fit: contain`. Tủ lạnh, Máy giặt, Máy lạnh, Tivi, Bếp từ, Nồi cơm điện, Robot hút bụi và Máy lọc nước cũng dùng ảnh thiết bị ở khu vực này. Ảnh khung cảnh của lưới trang chủ và các trang tổng/cho thuê/so sánh vẫn do từng trang quản lý. Ảnh banner danh mục do admin thay cũng giữ bố cục sản phẩm. Không dùng ảnh tạo sinh hoặc hiệu ứng zoom, không chỉnh dữ liệu sản phẩm/SKU.
