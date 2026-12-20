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

Kiểm tra: tám file ảnh phải trả HTTP 200 với Content-Type image/jpeg; mỗi tên dẫn tới đúng `/products?category=<id>`; nút Xem thêm mở/đóng các nhóm danh mục. Lưới Danh mục sản phẩm có hai cột trên điện thoại/tablet và bốn cột từ 1024px. Ở desktop ô Xem thêm chiếm hai cột × hai hàng, tám thiết bị xếp xung quanh; trên màn hình hẹp ô này nằm cuối và rộng hai cột. Kiểm tra build/SSR không thay thế kiểm tra giao diện thực tế trên trình duyệt.

Luồng lọc: `HomePage.jsx` tạo link `/products?category=<category.id>`. `ProductListPage.jsx` đọc `category` qua `useSearchParams`, đặt `selectedCat`, chọn danh mục tương ứng trong giao diện và truyền `category_id` vào `useProductList`/API tìm kiếm. Tải lại hoặc quay về bằng Back vẫn giữ lựa chọn trên URL. Không cần migration hoặc cấu hình mới.

Ảnh `tu-lanh.jpg` cũng được dùng làm nền đầu trang Sản phẩm qua `components/common/StorefrontPageHero.jsx` và `StorefrontPageHero.css`: chiều cao tối thiểu 284px (gấp đôi khung cũ khoảng 142px), breadcrumb ở trên, nhóm tiêu đề/mô tả trắng căn trái và nằm giữa chiều dọc của khung. Không dùng lớp phủ tối hoặc gradient trên ảnh; chữ có bóng nhẹ để dễ đọc. Ảnh tĩnh, không zoom; danh sách và bộ lọc phía dưới giữ nguyên luồng hiện có.

Trang Sản phẩm, Cho thuê và So sánh dùng chung `StorefrontPageHero` để đồng bộ chiều cao 284px, chữ căn trái/giữa chiều dọc và breadcrumb có hai lớp bóng chữ. Không có lớp phủ/gradient hoặc zoom ảnh. Props: `title`, `description`, `image`, `imagePosition`, `breadcrumb` (mặc định theo title). Mỗi trang mount đúng một header. Sản phẩm dùng `tu-lanh.jpg`, Cho thuê dùng `tivi.jpg`, So sánh dùng `/homecare-compare-hero.jpg`; nguồn ảnh giữ như bảng và HOME-HERO.md. Nội dung và bộ lọc/bảng so sánh bên dưới giữ luồng hiện có.
