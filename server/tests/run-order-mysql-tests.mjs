import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';

// A brand-new loopback MySQL instance only. Never connect to the user's running DB service.
const php = process.env.PHP_BIN || 'php';
const mysqld = process.env.MYSQLD_BIN || 'mysqld';
const dockerMode = process.argv.includes('--docker');
const projectRoot = fileURLToPath(new URL('../../', import.meta.url));
const phpArgs = !dockerMode && process.env.PHP_EXTENSION_DIR ? ['-n', '-d', `extension_dir=${process.env.PHP_EXTENSION_DIR}`, '-d', 'extension=php_pdo_mysql.dll', '-d', 'extension=php_mbstring.dll'] : [];
let databaseContainer;
let phpContainer;
const suite = fileURLToPath(new URL('./order-mysql.test.php', import.meta.url));
const tcoSuite = fileURLToPath(new URL('./tco-mysql.test.php', import.meta.url));
const careSuite = fileURLToPath(new URL('./care-mysql.test.php', import.meta.url));
const chatbotSuite = fileURLToPath(new URL('./chatbot-dashboard-mysql.test.php', import.meta.url));
const notificationSuite = fileURLToPath(new URL('./notification-mysql.test.php', import.meta.url));
const reminderJob = fileURLToPath(new URL('../scripts/send-reminders.php', import.meta.url));
const tempParent = await realpath(tmpdir());
const root = await mkdtemp(join(tempParent, 'homecare-order-mysql-'));
const portProbe = createServer();
portProbe.listen(0, '127.0.0.1');
await once(portProbe, 'listening');
const port = portProbe.address().port;
await new Promise(resolve => portProbe.close(resolve));
if (port === 3306) throw new Error('Refusing default MySQL port.');
const env = { ...process.env, ORDER_MYSQL_TEST: 'isolated', ORDER_STORAGE_MODE: 'mysql', DB_HOST: '127.0.0.1', DB_PORT: String(port), DB_NAME: 'homecare_order_test_' + Date.now(), DB_USER: 'root', DB_PASSWORD: '' };
const run = (binary, args, allowedFailure = false) => new Promise((resolve, reject) => {
  if (dockerMode && binary === php) {
    args = ['exec', phpContainer, 'php', ...args.map(arg => arg.startsWith(projectRoot) ? '/workspace/' + arg.slice(projectRoot.length).replaceAll('\\', '/') : arg)];
    binary = 'docker';
  }
  const child = spawn(binary, args, { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', data => { output += data; });
  child.stderr.on('data', data => { output += data; });
  child.on('error', reject);
  child.on('exit', code => code === 0 || allowedFailure ? resolve({ code, output }) : reject(new Error(output || `Process exited ${code}`)));
});
const call = (...args) => run(php, [...phpArgs, suite, ...args]);
const callTco = (...args) => run(php, [...phpArgs, tcoSuite, ...args]);
const callCare = (...args) => run(php, [...phpArgs, careSuite, ...args]);
const callChatbot = (...args) => run(php, [...phpArgs, chatbotSuite, ...args]);
const callNotification = (...args) => run(php, [...phpArgs, notificationSuite, ...args]);
let server;
let log = '';
try {
  console.log(`Isolated data directory: ${root}; port: ${port}`);
  if (dockerMode) {
    console.log('Building the project PHP image; creating private MySQL/PHP containers with no published ports.');
    await run('docker', ['build', '-t', 'homecare-week4-test:local', fileURLToPath(new URL('../', import.meta.url))]);
    databaseContainer = (await run('docker', ['run', '-d', '-e', 'MYSQL_ALLOW_EMPTY_PASSWORD=yes', 'mysql:8.4', `--port=${port}`, '--mysqlx=OFF', '--innodb-buffer-pool-size=64M'])).output.trim();
    phpContainer = (await run('docker', ['run', '-d', '--network', `container:${databaseContainer}`, ...['ORDER_MYSQL_TEST', 'ORDER_STORAGE_MODE', 'DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'].flatMap(key => ['-e', `${key}=${env[key]}`]), '--mount', `type=bind,source=${projectRoot},target=/workspace,readonly`, 'homecare-week4-test:local', 'sleep', 'infinity'])).output.trim();
  } else {
  console.log((await run(mysqld, ['--version'])).output.trim());
  await run(mysqld, ['--no-defaults', '--initialize-insecure', `--datadir=${join(root, 'data')}`, '--console']);
  server = spawn(mysqld, ['--no-defaults', `--datadir=${join(root, 'data')}`, '--bind-address=127.0.0.1', `--port=${port}`, '--mysqlx=OFF', '--innodb-buffer-pool-size=64M', '--console'], { env, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  server.on('error', error => { log += error.message; });
  server.stderr.on('data', data => { log = (log + data).slice(-12000); });
  }
  let ready = false;
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (server && server.exitCode !== null) throw new Error(log);
    const ping = await run(php, [...phpArgs, suite, 'ping'], true);
    if (ping.code === 0) { ready = true; break; }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error(`MySQL did not become ready: ${log}`);
  for (const file of ['tco-service.test.php', 'chatbot-rules.test.php', 'room-fit-evaluate.test.php', 'db-setup.test.php', 'notification-audit.test.php', 'admin-user-management-test.php', 'return-refund-amount.test.php', 'cod-deposit-policy.test.php']) {
    console.log((await run(php, [...phpArgs, fileURLToPath(new URL(file, import.meta.url))])).output.trim());
  }
  console.log((await call('init')).output.trim());
  console.log((await callTco('init')).output.trim());
  console.log((await callCare('init')).output.trim());
  console.log((await call('apply-shared-migrations')).output.trim());
  if (!process.argv.includes('--cod-deposits-only')) {
  console.log((await call('test')).output.trim());
  console.log((await callTco('test')).output.trim());
  console.log((await callCare('test')).output.trim());
  // Two independent PHP/PDO processes contend for the same last SKU.
  const prepared = JSON.parse((await call('prepare-race')).output);
  const checkoutRace = await Promise.all(prepared.map(input => call('runtime-checkout-worker', JSON.stringify(input))));
  const outcomes = checkoutRace.map(result => JSON.parse(result.output));
  if (outcomes.filter(result => result.ok).length !== 1 || outcomes.filter(result => result.code === 'OUT_OF_STOCK').length !== 1) throw new Error(`Oversell race failed: ${JSON.stringify(outcomes)}`);
  console.log((await call('verify-race')).output.trim());
  const raceOrder = JSON.parse((await call('prepare-status-race')).output);
  const statusRace = await Promise.all(['first', 'second'].map(key => call('status-worker', JSON.stringify({ ...raceOrder, key }))));
  const transitions = statusRace.map(result => JSON.parse(result.output));
  if (transitions.filter(result => result.ok).length !== 1 || transitions.filter(result => result.code === 'ORDER_VERSION_CONFLICT').length !== 1) throw new Error(`Version race failed: ${JSON.stringify(transitions)}`);
  console.log((await call('verify-status-race')).output.trim());
  const same = { ...raceOrder, expectedVersion: 2, toStatus: 'preparing', key: 'identical' };
  const duplicateRace = await Promise.all([call('status-worker', JSON.stringify(same)), call('status-worker', JSON.stringify(same))]);
  const replay = duplicateRace.map(result => JSON.parse(result.output));
  if (!replay.every(result => result.ok)) throw new Error('Concurrent identical key did not succeed.');
  assert.deepEqual(replay[0], replay[1], 'Concurrent identical key must replay the same JSON values.');
  console.log((await call('verify-replay-race')).output.trim());
  const cancel = JSON.parse((await call('prepare-cancel-race')).output);
  const cancelRace = await Promise.all(['cancel', 'shipping'].map(action => call('cancel-worker', JSON.stringify({ ...cancel, action }))));
  const cancelled = cancelRace.map(result => JSON.parse(result.output));
  if (cancelled.filter(result => result.ok).length !== 1 || cancelled.filter(result => result.code === 'ORDER_VERSION_CONFLICT').length !== 1) throw new Error(`Cancel/shipping race failed: ${JSON.stringify(cancelled)}`);
  console.log((await call('verify-cancel-race', JSON.stringify(cancel))).output.trim());
  // Two independent requests with the same checkout key must replay one committed order.
  const duplicateInput = JSON.parse((await call('prepare-idempotency-race')).output);
  const duplicateSubmit = await Promise.all([call('runtime-checkout-worker', JSON.stringify(duplicateInput)), call('runtime-checkout-worker', JSON.stringify(duplicateInput))]);
  const duplicateResults = duplicateSubmit.map(result => JSON.parse(result.output));
  if (!duplicateResults.every(result => result.ok)) throw new Error(`Concurrent duplicate checkout failed: ${JSON.stringify(duplicateResults)}`);
  assert.deepEqual(duplicateResults[0], duplicateResults[1], 'Concurrent duplicate checkout must replay one identical response.');
  console.log((await call('verify-idempotency-race', JSON.stringify(duplicateInput))).output.trim());
  // Two authenticated customer requests complete the same maintenance cycle concurrently.
  const careTask = JSON.parse((await callCare('prepare-race')).output);
  const careRace = await Promise.all([callCare('care-complete-worker', JSON.stringify(careTask)), callCare('care-complete-worker', JSON.stringify(careTask))]);
  const careOutcomes = careRace.map(result => JSON.parse(result.output));
  if (!careOutcomes.every(result => result.ok)) throw new Error(`Care completion race failed: ${JSON.stringify(careOutcomes)}`);
  console.log((await callCare('verify-race', JSON.stringify(careTask))).output.trim());
  console.log((await run(php, [...phpArgs, fileURLToPath(new URL('./payment-mysql.test.php', import.meta.url))])).output.trim());
  const paymentSuite = fileURLToPath(new URL('./payment-mysql.test.php', import.meta.url));
  const paymentCall = (...args) => run(php, [...phpArgs, paymentSuite, ...args]);
  for (const sameKey of [false, true]) {
    const refundOrder = JSON.parse((await paymentCall('prepare-refund-race')).output);
    const refundRace = await Promise.all(['first', 'second'].map(key => paymentCall('refund-worker', JSON.stringify({ ...refundOrder, key: `refund-race-${refundOrder.id}-${sameKey ? 'same' : key}` }))));
    const results = refundRace.map(result => JSON.parse(result.output));
    if (sameKey) { assert.ok(results.every(result => result.ok)); assert.deepEqual(results[0], results[1]); }
    else { assert.equal(results.filter(result => result.ok).length, 1); assert.equal(results.filter(result => result.code === 'ORDER_VERSION_CONFLICT').length, 1); }
    console.log((await paymentCall('verify-refund-race', JSON.stringify(refundOrder))).output.trim());
  }
  const expireFixture = JSON.parse((await paymentCall('prepare-expire-cli')).output);
  const expireScript = fileURLToPath(new URL('../scripts/expire-payments.php', import.meta.url));
  const firstExpire = await run(php, [...phpArgs, expireScript]);
  const secondExpire = await run(php, [...phpArgs, expireScript]);
  console.log(firstExpire.output.trim());
  console.log(secondExpire.output.trim());
  assert.match(firstExpire.output, /Expired orders: 1/);
  assert.match(secondExpire.output, /Expired orders: 0/);
  console.log((await paymentCall('verify-expire-cli', JSON.stringify(expireFixture))).output.trim());
  // Runs last: its order fixtures would change the order suites' exact row counts.
  console.log((await callChatbot('init')).output.trim());
  console.log((await callChatbot('test')).output.trim());
  const week4Suite = fileURLToPath(new URL('./week4-mysql.test.php', import.meta.url));
  const callWeek4 = (...args) => run(php, [...phpArgs, week4Suite, ...args]);
  console.log((await callWeek4('init')).output.trim());
  console.log((await callWeek4('test')).output.trim());
  for (const sameKey of [true, false]) {
    const input = JSON.parse((await callWeek4('prepare-race')).output);
    const results = (await Promise.all([input, { ...input, requestKey: sameKey ? input.requestKey : '19ba04ca-3ba8-4c1f-9550-a2ef783e45e4' }].map(payload => callWeek4('race-worker', JSON.stringify(payload))))).map(result => JSON.parse(result.output));
    if (sameKey) { assert.ok(results.every(result => result.ok)); assert.deepEqual(results[0], results[1]); }
    else { assert.equal(results.filter(result => result.ok).length, 1); assert.equal(results.filter(result => result.status === 409).length, 1); }
    console.log((await callWeek4('verify-race', JSON.stringify(input))).output.trim());
  }
  // Run notifications/audit after order/care/chat/week4 suites so their exact fixture counts stay stable.
  const notificationResult = await callNotification('test');
  console.log(notificationResult.output.trim());
  const fixtureMatch = notificationResult.output.match(/^REMINDER_FIXTURES=(.+)$/m);
  if (!fixtureMatch) throw new Error('Notification suite did not return reminder fixture identifiers.');
  const reminderFixtures = JSON.parse(fixtureMatch[1]);
  const firstReminderRun = await run(php, [...phpArgs, reminderJob]);
  console.log(firstReminderRun.output.trim());
  if (!/Care reminders created: [1-9][0-9]*/.test(firstReminderRun.output) || !/Warranty reminders created: [1-9][0-9]*/.test(firstReminderRun.output)) {
    throw new Error('Reminder CLI did not create both eligible fixture reminders.');
  }
  const repeatedReminderRun = await run(php, [...phpArgs, reminderJob]);
  console.log(repeatedReminderRun.output.trim());
  if (!/Care reminders created: 0/.test(repeatedReminderRun.output) || !/Warranty reminders created: 0/.test(repeatedReminderRun.output)) {
    throw new Error('Repeated reminder CLI run emitted duplicate notifications.');
  }
  console.log((await callNotification('verify-reminders', JSON.stringify(reminderFixtures))).output.trim());
  const reviewSuite = fileURLToPath(new URL('./review-mysql.test.php', import.meta.url));
  console.log((await run(php, [...phpArgs, reviewSuite])).output.trim());
  const rentalSuite = fileURLToPath(new URL('./rental-mysql.test.php', import.meta.url));
  const callRental = (...args) => run(php, [...phpArgs, rentalSuite, ...args]);
  console.log((await callRental('init')).output.trim());
  console.log((await callRental('test')).output.trim());
  const rentalRaceInputs = JSON.parse((await callRental('prepare-last-unit-race')).output);
  const rentalRaceResults = (await Promise.all(rentalRaceInputs.map(input => callRental('booking-race-worker', JSON.stringify(input))))).map(r => JSON.parse(r.output));
  assert.equal(rentalRaceResults.filter(r => r.ok).length, 1, `Expected 1 rental race winner, got ${JSON.stringify(rentalRaceResults)}`);
  assert.equal(rentalRaceResults.filter(r => !r.ok && r.status === 409 && r.code === 'NOT_AVAILABLE').length, 1, `Expected 1 NOT_AVAILABLE loser, got ${JSON.stringify(rentalRaceResults)}`);
  console.log((await callRental('verify-last-unit-race')).output.trim());
  }
  const depositSuite = fileURLToPath(new URL('./cod-deposits-mysql.test.php', import.meta.url));
  const depositCall = (...args) => run(php, [...phpArgs, depositSuite, ...args]);
  console.log((await depositCall('test')).output.trim());
  for (const kind of ['confirm', 'refund']) for (const sameKey of [true, false]) {
    const fixture = JSON.parse((await depositCall(`prepare-${kind}-race`)).output);
    const contenders = ['a', 'b'].map(suffix => ({ ...fixture, key: `deposit-${kind}-${fixture.id}-${sameKey ? 'same' : suffix}`, reference: `DEMO-RACE-${fixture.id}` }));
    const results = (await Promise.all(contenders.map(input => depositCall(`${kind}-worker`, JSON.stringify(input))))).map(value => JSON.parse(value.output));
    if (sameKey) { assert.ok(results.every(value => value.ok)); assert.deepEqual(results[0], results[1]); }
    else { assert.equal(results.filter(value => value.ok).length, 1); assert.equal(results.filter(value => value.code === 'ORDER_VERSION_CONFLICT').length, 1); }
    console.log((await depositCall(`verify-${kind}-race`, fixture.id)).output.trim());
  }
  console.log(process.argv.includes('--cod-deposits-only') ? 'PASS: isolated COD deposit integration and two-process races.' : 'PASS: isolated MySQL integration, payment ledger, care, chatbot/dashboard, week4, notification/audit, reviews, rentals and two-process races.');
} finally {
  // Remove only container IDs created by this invocation, including their own anonymous test volume.
  for (const container of [phpContainer, databaseContainer]) {
    if (container && /^[a-f0-9]{64}$/.test(container)) await run('docker', ['rm', '-fv', container], true);
  }
  if (server?.pid && server.exitCode === null) {
    const stopped = once(server, 'exit');
    try { await call('shutdown'); } catch { server.kill(); }
    await stopped;
  }
  // Delete ONLY this newly generated private directory, after stopping its own server.
  const resolved = await realpath(root);
  if (resolved !== root || dirname(resolved) !== tempParent || !basename(resolved).startsWith('homecare-order-mysql-')) throw new Error('Unsafe temporary cleanup target.');
  await rm(resolved, { recursive: true, force: false, maxRetries: 3, retryDelay: 100 });
  console.log('Test instance stopped; its generated test datadir removed. No shared DB was changed.');
}
