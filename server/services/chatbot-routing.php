<?php
declare(strict_types=1);

require_once __DIR__ . '/chatbot-rules.php';

// Conservative routing: store facts and private requests never go to a general model.
function chatbotWebOnly(string $message): bool
{
    $text = chatbotNormalize($message);
    return preg_match('/\b(homecare|shop|cua hang|ben (ban|minh|em)|san pham|sku|ma hang|catalog|chinh sach|bao hanh|doi tra|tra hang|hoan tien|thanh toan|van chuyen|giao hang|lap dat|phi ship|mien phi|voucher|khuyen mai|giam gia|don hang|don cua|ma don|tai khoan|mat khau|otp|dia chi|so dien thoai|ton kho|con hang|het hang|gia ban|bao gia|mua|ban (co|nhung|gi)|tu lanh|may giat|may lanh|dieu hoa|noi com|bep|lo vi song|tivi|ti vi|may hut|may loc|quat|thiet bi)\b/u', $text) === 1
        || chatbotPrivateData($message);
}

// Order/SKU codes, emails and phone numbers never leave the server.
function chatbotPrivateData(string $message): bool
{
    return preg_match('/\b[A-Z]{2,}[-_]?[0-9]{3,}\b/i', $message) === 1
        || preg_match('/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:\+?84|0)[0-9 .-]{8,}/i', $message) === 1;
}

// Usage/care/troubleshooting questions go to the AI even when they name a product group; store facts do not.
function chatbotAdviceQuestion(string $message): bool
{
    $text = chatbotNormalize($message);
    return preg_match('/\b(cach|lam sao|the nao|tai sao|vi sao|la gi|ve sinh|bao duong|bi hong|bi loi|khong (lanh|vat|chay|vao dien)|dong tuyet|chay nuoc|keu to|mui hoi)\b/u', $text) === 1
        && preg_match('/\b(homecare|shop|cua hang|ben (ban|minh|em)|mua|gia|ton kho|con hang|het hang|khuyen mai)\b/u', $text) !== 1
        && !chatbotPolicyQuestion($message) && !chatbotPrivateData($message);
}

// Missing policy/account/order information must not turn into a recommendation or AI guess.
function chatbotPolicyQuestion(string $message): bool
{
    return preg_match('/\b(chinh sach|bao hanh|doi tra|tra hang|hoan tien|thanh toan|van chuyen|giao hang|lap dat|phi ship|voucher|don hang|don cua|ma don|tai khoan|mat khau|otp|dia chi|so dien thoai)\b/u', chatbotNormalize($message)) === 1;
}
