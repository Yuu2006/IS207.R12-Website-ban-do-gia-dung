<?php
declare(strict_types=1);

// Gửi email OTP qua SMTP (thuần PHP, không cần thư viện ngoài) với giao diện HTML đồng bộ HomeCare.

function mailConfig(): array
{
    $host = trim((string) (getenv('MAIL_HOST') ?: ''));
    $port = (int) (getenv('MAIL_PORT') ?: 587);
    $username = trim((string) (getenv('MAIL_USERNAME') ?: ''));
    // Google App Password thường được copy kèm khoảng trắng (vd: "abcd efgh ijkl mnop").
    $password = preg_replace('/\s+/', '', (string) (getenv('MAIL_PASSWORD') ?: ''));
    $fromAddress = trim((string) (getenv('MAIL_FROM_ADDRESS') ?: $username));
    $fromName = trim((string) (getenv('MAIL_FROM_NAME') ?: (getenv('STORE_NAME') ?: 'HomeCare')));
    $encryption = strtolower(trim((string) (getenv('MAIL_ENCRYPTION') ?: ($port === 465 ? 'ssl' : 'tls'))));

    return [
        'host' => $host,
        'port' => $port > 0 ? $port : 587,
        'username' => $username,
        'password' => $password,
        'fromAddress' => $fromAddress,
        'fromName' => $fromName !== '' ? $fromName : 'HomeCare',
        'encryption' => $encryption,
    ];
}

function isMailerConfigured(): bool
{
    $cfg = mailConfig();
    if ($cfg['host'] === '' || $cfg['fromAddress'] === '') return false;
    if ($cfg['username'] !== '' && $cfg['password'] === '') return false;
    return true;
}

