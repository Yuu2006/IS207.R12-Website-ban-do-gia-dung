# Gemini cho câu hỏi về thiết bị gia dụng

BOT-01..06 giữ catalog/FAQ; Gemini chỉ trả lời lời chào và câu hỏi chọn/dùng/vệ sinh/bảo dưỡng/sự cố đơn giản của đồ gia dụng.

Phạm vi: chủ đề khác trả `state=OUT_OF_SCOPE`, `aiGenerated=false` kèm câu từ chối cố định (model trả dấu `OUT_OF_SCOPE`, server thay bằng câu này). Câu hỏi cách dùng/sự cố có nhắc tủ lạnh, máy giặt, máy lạnh cũng đi Gemini (`chatbotAdviceQuestion`), trừ khi kèm ngân sách, hãng, diện tích hoặc hỏi giá, tồn, chính sách. Việc từ chối dựa vào model làm theo system instruction, không phải bộ lọc tuyệt đối.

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

REST: `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`, key qua `x-goog-api-key`, HTTPS xác minh chứng thư, không redirect; timeout 12 giây, tối đa 2048 output tokens (gồm cả phần suy luận của model)/64 KiB response, chỉ thử lại một lần khi Google trả 503. Không log prompt/key/provider error.

## Kiểm chứng và giới hạn

- `php server/tests/chatbot-gemini.test.php`: 39 checks, model DB giả + transport stub; không gọi mạng/DB.
- `php server/tests/chatbot-rules.test.php`: hồi quy 30 checks parser cũ; cần mbstring.
- Đã gọi Gemini thật ngày 21/12/2026: chào hỏi, cách dùng và câu ngoài phạm vi đúng kỳ vọng; model thỉnh thoảng trả 503 quá tải, khi đó chatbot báo AI chưa sẵn sàng.
- Phân loại keyword thiên về giữ câu hỏi ở web; kiến thức nhắc tên thiết bị có thể nhận yêu cầu làm rõ thay vì AI. Thông tin cá nhân viết tự do có thể lọt phân loại; đây không phải bộ lọc PII hoàn chỉnh.
- Không gửi lịch sử nên chưa có hội thoại AI nhiều lượt. Giới hạn phiên có thể bị vượt bằng đổi cookie; triển khai công khai cần quota/budget Google và giới hạn IP/gateway theo môi trường.

Giao thức: [generateContent](https://ai.google.dev/api/generate-content), [API keys](https://ai.google.dev/gemini-api/docs/api-key).
