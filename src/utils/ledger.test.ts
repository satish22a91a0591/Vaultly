import test from 'node:test';
import assert from 'node:assert/strict';
import type { LedgerEntry } from '../types/vaultly';
import {
  buildEntryRows,
  cleanDocumentName,
  computeAccountBalances,
  computeMonthlyCashFlow,
  computePeopleData,
  computePeopleTotals,
  computePersonBalances,
  computeStats,
  computeTopParties,
  formatMoney,
} from './ledger';

const baseEntries: LedgerEntry[] = [
  {
    id: 'e1',
    user_id: 'u1',
    description: 'Opening balance',
    amount: 10000,
    type: 'credit',
    method: 'bank transfer',
    person: null,
    expense_date: '2026-09-01',
    created_at: '2026-09-01T08:00:00Z',
  },
  {
    id: 'e2',
    user_id: 'u1',
    description: 'Money given to Aarav',
    amount: 2500,
    type: 'debit',
    method: 'cash',
    person: 'Aarav',
    expense_date: '2026-09-02',
    created_at: '2026-09-02T08:00:00Z',
  },
  {
    id: 'e3',
    user_id: 'u1',
    description: 'Money received from Aarav',
    amount: 500,
    type: 'credit',
    method: 'cash',
    person: 'Aarav',
    expense_date: '2026-09-03',
    created_at: '2026-09-03T08:00:00Z',
  },
];

test('formatMoney formats Indian numbering with rupee sign', () => {
  assert.equal(formatMoney(109192), '₹1,09,192.00');
});

test('cleanDocumentName strips leading UUID prefixes cleanly', () => {
  assert.equal(
    cleanDocumentName('488472c4-995b-443e-b79d-a1080c12a371-My_Details.png'),
    'My_Details.png'
  );
  assert.equal(cleanDocumentName('Passport.pdf'), 'Passport.pdf');
});

test('computeStats and computeAccountBalances track cash flow accurately', () => {
  const stats = computeStats(baseEntries);
  assert.equal(stats.inTotal, 10500);
  assert.equal(stats.outTotal, 2500);
  assert.equal(stats.balance, 8000);

  const balances = computeAccountBalances(baseEntries);
  assert.equal(balances['e1'], 10000);
  assert.equal(balances['e2'], 7500);
  assert.equal(balances['e3'], 8000);
});

test('person-to-person transfer does not alter personal balance but updates people balances', () => {
  const transferRows: LedgerEntry[] = [
    ...baseEntries,
    {
      id: 't1',
      user_id: 'u1',
      description: 'Transferred to Meera',
      amount: 950,
      type: 'debit',
      method: 'bank transfer',
      person: 'Aarav',
      expense_date: '2026-09-05',
      created_at: '2026-09-05T08:00:00Z',
      transfer_id: 'tid-1',
    },
    {
      id: 't2',
      user_id: 'u1',
      description: 'Transferred from Aarav',
      amount: 950,
      type: 'credit',
      method: 'bank transfer',
      person: 'Meera',
      expense_date: '2026-09-05',
      created_at: '2026-09-05T08:00:00Z',
      transfer_id: 'tid-1',
    },
    {
      id: 't3',
      user_id: 'u1',
      description: 'Transfer charge — Aarav → Meera',
      amount: 50,
      type: 'charge',
      method: 'bank transfer',
      person: 'Aarav',
      expense_date: '2026-09-05',
      created_at: '2026-09-05T08:00:00Z',
      transfer_id: 'tid-1',
    },
  ];

  const stats = computeStats(transferRows);
  assert.equal(stats.balance, 8000);

  const people = computePeopleData(transferRows);
  // Aarav: given 2500 - received (500 + 950) - charged 50 = 1000 owed to you
  assert.equal(people['Aarav'].given - people['Aarav'].received - people['Aarav'].charged, 1000);
  // Meera: given 950 -> 950 owed to you
  assert.equal(people['Meera'].given, 950);

  const totals = computePeopleTotals(people);
  assert.equal(totals.owedToYou, 1950);
  assert.equal(totals.youOwe, 0);

  const aaravBalances = computePersonBalances(
    transferRows.filter((e) => e.person === 'Aarav')
  );
  assert.equal(aaravBalances['t3'], 1000);
});

test('buildEntryRows uses generic My account label and validates transfer rules', () => {
  const result = buildEntryRows({
    userId: 'u1',
    formType: 'transfer',
    person: '',
    fromPerson: '',
    toPerson: 'Meera',
    amount: 1000,
    chargeTaken: true,
    chargeAmount: 50,
    method: 'cash',
    expenseDate: '2026-09-06',
    note: '',
    imagePath: null,
    transferId: 'tid-2',
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.rows.length, 3);
    assert.equal(result.rows[1].description, 'Transferred from My account');
    assert.equal(result.rows[1].description.includes('Satish'), false);
    assert.equal(result.rows[0].amount, 950);
    assert.equal(result.rows[2].amount, 50);
  }

  const badTransfer = buildEntryRows({
    userId: 'u1',
    formType: 'transfer',
    person: '',
    fromPerson: 'Aarav',
    toPerson: 'aarav',
    amount: 500,
    chargeTaken: false,
    chargeAmount: 0,
    method: 'cash',
    expenseDate: '2026-09-06',
    note: '',
    imagePath: null,
  });
  assert.equal(badTransfer.ok, false);
});

test('reports computeMonthlyCashFlow and computeTopParties aggregate accurately', () => {
  const flow = computeMonthlyCashFlow(baseEntries);
  assert.deepEqual(flow, [{ month: '2026-09', moneyIn: 10500, moneyOut: 2500 }]);

  const parties = computeTopParties(baseEntries);
  assert.deepEqual(parties, [{ person: 'Aarav', total: 2500 }]);
});
