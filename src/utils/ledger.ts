import type {
  EntryType,
  LedgerEntry,
  LedgerStats,
  NewEntryInput,
  PersonSummary,
} from '../types/vaultly';

export function formatMoney(value: number): string {
  return (
    '₹' +
    Number(value || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function cleanDocumentName(name: string): string {
  const cleaned = String(name || '')
    .replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[-_ ]+/i, '')
    .trim();
  return cleaned || String(name || '');
}

export function isEntryOut(type: EntryType | string): boolean {
  return type !== 'credit';
}

export function getTypeLabel(type: EntryType | string): string {
  if (type === 'credit') return 'Credit';
  if (type === 'charge') return 'Charge';
  return 'Debit';
}

export function getMethodLabel(method: string | null | undefined): string {
  const normalized = String(method || '').toLowerCase();
  if (!normalized) return '—';
  if (normalized === 'bank transfer') return 'Bank transfer';
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

export function getMyTransferIds(entries: LedgerEntry[]): Set<string> {
  const ids = new Set<string>();
  for (const entry of entries) {
    if (entry.transfer_id && entry.type === 'debit' && !entry.person) {
      ids.add(entry.transfer_id);
    }
  }
  return ids;
}

export function getAccountDelta(entry: LedgerEntry, myTransferIds: Set<string>): number {
  const amount = Number(entry.amount);
  if (!entry.transfer_id) {
    return entry.type === 'credit' ? amount : -amount;
  }
  if (!myTransferIds.has(entry.transfer_id)) {
    return 0;
  }
  return entry.type === 'credit' ? 0 : -amount;
}

export function computeStats(entries: LedgerEntry[]): LedgerStats {
  let inTotal = 0;
  let outTotal = 0;
  let inCount = 0;
  let outCount = 0;
  const myTransfers = getMyTransferIds(entries);

  for (const entry of entries) {
    const delta = getAccountDelta(entry, myTransfers);
    if (delta > 0) {
      inTotal += delta;
      inCount++;
    } else if (delta < 0) {
      outTotal += -delta;
      outCount++;
    }
  }

  return {
    inTotal,
    outTotal,
    inCount,
    outCount,
    balance: inTotal - outTotal,
  };
}

function sortChronological(entries: LedgerEntry[]): LedgerEntry[] {
  return [...entries].sort((a, b) => {
    if (a.expense_date === b.expense_date) {
      return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0;
    }
    return a.expense_date < b.expense_date ? -1 : 1;
  });
}

export function computeAccountBalances(entries: LedgerEntry[]): Record<string, number> {
  const sorted = sortChronological(entries);
  const myTransfers = getMyTransferIds(entries);
  let balance = 0;
  const result: Record<string, number> = {};

  for (const entry of sorted) {
    balance += getAccountDelta(entry, myTransfers);
    result[entry.id] = balance;
  }

  return result;
}

export function computePersonBalances(entries: LedgerEntry[]): Record<string, number> {
  const sorted = sortChronological(entries);
  let balance = 0;
  const result: Record<string, number> = {};

  for (const entry of sorted) {
    let delta = entry.type === 'debit' ? Number(entry.amount) : -Number(entry.amount);
    if (entry.transfer_id && entry.type !== 'charge') {
      delta = -delta;
    }
    balance += delta;
    result[entry.id] = balance;
  }

  return result;
}

export function computePeopleData(entries: LedgerEntry[]): Record<string, PersonSummary> {
  const people: Record<string, PersonSummary> = {};

  for (const entry of entries) {
    if (!entry.person) continue;
    const key = String(entry.person).trim();
    if (!key) continue;

    if (!people[key]) {
      people[key] = { given: 0, received: 0, charged: 0, count: 0 };
    }
    people[key].count++;

    const effectiveType: EntryType = entry.transfer_id
      ? entry.type === 'debit'
        ? 'credit'
        : entry.type === 'credit'
          ? 'debit'
          : entry.type
      : entry.type;

    if (effectiveType === 'credit') {
      people[key].received += Number(entry.amount);
    } else if (effectiveType === 'charge') {
      people[key].charged += Number(entry.amount);
    } else {
      people[key].given += Number(entry.amount);
    }
  }

  return people;
}

export function computePeopleTotals(peopleData: Record<string, PersonSummary>): {
  owedToYou: number;
  youOwe: number;
} {
  let owedToYou = 0;
  let youOwe = 0;

  for (const summary of Object.values(peopleData)) {
    const net = summary.given - summary.received - summary.charged;
    if (net > 0) owedToYou += net;
    else youOwe += -net;
  }

  return { owedToYou, youOwe };
}

export function computeMonthlySummary(
  entries: LedgerEntry[],
  yearMonth: string
): { moneyIn: number; moneyOut: number; net: number } {
  let moneyIn = 0;
  let moneyOut = 0;
  const myTransfers = getMyTransferIds(entries);

  for (const entry of entries) {
    if (String(entry.expense_date).slice(0, 7) !== yearMonth) continue;
    const delta = getAccountDelta(entry, myTransfers);
    if (delta > 0) moneyIn += delta;
    else if (delta < 0) moneyOut += -delta;
  }

  return { moneyIn, moneyOut, net: moneyIn - moneyOut };
}

export function computeMonthlyCashFlow(
  entries: LedgerEntry[],
  limit = 6
): Array<{ month: string; moneyIn: number; moneyOut: number }> {
  const buckets: Record<string, { moneyIn: number; moneyOut: number }> = {};
  const myTransfers = getMyTransferIds(entries);

  for (const entry of entries) {
    const month = String(entry.expense_date).slice(0, 7);
    const delta = getAccountDelta(entry, myTransfers);
    if (!delta) continue;

    if (!buckets[month]) {
      buckets[month] = { moneyIn: 0, moneyOut: 0 };
    }
    if (delta > 0) buckets[month].moneyIn += delta;
    else buckets[month].moneyOut += -delta;
  }

  return Object.entries(buckets)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .slice(-limit)
    .map(([month, totals]) => ({ month, ...totals }));
}

export function computeTypeSummary(entries: LedgerEntry[]): {
  credits: number;
  debits: number;
  charges: number;
} {
  let credits = 0;
  let debits = 0;
  let charges = 0;
  const myTransfers = getMyTransferIds(entries);

  for (const entry of entries) {
    const delta = getAccountDelta(entry, myTransfers);
    if (delta > 0) {
      credits += delta;
    } else if (delta < 0) {
      if (entry.type === 'charge') charges += -delta;
      else debits += -delta;
    }
  }

  return { credits, debits, charges };
}

export function computeTopParties(
  entries: LedgerEntry[],
  limit = 8
): Array<{ person: string; total: number }> {
  const totals: Record<string, number> = {};

  for (const entry of entries) {
    if (entry.type === 'debit' && entry.person && !entry.transfer_id) {
      const key = String(entry.person).trim();
      if (key) {
        totals[key] = (totals[key] || 0) + Number(entry.amount);
      }
    }
  }

  return Object.entries(totals)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([person, total]) => ({ person, total }));
}

export type NewEntryPayload = Omit<LedgerEntry, 'id' | 'created_at'>;

export function buildEntryRows(
  input: NewEntryInput
): { ok: true; rows: NewEntryPayload[] } | { ok: false; error: string } {
  const person = input.person.trim();
  const from = input.fromPerson.trim();
  const to = input.toPerson.trim();
  const note = input.note.trim();
  const amount = Number(input.amount);
  const chargeAmount = Number(input.chargeAmount);
  const expenseDate = input.expenseDate || todayIso();

  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Enter an amount greater than zero.' };
  }

  if (input.formType === 'transfer') {
    if (!to) {
      return { ok: false, error: 'Enter the account the money is paid TO.' };
    }
    if (from && from.toLowerCase() === to.toLowerCase()) {
      return { ok: false, error: 'The from and to accounts must be different people.' };
    }
    if (input.chargeTaken) {
      if (!Number.isFinite(chargeAmount) || chargeAmount <= 0) {
        return { ok: false, error: 'Enter the charge amount taken, or select "No charge".' };
      }
      if (chargeAmount >= amount) {
        return { ok: false, error: 'The charge must be less than the total amount sent.' };
      }
    }

    const tid = input.transferId || crypto.randomUUID();
    const net = Number((amount - (input.chargeTaken ? chargeAmount : 0)).toFixed(2));
    const rows: NewEntryPayload[] = [];

    if (from) {
      rows.push({
        user_id: input.userId,
        description: note || `Transferred to ${to}`,
        amount: net,
        type: 'debit',
        method: input.method,
        person: from,
        expense_date: expenseDate,
        transfer_id: tid,
        image_path: input.imagePath,
      });
      rows.push({
        user_id: input.userId,
        description: note || `Transferred from ${from}`,
        amount: net,
        type: 'credit',
        method: input.method,
        person: to,
        expense_date: expenseDate,
        transfer_id: tid,
        image_path: null,
      });
      if (input.chargeTaken) {
        rows.push({
          user_id: input.userId,
          description: `Transfer charge — ${from} → ${to}`,
          amount: chargeAmount,
          type: 'charge',
          method: input.method,
          person: from,
          expense_date: expenseDate,
          transfer_id: tid,
          image_path: null,
        });
      }
    } else {
      rows.push({
        user_id: input.userId,
        description: note || `Transferred to ${to}`,
        amount: net,
        type: 'debit',
        method: input.method,
        person: null,
        expense_date: expenseDate,
        transfer_id: tid,
        image_path: input.imagePath,
      });
      rows.push({
        user_id: input.userId,
        description: note || 'Transferred from My account',
        amount: net,
        type: 'credit',
        method: input.method,
        person: to,
        expense_date: expenseDate,
        transfer_id: tid,
        image_path: null,
      });
      if (input.chargeTaken) {
        rows.push({
          user_id: input.userId,
          description: `Transfer charge — ${to}`,
          amount: chargeAmount,
          type: 'charge',
          method: input.method,
          person: null,
          expense_date: expenseDate,
          transfer_id: tid,
          image_path: null,
        });
      }
    }

    return { ok: true, rows };
  }

  if (
    input.formType !== 'charge' &&
    input.formType !== 'opening' &&
    input.formType !== 'withdraw' &&
    !person
  ) {
    return { ok: false, error: "Enter the person's name for credit and debit entries." };
  }

  const description =
    note ||
    (input.formType === 'opening'
      ? 'Opening balance'
      : input.formType === 'withdraw'
        ? 'Withdrawn from balance'
        : input.formType === 'credit'
          ? `Money received from ${person}`
          : input.formType === 'charge'
            ? 'Charge'
            : `Money given to ${person}`);

  const dbType: EntryType =
    input.formType === 'opening'
      ? 'credit'
      : input.formType === 'withdraw'
        ? 'debit'
        : input.formType;

  return {
    ok: true,
    rows: [
      {
        user_id: input.userId,
        description,
        amount,
        type: dbType,
        method: input.method,
        person: input.formType === 'withdraw' ? null : person || null,
        expense_date: expenseDate,
        image_path: input.imagePath,
        transfer_id: null,
      },
    ],
  };
}
