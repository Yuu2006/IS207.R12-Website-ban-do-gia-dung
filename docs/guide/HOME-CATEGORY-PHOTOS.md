# Ảnh danh mục trang chủ

`client/src/components/home/HomeCategoryImage.jsx` → ảnh JPEG cục bộ và điểm căn ảnh dùng chung cho hàng danh mục dưới banner và lưới Danh mục trong `HomePage.jsx`. Đầu vào `slug` thuộc tám danh mục nổi bật, đầu ra là khung ảnh 16:10 có alt, lazy loading và zoom nhẹ khi hover; tôn trọng reduced motion. Tên danh mục nằm dưới ảnh và link tiếp tục dùng ID danh mục từ API.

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

Kiểm tra: tám file ảnh phải trả HTTP 200 với Content-Type image/jpeg; mỗi tên dẫn tới đúng `/products?category=<id>`; nút Xem thêm mở/đóng các nhóm danh mục. Trên điện thoại lưới hai cột, từ breakpoint sm ba cột. Kiểm tra build/SSR không thay thế kiểm tra giao diện thực tế trên trình duyệt.
