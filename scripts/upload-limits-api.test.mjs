import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from './api-test-client.mjs';

// Ngưỡng upload ảnh trên API thật: 5 MB nhận, quá 5 MB / quá upload_max_filesize (6 MB) / quá post_max_size (8 MB) đều 413 JSON "Ảnh tối đa 5 MB.".
const MB = 1024 * 1024;
const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), c => c.charCodeAt(0));
// Ảnh PNG hợp lệ đệm thêm byte 0 sau IEND; getimagesize chỉ đọc header nên vẫn là ảnh 1x1.
const image = size => { const bytes = new Uint8Array(size); bytes.set(png); return new Blob([bytes], { type: 'image/png' }); };
const upload = (admin, size) => { const form = new FormData(); form.append('type', 'products'); form.append('image', image(size), 'a.png'); return admin.request('/api/uploads/images', 'POST', form); };

test('upload ảnh: 5 MB nhận, 5 MB+1, 6 MB+1 và 9 MB trả 413 JSON', async () => {
  const admin = new Client();
  assert.equal((await admin.staff('ADMIN')).status, 200);
  assert.equal((await upload(admin, 5 * MB)).status, 201);
  for (const size of [5 * MB + 1, 6 * MB + 1, 9 * MB]) {
    // client.request đọc body bằng response.json(): cảnh báo PHP lọt vào body sẽ làm lệnh này ném lỗi.
    const response = await upload(admin, size);
    assert.equal(response.status, 413, `size ${size}`);
    assert.equal(response.json.message, 'Ảnh tối đa 5 MB.', `size ${size}`);
  }
});
