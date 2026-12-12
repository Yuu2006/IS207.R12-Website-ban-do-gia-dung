import { spawn } from 'node:child_process';
import { mkdtemp, rm, realpath } from 'node:fs/promises';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Bảo hành/sửa chữa trên MySQL 8.4 cô lập: mạng riêng, DB riêng (không publish cổng MySQL), xóa sạch khi xong.
// Cần Docker. PHP_IMAGE mặc định là image build từ server/Dockerfile (homecare-week4-test:local, tự build nếu thiếu).
const projectRoot = fileURLToPath(new URL('../../', import.meta.url));
const phpImage = process.env.PHP_IMAGE || 'homecare-week4-test:local';
const stamp = Date.now();
const network = `war-net-${stamp}`;
const dbContainer = `war-db-${stamp}`;
const apiContainer = `war-api-${stamp}`;
const dbName = `homecare_order_test_${stamp}`;
const uploads = await mkdtemp(join(await realpath(tmpdir()), 'war-uploads-'));
const portProbe = createServer();
portProbe.listen(0, '127.0.0.1');
await once(portProbe, 'listening');
const apiPort = portProbe.address().port;
await new Promise(resolve => portProbe.close(resolve));

const docker = (args, { allowFailure = false } = {}) => new Promise((resolve, reject) => {
  const child = spawn('docker', args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', data => { output += data; });
  child.stderr.on('data', data => { output += data; });
  child.on('error', reject);
  child.on('exit', code => code === 0 || allowFailure ? resolve({ code, output }) : reject(new Error(output || `docker exited ${code}`)));
});
const env = { ORDER_MYSQL_TEST: 'isolated', ORDER_STORAGE_MODE: 'mysql', DB_HOST: dbContainer, DB_PORT: '3306', DB_NAME: dbName, DB_USER: 'root', DB_PASSWORD: '', CLIENT_URL: 'http://localhost:5173' };
const envArgs = Object.entries(env).flatMap(([key, value]) => ['-e', `${key}=${value}`]);
const mounts = ['--mount', `type=bind,source=${projectRoot},target=/workspace,readonly`];
const php = (...args) => docker(['run', '--rm', '--network', network, ...mounts, '-w', '/workspace', ...envArgs, phpImage, 'php', ...args]);
const report = result => console.log(result.output.trim());

try {
  if ((await docker(['image', 'inspect', phpImage], { allowFailure: true })).code !== 0) {
    console.log(`Đang build image ${phpImage} từ server/Dockerfile…`);
    await docker(['build', '-t', phpImage, fileURLToPath(new URL('../', import.meta.url))]);
  }
  await docker(['network', 'create', network]);
  await docker(['run', '-d', '--name', dbContainer, '--network', network, '-e', 'MYSQL_ALLOW_EMPTY_PASSWORD=yes', 'mysql:8.4', '--mysqlx=OFF', '--innodb-buffer-pool-size=128M', '--character-set-server=utf8mb4']);
  let ready = false;
  for (let attempt = 0; attempt < 120 && !ready; attempt += 1) {
    ready = (await docker(['exec', dbContainer, 'mysqladmin', 'ping', '--silent', '-h', '127.0.0.1', '--protocol=tcp'], { allowFailure: true })).code === 0;
    if (!ready) await new Promise(resolve => setTimeout(resolve, 1000));
  }
  if (!ready) throw new Error('MySQL kiểm thử không sẵn sàng.');
  await docker(['exec', dbContainer, 'mysql', '-uroot', '-e', `CREATE DATABASE ${dbName} CHARACTER SET utf8mb4`]);

  report(await php('server/tests/warranty-rules.test.php'));
  report(await php('server/tests/db-setup.test.php'));
  const migrate = await php('server/db/setup.php', 'migrate', `--database=${dbName}`);
  console.log(migrate.output.trim().split('\n').slice(-3).join('\n'));
  report(await php('server/db/setup.php', 'seed', `--database=${dbName}`));
  // Chạy lại phải không làm gì thêm (idempotent) và không còn migration chưa áp.
  const rerun = await php('server/db/setup.php', 'migrate', `--database=${dbName}`);
  if (!/Không có gì cần làm/.test(rerun.output)) throw new Error(`migrate chạy lại không idempotent: ${rerun.output}`);
  report(await php('server/tests/warranty-mysql.test.php'));

  // HTTP thật: php -S với index.php, thư mục uploads ghi được tách riêng khỏi cây repo.
  await docker(['run', '-d', '--name', apiContainer, '--network', network, '-p', `127.0.0.1:${apiPort}:8081`, ...mounts, '--mount', `type=bind,source=${uploads},target=/workspace/server/uploads`, '-w', '/workspace/server', ...envArgs, phpImage,
    'sh', '-c', 'mkdir -p uploads/repairs && php -S 0.0.0.0:8081 -t /workspace/server /workspace/server/index.php']);
  const baseUrl = `http://127.0.0.1:${apiPort}`;
  let up = false;
  for (let attempt = 0; attempt < 100 && !up; attempt += 1) {
    up = await fetch(baseUrl, { signal: AbortSignal.timeout(500) }).then(response => response.status > 0, () => false);
    if (!up) await new Promise(resolve => setTimeout(resolve, 200));
  }
  if (!up) throw new Error(`API kiểm thử không khởi động: ${(await docker(['logs', apiContainer], { allowFailure: true })).output}`);
  const http = await new Promise(resolve => {
    const child = spawn(process.execPath, [fileURLToPath(new URL('./warranty-api-http.test.mjs', import.meta.url))], { env: { ...process.env, BASE_URL: baseUrl }, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', data => { output += data; });
    child.stderr.on('data', data => { output += data; });
    child.on('exit', code => resolve({ code, output }));
  });
  console.log(http.output.trim());
  if (http.code !== 0) {
    console.log((await docker(['logs', '--tail', '30', apiContainer], { allowFailure: true })).output);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await docker(['rm', '-f', apiContainer, dbContainer], { allowFailure: true });
  await docker(['network', 'rm', network], { allowFailure: true });
  await rm(uploads, { recursive: true, force: true });
}
