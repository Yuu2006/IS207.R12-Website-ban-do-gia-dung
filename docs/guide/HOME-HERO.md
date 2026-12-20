# Banner giới thiệu trang chủ

`client/src/components/home/HomeHero.jsx` quản lý dữ liệu slide, nội dung, link, timer và nút chuyển; `HomeHero.css` giữ hiệu ứng chuyển slide. `HomePage.jsx` chỉ mount component.

| Mục | Nút | Đường dẫn | Hình |
| --- | --- | --- | --- |
| Mùa lễ hội | Săn deal ngay | `/sale` | `/home/festive-hero.jpg` |
| Mua sắm cho tổ ấm | Mua ngay | `/products` | `/homecare-hero.jpg` |
| Linh hoạt theo nhu cầu | Thuê ngay | `/rentals` | `client/src/assets/login-kitchen.jpg` |
| Hiểu rõ trước khi chọn | So sánh ngay | `/compare` | `/homecare-compare-hero.jpg` |

Mỗi slide có `id`, `src`, `alt`, `position`, `eyebrow`, `title`, `description`, `action`, `href` trong `HOME_HERO_SLIDES`. Nội dung và đích nút lấy cùng slide đang chọn. Slide so sánh dùng ảnh chụp thật, không dùng ảnh tạo sinh hoặc minh họa vector. Tải trước ảnh kế tiếp để hạn chế khung trống.

- Tự chuyển ảnh sang trái sau 5,5 giây nghỉ; animation 850ms kết hợp translate và blur. Nút lùi đi ngược lại; các nút chọn được khóa trong thời gian chuyển để không chồng animation.
- Mũi tên nhỏ (vòng 28px, icon 16px) ở giữa hai cạnh, vùng bấm 44px. Góc dưới trái chỉ có ba chấm 6px, góc dưới phải là CTA riêng của slide. Không có biểu tượng Pause/Play trong cụm điều khiển.
- Rê chuột trên banner: tạm dừng tự chuyển, ảnh giữ nguyên kích thước và không zoom. Nội dung thay theo slide, có fade/blur nhẹ khi đổi.
- Tạm dừng khi focus trong banner hoặc tab bị ẩn. Hỗ trợ phím mũi tên, ba chấm chọn và nút dừng tự chạy chỉ hiện khi focus bằng bàn phím. Timer được dọn khi unmount.
- `prefers-reduced-motion: reduce`: tắt tự chạy và blur/trượt; vẫn đổi ảnh thủ công tức thì.

Kiểm tra thủ công: lần lượt chọn ba chấm, kiểm tra tiêu đề/mô tả/nút đổi đồng bộ và link đúng; thử mũi tên ở hai cạnh, rê chuột không phóng ảnh và tạm dừng tự chuyển, focus/pause, vòng 3 → 1 và màn hình hẹp. Kiểm tra qua terminal không thay cho xác minh chuyển động thực tế trên trình duyệt.

Ảnh slide so sánh: [Curtis Adams — Front Load Washing Machine Beside White Window Blinds, Pexels](https://www.pexels.com/photo/front-load-washing-machine-beside-white-window-blinds-3935334/), theo [Pexels License](https://www.pexels.com/license/). Trang nguồn ghi nhận chụp ngày 10/03/2020 bằng Nikon D5600. Bản JPEG 2400 × 1600 lưu tại `client/public/homecare-compare-hero.jpg` để không phụ thuộc đường dẫn ảnh bên ngoài khi chạy. Ảnh dùng làm bối cảnh giới thiệu, không đại diện cho một SKU trong catalog; không chèn thông số hay so sánh hiệu năng của các thiết bị trong ảnh.

Ảnh slide Mùa lễ hội (`client/public/home/festive-hero.jpg`): [Michelle Davis — Cozy Christmas Living Room with Tree and Fireplace, Pexels](https://www.pexels.com/photo/cozy-christmas-living-room-with-tree-and-fireplace-35280357/), theo [Pexels License](https://www.pexels.com/license/). Ảnh chụp thật (Sony ILCE-7M3), tải về và lưu cục bộ nén ≤ 300 KB, không hotlink.
