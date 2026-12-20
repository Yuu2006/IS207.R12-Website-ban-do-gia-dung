# Banner giới thiệu trang chủ

`client/src/components/home/HomeHero.jsx` quản lý dữ liệu slide, nội dung, link, timer và nút chuyển; `HomeHero.css` giữ hiệu ứng chuyển slide. `HomePage.jsx` mount trực tiếp component dưới thanh điều hướng. Banner tràn toàn chiều ngang trang, không có lề trên/hai bên hoặc bo góc. Ảnh nền và hai mũi tên nằm trong khung tràn chiều ngang; chữ, chấm và CTA nằm trong container nội dung để giữ căn lề với các phần phía dưới. Dùng chiều rộng 100% của phần trang thay vì 100vw để tránh tràn ngang do thanh cuộn. Banner cao tối thiểu 75svh (3/4 chiều cao vùng hiển thị ổn định, fallback 75vh), với sàn 460px trên máy tính và 500px trên điện thoại để nội dung không bị chật. Nội dung dài vẫn có thể làm khung cao thêm. Hiệu ứng chuyển slide giữ nguyên.

| Mục | Nút | Đường dẫn | Hình |
| --- | --- | --- | --- |
| Mùa lễ hội | Săn deal ngay | `/sale` | `/home/festive-hero.jpg` |
| Mua sắm cho tổ ấm | Mua ngay | `/products` | `/homecare-hero.jpg` |
| Linh hoạt theo nhu cầu | Thuê ngay | `/rentals` | `client/src/assets/login-kitchen.jpg` |
| Hiểu rõ trước khi chọn | So sánh ngay | `/compare` | `/homecare-compare-hero.jpg` |
| Không gian & FitCheck | Kiểm tra ngay | `/customer/decision-tools` | `/home/fitcheck.jpg` |

Mỗi slide có `id`, `src`, `alt`, `position`, `eyebrow`, `title`, `description`, `action`, `href` trong `HOME_HERO_SLIDES`. Nội dung và đích nút lấy cùng slide đang chọn. Slide so sánh dùng ảnh chụp thật, không dùng ảnh tạo sinh hoặc minh họa vector. Tải trước ảnh kế tiếp để hạn chế khung trống.

- Tự chuyển theo thứ tự chấm từ trái sang phải (1 → 2 → 3 → 4 → 5 → 1), mỗi slide đứng yên đủ 8 giây rồi chuyển ảnh sang trái; animation 850ms kết hợp translate và blur. Nút lùi đi ngược lại; các nút chọn được khóa trong thời gian chuyển để không chồng animation.
- Mũi tên nhỏ (vòng 28px, icon 16px) ở giữa hai cạnh, vùng bấm 44px. Góc dưới trái chỉ có năm chấm 6px, góc dưới phải là CTA riêng của slide. Không có biểu tượng Pause/Play trong cụm điều khiển.
- Rê chuột không chặn tự chuyển. Bấm mũi tên/chọn một slide khác sẽ chuyển ngay; sau khi hiệu ứng hoàn tất bắt đầu lại 8 giây đứng yên. Ảnh giữ nguyên kích thước, không zoom; nội dung thay đồng bộ với fade/blur nhẹ.
- Tạm dừng khi người dùng thao tác bàn phím/focus-visible trong banner hoặc tab bị ẩn; focus do bấm chuột không làm dừng trình chiếu vô thời hạn. Hỗ trợ phím mũi tên, năm chấm chọn và nút dừng tự chạy chỉ hiện khi focus bằng bàn phím. Timer được dọn khi unmount.
- `prefers-reduced-motion: reduce`: tắt tự chạy và blur/trượt; vẫn đổi ảnh thủ công tức thì.

Kiểm tra thủ công: chờ đủ 8 giây mỗi slide, kiểm thứ tự 1 → 2 → 3 → 4 → 5 → 1; bấm mũi tên giữa thời gian chờ và kiểm timer tính lại từ đầu. Lần lượt chọn năm chấm, kiểm tra tiêu đề/mô tả/nút đổi đồng bộ và link đúng; thử mũi tên ở hai cạnh, rê chuột không phóng ảnh và vẫn tự chuyển, focus/pause, vòng 5 → 1 và màn hình hẹp. Kiểm tra qua terminal không thay cho xác minh chuyển động thực tế trên trình duyệt.

Ảnh slide so sánh: [Curtis Adams — Front Load Washing Machine Beside White Window Blinds, Pexels](https://www.pexels.com/photo/front-load-washing-machine-beside-white-window-blinds-3935334/), theo [Pexels License](https://www.pexels.com/license/). Trang nguồn ghi nhận chụp ngày 10/03/2020 bằng Nikon D5600. Bản JPEG 2400 × 1600 lưu tại `client/public/homecare-compare-hero.jpg` để không phụ thuộc đường dẫn ảnh bên ngoài khi chạy. Ảnh dùng làm bối cảnh giới thiệu, không đại diện cho một SKU trong catalog; không chèn thông số hay so sánh hiệu năng của các thiết bị trong ảnh.

Ảnh slide Mùa lễ hội (`client/public/home/festive-hero.jpg`): [Michelle Davis — Cozy Christmas Living Room with Tree and Fireplace, Pexels](https://www.pexels.com/photo/cozy-christmas-living-room-with-tree-and-fireplace-35280357/), theo [Pexels License](https://www.pexels.com/license/). Ảnh chụp thật (Sony ILCE-7M3), tải về và lưu cục bộ nén ≤ 300 KB, không hotlink.

Chữ trong banner 75svh dùng cỡ riêng: tiêu đề desktop co giãn 56–72px, nhãn và mô tả 18–24px, chữ CTA 16–18px với nút tối thiểu 56px. Vùng chữ rộng tối đa 840px để tránh ngắt dòng quá vụn. Trên điện thoại, tiêu đề 32–42px, mô tả 16–18px, CTA 15px/nút tối thiểu 48px; giữ iCiel Gotham Medium cho nhãn/mô tả và Bold cho tiêu đề/nút. Mũi tên và chấm vẫn nhỏ theo thiết kế đã chốt.

Slide FitCheck nằm cuối, sau So sánh, dùng chung ảnh chụp thật `home/fitcheck.jpg` bản ngang 2400px với thẻ FitCheck trên trang chủ; nguồn Kathleen Austin Kuhn/Pexels được ghi tại [HOME-CATEGORY-PHOTOS.md](HOME-CATEGORY-PHOTOS.md). Nút mở `/customer/decision-tools`, tab Không gian & FitCheck mặc định. Khách chưa đăng nhập đi qua cơ chế đăng nhập hiện có và quay về đúng công cụ. Cả slide và thẻ FitCheck trên trang chủ dùng cùng đích này. Chu kỳ 8 giây, chuyển cảnh và cỡ chữ tự áp dụng cho cả năm slide.