// Tạo nội dung HTML email OTP tối giản, chuẩn email giao dịch (không icon, không khung màu rườm rà).
function buildOtpEmailHtml(string $recipientName, string $code, string $purpose = 'password_reset', int $expiresMinutes = 5): string
{
    $safeName = htmlspecialchars(trim($recipientName) !== '' ? $recipientName : 'bạn', ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $safeCode = htmlspecialchars($code, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $isEmailChange = $purpose === 'email_change';
    $heading = $isEmailChange ? 'Xác nhận thay đổi email' : 'Đặt lại mật khẩu';
    $intro = $isEmailChange
        ? 'Nhập mã xác nhận bên dưới để hoàn tất cập nhật email đăng nhập cho tài khoản HomeCare của bạn.'
        : 'Nhập mã xác nhận bên dưới để tiếp tục đặt lại mật khẩu cho tài khoản HomeCare của bạn.';
    $ignoreNote = $isEmailChange
        ? 'Nếu bạn không yêu cầu thay đổi email, hãy bỏ qua email này và không chia sẻ mã cho bất kỳ ai.'
        : 'Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này và không chia sẻ mã cho bất kỳ ai.';
    $year = date('Y');

    return <<<HTML
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{$heading} - HomeCare</title>
</head>
<body style="margin:0;padding:0;background-color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#111827;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#ffffff;">
    <tr>
      <td align="center" style="padding:36px 20px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:480px;text-align:left;">
          <tr>
            <td style="padding-bottom:20px;border-bottom:1px solid #e5e7eb;">
              <span style="font-size:17px;font-weight:700;color:#022448;letter-spacing:-0.02em;">HomeCare</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 0 8px;">
              <h1 style="margin:0;font-size:20px;font-weight:600;color:#111827;line-height:1.35;">{$heading}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 0 24px;font-size:14.5px;line-height:1.65;color:#4b5563;">
              Chào {$safeName},<br><br>{$intro}
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 12px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f8fafc;border:1px solid #e5e7eb;border-radius:8px;">
                <tr>
                  <td align="center" style="padding:20px 16px;">
                    <span style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:30px;font-weight:700;letter-spacing:8px;color:#022448;padding-left:8px;">{$safeCode}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 24px;font-size:13px;color:#6b7280;line-height:1.5;">
              Mã có hiệu lực trong <strong>{$expiresMinutes} phút</strong>.
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 28px;font-size:13px;color:#6b7280;line-height:1.6;">
              {$ignoreNote}
            </td>
          </tr>
          <tr>
            <td style="padding-top:18px;border-top:1px solid #e5e7eb;font-size:12px;color:#9ca3af;line-height:1.5;">
              © {$year} HomeCare · Đây là email tự động, vui lòng không trả lời.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
HTML;
}

function buildOtpEmailText(string $recipientName, string $code, string $purpose = 'password_reset', int $expiresMinutes = 5): string
{
    $name = trim($recipientName) !== '' ? $recipientName : 'Quý khách';
    $action = $purpose === 'email_change' ? 'xác minh địa chỉ email mới' : 'đặt lại mật khẩu';
    return "Xin chào {$name},\n\n"
        . "Mã xác nhận (OTP) để {$action} tài khoản HomeCare của bạn là: {$code}\n"
        . "Mã có hiệu lực trong {$expiresMinutes} phút.\n\n"
        . "Lưu ý bảo mật: Không chia sẻ mã này với bất kỳ ai. Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email này.\n\n"
        . "Trân trọng,\nHomeCare";
}

// Cảnh báo gửi tới email CŨ sau khi đổi email đăng nhập, để chủ tài khoản biết nếu bị đổi trộm. Không chứa mã xác nhận; email mới luôn đã che.
function buildEmailChangedNoticeHtml(string $recipientName, string $maskedNewEmail): string
{
    $safeName = htmlspecialchars(trim($recipientName) !== '' ? $recipientName : 'bạn', ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $safeNew = htmlspecialchars($maskedNewEmail, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $year = date('Y');
    return <<<HTML
<!DOCTYPE html>
<html lang="vi">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Email đăng nhập đã thay đổi - HomeCare</title></head>
<body style="margin:0;padding:0;background-color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="padding:36px 20px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:480px;text-align:left;">
      <tr><td style="padding-bottom:20px;border-bottom:1px solid #e5e7eb;"><span style="font-size:17px;font-weight:700;color:#022448;">HomeCare</span></td></tr>
      <tr><td style="padding:28px 0 8px;"><h1 style="margin:0;font-size:20px;font-weight:600;color:#111827;">Email đăng nhập đã thay đổi</h1></td></tr>
      <tr><td style="padding:8px 0 24px;font-size:14.5px;line-height:1.65;color:#4b5563;">Chào {$safeName},<br><br>Email đăng nhập tài khoản HomeCare của bạn vừa được đổi sang <strong>{$safeNew}</strong>. Email này không còn dùng để đăng nhập được nữa.</td></tr>
      <tr><td style="padding:0 0 28px;font-size:13px;color:#6b7280;line-height:1.6;"><strong>Nếu chính bạn đã thực hiện</strong>, không cần làm gì thêm. <strong>Nếu không phải bạn</strong>, hãy liên hệ cửa hàng ngay để được hỗ trợ khôi phục tài khoản và không chia sẻ mật khẩu cho bất kỳ ai.</td></tr>
      <tr><td style="padding-top:18px;border-top:1px solid #e5e7eb;font-size:12px;color:#9ca3af;line-height:1.5;">© {$year} HomeCare · Đây là email tự động, vui lòng không trả lời.</td></tr>
    </table>
  </td></tr></table>
</body>
</html>
HTML;
}

function buildEmailChangedNoticeText(string $recipientName, string $maskedNewEmail): string
{
    $name = trim($recipientName) !== '' ? $recipientName : 'Quý khách';
    return "Xin chào {$name},\n\n"
        . "Email đăng nhập tài khoản HomeCare của bạn vừa được đổi sang {$maskedNewEmail}. Email này không còn dùng để đăng nhập được nữa.\n\n"
        . "Nếu chính bạn đã thực hiện, không cần làm gì thêm. Nếu không phải bạn, hãy liên hệ cửa hàng ngay để được hỗ trợ khôi phục tài khoản.\n\n"
        . "Trân trọng,\nHomeCare";
}

function sendEmailChangedNotice(string $toOldEmail, string $recipientName, string $maskedNewEmail): void
{
    sendSmtpHtmlEmail($toOldEmail, '[HomeCare] Email đăng nhập của bạn đã được thay đổi', buildEmailChangedNoticeHtml($recipientName, $maskedNewEmail), buildEmailChangedNoticeText($recipientName, $maskedNewEmail));
}

function smtpReadResponse($socket): string
{
    $response = '';
    while (($line = fgets($socket, 515)) !== false) {
        $response .= $line;
        if (strlen($line) >= 4 && $line[3] === ' ') break;
    }
    return $response;
}

function smtpCommand($socket, string $command, array $expectedCodes): string
{
    fwrite($socket, $command . "\r\n");
    $response = smtpReadResponse($socket);
    $code = (int) substr($response, 0, 3);
    if (!in_array($code, $expectedCodes, true)) {
        throw new RuntimeException('SMTP error (HTTP-safe): unexpected code ' . $code);
    }
    return $response;
}

function sendSmtpHtmlEmail(string $toEmail, string $subject, string $htmlBody, string $textBody): void
{
    $cfg = mailConfig();
    if ($cfg['host'] === '' || $cfg['fromAddress'] === '') {
        throw new RuntimeException('SMTP chưa được cấu hình.');
    }

    $remote = ($cfg['encryption'] === 'ssl' ? 'ssl://' : 'tcp://') . $cfg['host'] . ':' . $cfg['port'];
    $context = stream_context_create([
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true,
            'allow_self_signed' => false,
        ],
    ]);
    $socket = @stream_socket_client($remote, $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $context);
    if (!$socket) {
        throw new RuntimeException("Không thể kết nối máy chủ SMTP ({$errno}).");
    }
    stream_set_timeout($socket, 15);

    try {
        $greeting = smtpReadResponse($socket);
        if ((int) substr($greeting, 0, 3) !== 220) {
            throw new RuntimeException('Máy chủ SMTP không phản hồi hợp lệ.');
        }

        $ehloHost = 'localhost';
        smtpCommand($socket, "EHLO {$ehloHost}", [250]);

        if ($cfg['encryption'] === 'tls') {
            smtpCommand($socket, 'STARTTLS', [220]);
            $crypto = @stream_socket_enable_crypto($socket, true, STREAM_CRYPTO_METHOD_TLS_CLIENT);
            if ($crypto !== true) {
                throw new RuntimeException('Không thể khởi tạo kết nối TLS tới SMTP.');
            }
            smtpCommand($socket, "EHLO {$ehloHost}", [250]);
        }

        if ($cfg['username'] !== '') {
            smtpCommand($socket, 'AUTH LOGIN', [334]);
            smtpCommand($socket, base64_encode($cfg['username']), [334]);
            smtpCommand($socket, base64_encode($cfg['password']), [235]);
        }

        smtpCommand($socket, 'MAIL FROM:<' . $cfg['fromAddress'] . '>', [250]);
        smtpCommand($socket, 'RCPT TO:<' . $toEmail . '>', [250, 251]);
        smtpCommand($socket, 'DATA', [354]);

        $boundary = 'hc_' . bin2hex(random_bytes(12));
        $encodedFromName = '=?UTF-8?B?' . base64_encode($cfg['fromName']) . '?=';
        $encodedSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
        $dateHeader = gmdate('D, d M Y H:i:s +0000');
        $messageId = '<' . bin2hex(random_bytes(12)) . '@homecare.local>';

        $headers = [
            "Date: {$dateHeader}",
            "Message-ID: {$messageId}",
            "From: {$encodedFromName} <{$cfg['fromAddress']}>",
            "To: <{$toEmail}>",
            "Subject: {$encodedSubject}",
            'MIME-Version: 1.0',
            "Content-Type: multipart/alternative; boundary=\"{$boundary}\"",
        ];

        $message = implode("\r\n", $headers) . "\r\n\r\n"
            . "--{$boundary}\r\n"
            . "Content-Type: text/plain; charset=UTF-8\r\n"
            . "Content-Transfer-Encoding: base64\r\n\r\n"
            . chunk_split(base64_encode($textBody)) . "\r\n"
            . "--{$boundary}\r\n"
            . "Content-Type: text/html; charset=UTF-8\r\n"
            . "Content-Transfer-Encoding: base64\r\n\r\n"
            . chunk_split(base64_encode($htmlBody)) . "\r\n"
            . "--{$boundary}--\r\n.";

        smtpCommand($socket, $message, [250]);
        @fwrite($socket, "QUIT\r\n");
    } finally {
        fclose($socket);
    }
}

function sendOtpEmail(string $toEmail, string $recipientName, string $code, string $purpose = 'password_reset', int $expiresMinutes = 5): void
{
    $subject = $purpose === 'email_change'
        ? "[HomeCare] Mã xác minh đổi email: {$code}"
        : "[HomeCare] Mã OTP đặt lại mật khẩu: {$code}";
    $html = buildOtpEmailHtml($recipientName, $code, $purpose, $expiresMinutes);
    $text = buildOtpEmailText($recipientName, $code, $purpose, $expiresMinutes);
    sendSmtpHtmlEmail($toEmail, $subject, $html, $text);
}

// Tạo HTML email gửi mật khẩu tạm khi quản trị viên cấp tài khoản nhân viên mới.
function buildStaffWelcomeEmailHtml(string $recipientName, string $email, string $roleLabel, string $tempPassword): string
{
    $safeName = htmlspecialchars(trim($recipientName) !== '' ? $recipientName : 'bạn', ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $safeEmail = htmlspecialchars($email, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $safeRole = htmlspecialchars($roleLabel, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $safePassword = htmlspecialchars($tempPassword, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $year = date('Y');

    return <<<HTML
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Tài khoản nhân viên HomeCare</title>
</head>
<body style="margin:0;padding:0;background-color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#111827;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#ffffff;">
    <tr>
      <td align="center" style="padding:36px 20px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:480px;text-align:left;">
          <tr>
            <td style="padding-bottom:20px;border-bottom:1px solid #e5e7eb;">
              <span style="font-size:17px;font-weight:700;color:#022448;letter-spacing:-0.02em;">HomeCare</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 0 8px;">
              <h1 style="margin:0;font-size:20px;font-weight:600;color:#111827;line-height:1.35;">Tài khoản nhân viên đã được tạo</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:8px 0 20px;font-size:14.5px;line-height:1.65;color:#4b5563;">
              Chào {$safeName},<br><br>Quản trị viên đã cấp tài khoản nội bộ với vai trò <strong>{$safeRole}</strong> cho bạn tại HomeCare. Vui lòng sử dụng thông tin đăng nhập tạm bên dưới:
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 18px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f8fafc;border:1px solid #e5e7eb;border-radius:8px;">
                <tr>
                  <td style="padding:16px 20px;font-size:14px;line-height:1.7;color:#374151;">
                    <div style="margin-bottom:8px;">Email đăng nhập: <strong style="color:#111827;">{$safeEmail}</strong></div>
                    <div>Mật khẩu tạm: <span style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:18px;font-weight:700;letter-spacing:1.5px;color:#022448;">{$safePassword}</span></div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 28px;font-size:13px;color:#6b7280;line-height:1.6;">
              Vì lý do bảo mật, vui lòng đăng nhập và vào mục <strong>Hồ sơ của tôi</strong> để đổi sang mật khẩu riêng ngay sau lần đăng nhập đầu tiên. Không chia sẻ mật khẩu này cho bất kỳ ai.
            </td>
          </tr>
          <tr>
            <td style="padding-top:18px;border-top:1px solid #e5e7eb;font-size:12px;color:#9ca3af;line-height:1.5;">
              © {$year} HomeCare · Đây là email tự động, vui lòng không trả lời.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
HTML;
}

function buildStaffWelcomeEmailText(string $recipientName, string $email, string $roleLabel, string $tempPassword): string
{
    $name = trim($recipientName) !== '' ? $recipientName : 'bạn';
    return "Xin chào {$name},\n\n"
        . "Quản trị viên đã cấp tài khoản nhân viên ({$roleLabel}) cho bạn tại HomeCare.\n\n"
        . "Email đăng nhập: {$email}\n"
        . "Mật khẩu tạm: {$tempPassword}\n\n"
        . "Vui lòng đăng nhập và vào mục Hồ sơ của tôi để đổi mật khẩu riêng ngay sau lần đăng nhập đầu tiên.\n\n"
        . "Trân trọng,\nHomeCare";
}

function sendStaffWelcomeEmail(string $toEmail, string $recipientName, string $roleLabel, string $tempPassword): void
{
    $subject = '[HomeCare] Thông tin đăng nhập tài khoản nhân viên';
    $html = buildStaffWelcomeEmailHtml($recipientName, $toEmail, $roleLabel, $tempPassword);
    $text = buildStaffWelcomeEmailText($recipientName, $toEmail, $roleLabel, $tempPassword);
    sendSmtpHtmlEmail($toEmail, $subject, $html, $text);
}
