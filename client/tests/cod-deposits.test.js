import test from 'node:test';
import assert from 'node:assert/strict';
import { mapDeposit } from '../src/services/order-service.js';
import { validateOrderTransition } from '../src/utils/order-state.js';

test('deposit response preserves server amounts and rejects incompatible totals', () => {
  const deposit = { required: true, amount: 23188000, remainingAmount: 92752000, status: 'pending' };
  assert.deepEqual(mapDeposit(deposit, 115940000), deposit);
  assert.throws(() => mapDeposit({ ...deposit, amount: 1 }, 115940000));
  assert.throws(() => mapDeposit({ ...deposit, status: 'made-up' }, 115940000));
  assert.equal(mapDeposit(null, 115940000), undefined);
});

test('unconfirmed deposit blocks fulfillment and still permits customer cancellation', () => {
  const order = { id: '1', customerId: '1', status: 'pending', payment: 'unpaid', method: 'COD', version: 1, history: [], deposit: { required: true, status: 'pending' } };
  const request = { actor: { id: '3', role: 'SALES' }, expectedVersion: 1, toStatus: 'confirmed' };
  assert.equal(validateOrderTransition(order, request).code, 'DEPOSIT_NOT_PAID');
  assert.equal(validateOrderTransition({ ...order, deposit: { required: true, status: 'paid' } }, request).ok, true);
  assert.equal(validateOrderTransition(order, { ...request, actor: { id: '1', role: 'CUSTOMER' }, toStatus: 'cancelled', reason: 'Hủy đơn kiểm thử' }).ok, true);
});
