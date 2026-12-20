import { test } from 'node:test';
import assert from 'node:assert/strict';
import { displayToIso, isoToDisplay } from '../src/utils/date-format.js';

test('ngày hiển thị dd/mm/yyyy, không đổi thứ tự sang mm/dd', () => {
  assert.equal(isoToDisplay('2026-12-20'), '20/12/2026');
  assert.equal(isoToDisplay('2026-12-20T09:30', true), '20/12/2026 09:30');
  assert.equal(isoToDisplay('2026-12-20T09:30', false), '20/12/2026');
  assert.equal(isoToDisplay(''), '');
  assert.equal(isoToDisplay(undefined), '');
});

test('chỉ nhận ngày dd/mm/yyyy thật; mm/dd bị từ chối', () => {
  assert.equal(displayToIso('20/12/2026'), '2026-12-20');
  assert.equal(displayToIso(' 01/02/2026 '), '2026-02-01');
  assert.equal(displayToIso('12/20/2026'), '');
  assert.equal(displayToIso('31/04/2026'), '');
  assert.equal(displayToIso('29/02/2027'), '');
  assert.equal(displayToIso('29/02/2028'), '2028-02-29');
  assert.equal(displayToIso('20/12/26'), '');
  assert.equal(displayToIso('20/1'), '');
  assert.equal(displayToIso(''), '');
});

test('ngày giờ dd/mm/yyyy HH:mm đổi qua lại đúng và từ chối giờ sai', () => {
  assert.equal(displayToIso('20/12/2026 09:30', true), '2026-12-20T09:30');
  assert.equal(displayToIso('20/12/2026 24:00', true), '');
  assert.equal(displayToIso('20/12/2026 09:60', true), '');
  assert.equal(displayToIso('20/12/2026 09:30', false), '');
  assert.equal(displayToIso('20/12/2026', true), '');
  assert.equal(isoToDisplay(displayToIso('05/03/2027 18:45', true), true), '05/03/2027 18:45');
  assert.equal(isoToDisplay(displayToIso('05/03/2027'), false), '05/03/2027');
});
