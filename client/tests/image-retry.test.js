import test from 'node:test';
import assert from 'node:assert/strict';
import { createImageErrorHandler, PLACEHOLDER_SRC } from '../src/utils/image-retry.js';

function fakeImage(src) {
  const attrs = { src };
  return { tagName: 'IMG', dataset: {}, getAttribute: key => attrs[key], setAttribute: (key, value) => { attrs[key] = value; } };
}
function fire(handler, target) {
  let stopped = false;
  handler({ target, stopPropagation: () => { stopped = true; } });
  return stopped;
}

test('first failure retries and hides the error from component fallbacks', () => {
  const retries = [];
  const handler = createImageErrorHandler(callback => retries.push(callback));
  const img = fakeImage('https://cdn.example/a.jpg');
  assert.equal(fire(handler, img), true);
  assert.equal(retries.length, 1);
  assert.equal(img.getAttribute('src'), 'https://cdn.example/a.jpg');
});

test('second failure lets component handlers run and shows the placeholder', () => {
  const handler = createImageErrorHandler(() => {});
  const img = fakeImage('https://cdn.example/a.jpg');
  fire(handler, img);
  assert.equal(fire(handler, img), false);
  assert.equal(img.getAttribute('src'), PLACEHOLDER_SRC);
});

test('a new src gets its own retry, and a stale retry does not overwrite it', () => {
  const retries = [];
  const handler = createImageErrorHandler(callback => retries.push(callback));
  const img = fakeImage('https://cdn.example/a.jpg');
  fire(handler, img);
  img.setAttribute('src', 'https://cdn.example/b.jpg');
  retries[0]();
  assert.equal(img.getAttribute('src'), 'https://cdn.example/b.jpg');
  assert.equal(fire(handler, img), true);
});

test('non-image targets and non-http sources are ignored', () => {
  const handler = createImageErrorHandler(() => assert.fail('must not schedule'));
  assert.equal(fire(handler, { tagName: 'VIDEO' }), false);
  assert.equal(fire(handler, fakeImage(PLACEHOLDER_SRC)), false);
});
