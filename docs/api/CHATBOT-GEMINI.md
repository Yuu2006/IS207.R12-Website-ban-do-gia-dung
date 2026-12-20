# Gemini cho câu hỏi kiến thức chung

Mở rộng theo yêu cầu người dùng: BOT-01..06 giữ catalog/FAQ, thêm Gemini cho câu hỏi ngoài dữ liệu cửa hàng.

## Cấu hình

Thêm vào `.env` gốc, không commit key:

```dotenv
CHATBOT_GEMINI_ENABLED=true
GEMINI_API_KEY=your_private_key
GEMINI_MODEL=gemini-flash-latest
```

Model có thể đổi theo quyền truy cập của project AI Studio. Dùng `false` để tắt. Chưa có key thì chatbot sản phẩm/FAQ vẫn chạy; câu hỏi chung nhận thông báo chưa sẵn sàng.

- Docker: sau khi thêm key, chạy `docker compose up -d --no-deps api` để API nhận environment mới; không reset DB/volume.
- PHP local: khởi động lại bằng `scripts/start-api.ps1`; script đọc ba biến và bật OpenSSL nếu có extension. Tự chạy `php -S` thì truyền biến môi trường tương ứng. Windows cần CA certificate hợp lệ; không tắt xác minh TLS.

## Source và luồng

`ChatbotWidget.jsx` → `POST /api/chatbot/messages` → `ChatbotService::reply()` → catalog/FAQ hoặc `GeminiService::reply()`. `chatbot-routing.php` giữ câu hỏi có dấu hiệu cửa hàng, chính sách, tài khoản, mã đơn, email/số điện thoại ở phía web. Chính sách/đơn hàng thiếu FAQ đã duyệt trả `UNKNOWN/NEEDS_CLARIFICATION`, không gọi Gemini. Brand/category/budget/criteria đã nhận diện vẫn qua bộ tư vấn cũ. FAQ active ưu tiên trước Gemini, kể cả câu có nhắc sản phẩm.

Nhánh chung chỉ gửi câu hỏi hiện tại; không gửi lịch sử, context sản phẩm, cookie, DB hoặc dữ liệu đơn. AI không có quyền thực hiện thao tác, không sinh thẻ sản phẩm. Widget render text bằng React và gắn nhãn “Gemini AI · Thông tin tham khảo”; không render HTML từ model. UI thông báo câu hỏi chung được gửi Google và nhắc không nhập thông tin cá nhân.

## API bổ sung

Giữ endpoint, quyền public, request `{message, context?}` và validation tối đa 500 ký tự. Câu hỏi chung trả HTTP 200 trong envelope cũ, bổ sung `source` và `aiGenerated`:

```json
{
  "intent": "GENERAL", "state": "ANSWERED", "source": "GEMINI", "aiGenerated": true,
  "reply": "Nội dung kiến thức chung…", "followUpQuestion": "",
  "context": {"category": null, "budgetMin": null, "budgetMax": null, "brandIds": [], "criteria": [], "roomAreaM2": null},
  "recommendations": [], "faq": null
}
```

Thiếu key, tắt tính năng, upstream timeout/401/429/5xx, JSON lỗi, câu trả lời bị chặn hoặc chưa hoàn tất: `UNAVAILABLE`, `aiGenerated=false`, báo rõ chưa sẵn sàng; không lộ raw error/key. Quá 10 lần/phút/phiên: `RATE_LIMITED`, không gửi provider. Đây là trạng thái chatbot trong HTTP 200; request sai vẫn trả 422.

REST: `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`, key qua `x-goog-api-key`, HTTPS xác minh chứng thư, không redirect; timeout 12 giây, tối đa 768 output tokens/64 KiB response, không retry tự động. Không log prompt/key/provider error.

## Kiểm chứng và giới hạn

- `php server/tests/chatbot-gemini.test.php`: 24 checks, model DB giả + transport stub; không gọi mạng/DB.
- `php server/tests/chatbot-rules.test.php`: hồi quy 30 checks parser cũ; cần mbstring.
- Chưa gọi Gemini thật vì chưa có API key. Cần smoke test sau khi thêm key.
- Phân loại keyword thiên về giữ câu hỏi ở web; kiến thức nhắc tên thiết bị có thể nhận yêu cầu làm rõ thay vì AI. Thông tin cá nhân viết tự do có thể lọt phân loại; đây không phải bộ lọc PII hoàn chỉnh.
- Không gửi lịch sử nên chưa có hội thoại AI nhiều lượt. Giới hạn phiên có thể bị vượt bằng đổi cookie; triển khai công khai cần quota/budget Google và giới hạn IP/gateway theo môi trường.

Giao thức: [generateContent](https://ai.google.dev/api/generate-content), [API keys](https://ai.google.dev/gemini-api/docs/api-key).
