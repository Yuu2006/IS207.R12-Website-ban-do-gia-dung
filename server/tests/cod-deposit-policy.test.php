<?php
declare(strict_types=1);
require_once __DIR__ . '/../utils/order-api.php';
use function HomeCare\OrderApi\codDepositPlan;
function ensureDeposit(bool $test): void { if (!$test) throw new RuntimeException('Deposit boundary mismatch'); }
ensureDeposit(codDepositPlan(99999999, 'COD') === null);
ensureDeposit(codDepositPlan(100000000, 'COD') === null);
ensureDeposit(codDepositPlan(100000001, 'COD')['amount'] === 20000001);
ensureDeposit(codDepositPlan(115940000, 'COD')['amount'] === 23188000);
ensureDeposit(codDepositPlan(115940000, 'COD')['remainingAmount'] === 92752000);
ensureDeposit(codDepositPlan(200000000, 'BANK_TRANSFER') === null);
ensureDeposit(codDepositPlan(200000000, 'VNPAY') === null);
ensureDeposit(codDepositPlan(999999999999, 'COD')['amount'] + codDepositPlan(999999999999, 'COD')['remainingAmount'] === 999999999999);
echo "PASS: strict COD threshold, integer 20% rounding, remaining balance, non-COD unchanged.\n";
