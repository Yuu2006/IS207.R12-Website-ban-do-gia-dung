<?php
declare(strict_types=1);

// Network-free routing/adapter regression: no shared DB and no real provider requests.
require_once __DIR__ . '/../utils/response.php';
final class ChatbotModel
{
    public array $faqs = [];
    public function activeBrands(): array { return [['id' => '1', 'name' => 'LG']]; }
    public function activeFaqs(): array { return $this->faqs; }
    public function activeCategoryBySlug(string $slug): ?array { return null; }
}
require_once __DIR__ . '/../services/chatbot-service.php';
$checks = 0;
function checkGemini(bool $condition, string $label): void {
    global $checks;
    if (!$condition) throw new RuntimeException($label);
    $checks++;
}
putenv('GEMINI_API_KEY=local-test-placeholder');
putenv('CHATBOT_GEMINI_ENABLED=true');
putenv('GEMINI_MODEL=gemini-flash-latest');
$calls = 0;
$gemini = new GeminiService(function ($model, $key, $payload) use (&$calls) {
    $calls++;
    checkGemini(count($payload['contents']) === 1 && count($payload['contents'][0]['parts']) === 1, 'only current question is sent');
    checkGemini(!str_contains(json_encode($payload), 'customerId'), 'no customer context');
    return ['status' => 200, 'body' => json_encode(['candidates' => [['finishReason' => 'STOP', 'content' => ['parts' => [['thought' => true, 'text' => 'private reasoning'], ['text' => 'Cầu vồng hình thành do ánh sáng khúc xạ.']]]]]])];
});
$model = new ChatbotModel();
$service = new ChatbotService($model, $gemini);
$answer = $service->reply(['message' => 'Tại sao có cầu vồng?']);
checkGemini($answer['intent'] === 'GENERAL' && $answer['aiGenerated'] && $calls === 1, 'general routes to Gemini');
checkGemini(!str_contains($answer['reply'], 'reasoning'), 'thoughts never rendered');
foreach (['Shop cho trả hàng mấy ngày?', 'Bảo hành máy giặt bao lâu?', 'Đơn của tôi tới đâu?', 'Tôi quên mật khẩu', 'Tư vấn máy giặt LG dưới 10 triệu', 'Shop có nồi chiên không dầu không?', 'Mã HC202612001', 'Email tôi là qa@example.test'] as $message) {
    $result = $service->reply(['message' => $message]);
    checkGemini($calls === 1 && $result['intent'] !== 'GENERAL', 'web/private request stays local: ' . $message);
}
$model->faqs = [['id' => 1, 'question' => 'Đổi trả?', 'answer' => 'Nội dung đã duyệt.', 'keywords' => 'đổi trả', 'updated_at' => '2026-12-20 00:00:00']];
$answer = $service->reply(['message' => 'Chính sách đổi trả máy giặt?']);
checkGemini($answer['reply'] === 'Nội dung đã duyệt.' && $calls === 1, 'policy FAQ wins over product slots');
$context = ['category' => 'may-giat', 'budgetMin' => null, 'budgetMax' => null, 'brandIds' => [], 'criteria' => [], 'roomAreaM2' => null];
$service->reply(['message' => 'Tại sao có cầu vồng?', 'context' => $context]);
checkGemini($calls === 2, 'general question after shopping still routes to AI');
$service->reply(['message' => 'dưới 10 triệu', 'context' => $context]);
checkGemini($calls === 2, 'budget follow-up stays local');
foreach ([['status' => 429, 'body' => 'secret'], ['status' => 200, 'body' => 'invalid'], ['status' => 200, 'body' => '{"promptFeedback":{"blockReason":"SAFETY"}}'], ['status' => 200, 'body' => '{"candidates":[{"finishReason":"MAX_TOKENS"}]}']] as $response) {
    $result = (new GeminiService(fn () => $response))->reply('Tại sao có cầu vồng?');
    checkGemini($result['state'] === 'UNAVAILABLE' && !str_contains($result['reply'], 'secret'), 'provider failures are sanitized');
}
checkGemini((new GeminiService(function () { throw new RuntimeException('secret'); }))->reply('hello')['state'] === 'UNAVAILABLE', 'transport exception handled');
// Scope: the model's refusal marker becomes a fixed reply; appliance how-to questions reach the AI, store facts do not.
$refusal = ['status' => 200, 'body' => json_encode(['candidates' => [['finishReason' => 'STOP', 'content' => ['parts' => [['text' => "OUT_OF_SCOPE\n"]]]]]])];
$off = (new ChatbotService($model, new GeminiService(fn () => $refusal)))->reply(['message' => 'Viết code Python giúp mình']);
checkGemini($off['state'] === 'OUT_OF_SCOPE' && !$off['aiGenerated'] && !str_contains($off['reply'], 'OUT_OF_SCOPE'), 'off-topic is refused');
$model->faqs = [];
foreach (['Cách vệ sinh máy giặt?', 'Tại sao tủ lạnh bị đóng tuyết?', 'Inverter là gì?'] as $message) {
    checkGemini($service->reply(['message' => $message])['intent'] === 'GENERAL', 'appliance advice reaches AI: ' . $message);
}
foreach (['Giá máy giặt thế nào?', 'Cách đổi trả tủ lạnh?', 'Máy giặt LG thế nào?'] as $message) {
    checkGemini($service->reply(['message' => $message])['intent'] !== 'GENERAL', 'store question stays local: ' . $message);
}
checkGemini($calls === 5, 'only advice questions called the provider');
$busy = [['status' => 503, 'body' => ''], $refusal];
$tries = 0;
$result = (new GeminiService(function () use ($busy, &$tries) { return $busy[$tries++]; }))->reply('hello');
checkGemini($result['state'] === 'OUT_OF_SCOPE' && $tries === 2, 'busy provider is retried once');
$calls = 2;
putenv('GEMINI_API_KEY=');
checkGemini($gemini->reply('hello')['state'] === 'UNAVAILABLE' && $calls === 2, 'missing key never calls provider');
putenv('GEMINI_API_KEY=local-test-placeholder'); putenv('CHATBOT_GEMINI_ENABLED=false');
checkGemini($gemini->reply('hello')['state'] === 'UNAVAILABLE' && $calls === 2, 'feature flag prevents calls');
echo "Gemini routing/adapter: {$checks} checks passed (stub transport, no network).\n";
