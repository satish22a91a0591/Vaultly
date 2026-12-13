import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Eye, Image as ImageIcon, Search, Trash2 } from 'lucide-react';
import type {
  FormEntryType,
  LedgerEntry,
  PaymentMethod,
  PersonSummary,
} from '../types/vaultly';
import {
  buildEntryRows,
  computeAccountBalances,
  computePersonBalances,
  formatMoney,
  getAccountDelta,
  getMethodLabel,
  getMyTransferIds,
  getTypeLabel,
  isEntryOut,
  todayIso,
  type NewEntryPayload,
} from '../utils/ledger';

interface LedgerViewProps {
  userId: string;
  entries: LedgerEntry[];
  peopleData: Record<string, PersonSummary>;
  personFilter: string | null;
  acctFilter: boolean;
  focusPersonTrigger: number;
  onSetPersonFilter: (person: string | null) => void;
  onSetAcctFilter: (acctOnly: boolean) => void;
  onSaveEntries: (rows: NewEntryPayload[], attachment: File | null, nextPersonFilter: string | null) => Promise<boolean>;
  onDeleteEntry: (entry: LedgerEntry) => void;
  onViewImage: (path: string) => void;
}

export const LedgerView: React.FC<LedgerViewProps> = ({
  userId,
  entries,
  peopleData,
  personFilter,
  acctFilter,
  focusPersonTrigger,
  onSetPersonFilter,
  onSetAcctFilter,
  onSaveEntries,
  onDeleteEntry,
  onViewImage,
}) => {
  const [formType, setFormType] = useState<FormEntryType>('debit');
  const [person, setPerson] = useState('');
  const [fromPerson, setFromPerson] = useState('');
  const [toPerson, setToPerson] = useState('');
  const [amount, setAmount] = useState('');
  const [chargeTaken, setChargeTaken] = useState<'no' | 'yes'>('no');
  const [chargeAmount, setChargeAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [expenseDate, setExpenseDate] = useState(todayIso);
  const [note, setNote] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const personInputRef = useRef<HTMLInputElement>(null);
  const fromInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusPersonTrigger > 0) {
      if (formType === 'transfer') {
        fromInputRef.current?.focus();
      } else {
        personInputRef.current?.focus();
      }
    }
  }, [focusPersonTrigger, formType]);

  const myTransferIds = useMemo(() => getMyTransferIds(entries), [entries]);
  const peopleNames = useMemo(() => Object.keys(peopleData), [peopleData]);

  const filteredEntries = useMemo(() => {
    let base = entries;
    if (acctFilter) {
      base = entries.filter((e) => getAccountDelta(e, myTransferIds) !== 0);
    } else if (personFilter) {
      base = entries.filter((e) => String(e.person || '').trim() === personFilter);
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (e) =>
        e.description.toLowerCase().includes(q) ||
        (e.person && e.person.toLowerCase().includes(q)) ||
        (e.method && e.method.toLowerCase().includes(q))
    );
  }, [entries, acctFilter, personFilter, myTransferIds, searchQuery]);

  const balanceMap = useMemo(() => {
    const base = acctFilter
      ? entries.filter((e) => getAccountDelta(e, myTransferIds) !== 0)
      : personFilter
        ? entries.filter((e) => String(e.person || '').trim() === personFilter)
        : entries;
    return personFilter ? computePersonBalances(base) : computeAccountBalances(base);
  }, [entries, acctFilter, personFilter, myTransferIds]);

  const personStats = personFilter ? peopleData[personFilter] : null;
  const personNet = personStats
    ? personStats.given - personStats.received - personStats.charged
    : 0;

  const isTransfer = formType === 'transfer';
  const hidePerson = isTransfer || formType === 'opening' || formType === 'withdraw';

  const handleTypeChange = (next: FormEntryType) => {
    setFormType(next);
    setFormError('');
    if (next !== 'transfer') {
      setChargeTaken('no');
      setChargeAmount('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const built = buildEntryRows({
      userId,
      formType,
      person,
      fromPerson,
      toPerson,
      amount: Number(amount),
      chargeTaken: chargeTaken === 'yes',
      chargeAmount: Number(chargeAmount),
      method,
      expenseDate,
      note,
      imagePath: null,
    });

    if (!built.ok) {
      setFormError(built.error);
      return;
    }

    const nextFilter =
      formType === 'transfer'
        ? fromPerson.trim() || toPerson.trim()
        : person.trim() || null;

    setSaving(true);
    const saved = await onSaveEntries(built.rows, attachment, nextFilter);
    setSaving(false);

    if (saved) {
      setPerson('');
      setFromPerson('');
      setToPerson('');
      setAmount('');
      setChargeTaken('no');
      setChargeAmount('');
      setNote('');
      setAttachment(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const resolveImagePath = (entry: LedgerEntry): string | null => {
    if (entry.image_path) return entry.image_path;
    if (personFilter && entry.transfer_id) {
      const sibling = entries.find(
        (x) => x.transfer_id === entry.transfer_id && Boolean(x.image_path)
      );
      return sibling?.image_path || null;
    }
    return null;
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#edf0f7] rounded-2xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <h2 className="text-base font-bold text-[#101828] mb-3.5">Add entry for a person</h2>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {!hidePerson && (
            <div className="md:col-span-2">
              <label
                htmlFor="ledger-person"
                className="block text-xs font-semibold text-[#475467] mb-1.5"
              >
                {formType === 'charge'
                  ? 'Person (optional)'
                  : formType === 'credit'
                    ? 'Person name — received from?'
                    : 'Person name — given to?'}
              </label>
              <input
                ref={personInputRef}
                id="ledger-person"
                list="vaultly-people-list"
                value={person}
                onChange={(e) => setPerson(e.target.value)}
                placeholder="Type a person's name (new or existing)"
                className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc] focus:ring-4 focus:ring-[#6366f1]/15"
              />
            </div>
          )}

          {isTransfer && (
            <>
              <div className="md:col-span-2">
                <label
                  htmlFor="ledger-from"
                  className="block text-xs font-semibold text-[#475467] mb-1.5"
                >
                  From account — whose account is paying? (leave empty for your balance)
                </label>
                <input
                  ref={fromInputRef}
                  id="ledger-from"
                  list="vaultly-people-list"
                  value={fromPerson}
                  onChange={(e) => setFromPerson(e.target.value)}
                  placeholder="Leave empty to pay from your balance"
                  className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc] focus:ring-4 focus:ring-[#6366f1]/15"
                />
              </div>
              <div className="md:col-span-2">
                <label
                  htmlFor="ledger-to"
                  className="block text-xs font-semibold text-[#475467] mb-1.5"
                >
                  To account — whose account receives the money?
                </label>
                <input
                  id="ledger-to"
                  list="vaultly-people-list"
                  value={toPerson}
                  onChange={(e) => setToPerson(e.target.value)}
                  placeholder="e.g. Meera"
                  className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc] focus:ring-4 focus:ring-[#6366f1]/15"
                />
              </div>
            </>
          )}

          <datalist id="vaultly-people-list">
            {peopleNames.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>

          <div className="md:col-span-2">
            <label
              htmlFor="ledger-type"
              className="block text-xs font-semibold text-[#475467] mb-1.5"
            >
              Entry type — is this money credited, debited or a charge?
            </label>
            <select
              id="ledger-type"
              value={formType}
              onChange={(e) => handleTypeChange(e.target.value as FormEntryType)}
              className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc] focus:ring-4 focus:ring-[#6366f1]/15"
            >
              <option value="opening">Deposit — add money to your balance (any source)</option>
              <option value="credit">Credit — money received from this person</option>
              <option value="debit">Debit — send money to this person (deducts from your balance)</option>
              <option value="withdraw">Withdraw — deduct money from your balance</option>
              <option value="charge">Charge — fee / penalty, money deducted</option>
              <option value="transfer">Transfer — pay from one account to another</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="ledger-amount"
              className="block text-xs font-semibold text-[#475467] mb-1.5"
            >
              Amount (₹)
            </label>
            <input
              id="ledger-amount"
              type="number"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] tabular-nums focus:outline-none focus:bg-white focus:border-[#a5b4fc] focus:ring-4 focus:ring-[#6366f1]/15"
            />
          </div>

          {isTransfer && (
            <div>
              <label
                htmlFor="ledger-charge-taken"
                className="block text-xs font-semibold text-[#475467] mb-1.5"
              >
                Was a charge taken on this transfer?
              </label>
              <select
                id="ledger-charge-taken"
                value={chargeTaken}
                onChange={(e) => setChargeTaken(e.target.value as 'no' | 'yes')}
                className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc] focus:ring-4 focus:ring-[#6366f1]/15"
              >
                <option value="no">No charge</option>
                <option value="yes">Yes — charge was taken</option>
              </select>
            </div>
          )}

          {isTransfer && chargeTaken === 'yes' && (
            <div>
              <label
                htmlFor="ledger-charge-amount"
                className="block text-xs font-semibold text-[#475467] mb-1.5"
              >
                Charge amount (₹) — deducted from total
              </label>
              <input
                id="ledger-charge-amount"
                type="number"
                step="0.01"
                min="0.01"
                value={chargeAmount}
                onChange={(e) => setChargeAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] tabular-nums focus:outline-none focus:bg-white focus:border-[#a5b4fc] focus:ring-4 focus:ring-[#6366f1]/15"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="ledger-method"
              className="block text-xs font-semibold text-[#475467] mb-1.5"
            >
              Method
            </label>
            <select
              id="ledger-method"
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc] focus:ring-4 focus:ring-[#6366f1]/15"
            >
              <option value="cash">Cash</option>
              <option value="cheque">Cheque</option>
              <option value="bank transfer">Bank transfer</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="ledger-date"
              className="block text-xs font-semibold text-[#475467] mb-1.5"
            >
              Date
            </label>
            <input
              id="ledger-date"
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] tabular-nums focus:outline-none focus:bg-white focus:border-[#a5b4fc] focus:ring-4 focus:ring-[#6366f1]/15"
            />
          </div>

          <div>
            <label
              htmlFor="ledger-note"
              className="block text-xs font-semibold text-[#475467] mb-1.5"
            >
              Note (optional)
            </label>
            <input
              id="ledger-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What was this for?"
              className="w-full px-3.5 py-2.5 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-sm text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc] focus:ring-4 focus:ring-[#6366f1]/15"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor="ledger-image"
              className="block text-xs font-semibold text-[#475467] mb-1.5"
            >
              Attach image (receipt / proof) — optional, encrypted in browser
            </label>
            <input
              ref={fileInputRef}
              id="ledger-image"
              type="file"
              accept="image/*"
              onChange={(e) => setAttachment(e.target.files?.[0] || null)}
              className="w-full px-3 py-2 bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-xs text-[#667085] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#eef2ff] file:text-[#4149c8] file:font-bold file:cursor-pointer"
            />
            {attachment && (
              <div className="text-xs text-[#667085] mt-1.5">Attached: {attachment.name}</div>
            )}
          </div>

          {formError && (
            <div role="alert" className="md:col-span-2 text-sm font-medium text-[#d92d20]">
              {formError}
            </div>
          )}

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-gradient-to-br from-[#6d6ff2] to-[#4f46e5] shadow-[0_8px_20px_-8px_rgba(79,70,229,0.55)] hover:shadow-[0_12px_26px_-8px_rgba(79,70,229,0.6)] transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {saving ? 'Saving…' : 'Save entry'}
            </button>
          </div>
        </form>
      </div>

      <div className="bg-white border border-[#edf0f7] rounded-2xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold text-[#101828]">
              {acctFilter
                ? 'Ledger — My account'
                : personFilter
                  ? `Ledger — ${personFilter}`
                  : 'Ledger account'}
            </h2>
            {personFilter && (
              <p className="text-xs text-[#667085] mt-0.5 tabular-nums">
                {personNet > 0
                  ? `Owes you ${formatMoney(personNet)}`
                  : personNet < 0
                    ? `You owe ${formatMoney(-personNet)}`
                    : 'Settled'}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter entries…"
                aria-label="Filter ledger entries"
                className="pl-8 pr-3 py-1.5 text-xs bg-[#f9fafc] border border-[#e5e9f2] rounded-xl text-[#101828] focus:outline-none focus:bg-white focus:border-[#a5b4fc]"
              />
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-[#f2f4f8] border border-[#e5e9f2] rounded-xl">
              <button
                type="button"
                onClick={() => {
                  onSetAcctFilter(false);
                  onSetPersonFilter(null);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  !acctFilter && !personFilter
                    ? 'bg-white text-[#101828] shadow-sm'
                    : 'text-[#667085] hover:text-[#101828]'
                }`}
              >
                All accounts
              </button>
              <button
                type="button"
                onClick={() => {
                  onSetAcctFilter(true);
                  onSetPersonFilter(null);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  acctFilter
                    ? 'bg-white text-[#101828] shadow-sm'
                    : 'text-[#667085] hover:text-[#101828]'
                }`}
              >
                My account only
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto border border-[#eef1f7] rounded-xl">
          <table className="w-full border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-[#e7ebf3] bg-[#fafbfe]">
                <th className="py-2.5 px-3 text-left text-[11px] font-bold uppercase tracking-wider text-[#667085]">
                  Date
                </th>
                <th className="py-2.5 px-3 text-left text-[11px] font-bold uppercase tracking-wider text-[#667085]">
                  Particulars
                </th>
                <th className="py-2.5 px-3 text-left text-[11px] font-bold uppercase tracking-wider text-[#667085]">
                  Person
                </th>
                <th className="py-2.5 px-3 text-left text-[11px] font-bold uppercase tracking-wider text-[#667085]">
                  Type
                </th>
                <th className="py-2.5 px-3 text-left text-[11px] font-bold uppercase tracking-wider text-[#667085]">
                  Method
                </th>
                <th className="py-2.5 px-3 text-right text-[11px] font-bold uppercase tracking-wider text-[#667085]">
                  Debit
                </th>
                <th className="py-2.5 px-3 text-right text-[11px] font-bold uppercase tracking-wider text-[#667085]">
                  Credit
                </th>
                <th className="py-2.5 px-3 text-right text-[11px] font-bold uppercase tracking-wider text-[#667085]">
                  Balance
                </th>
                <th className="py-2.5 px-3 text-right text-[11px] font-bold uppercase tracking-wider text-[#667085]">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f7]">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-sm text-[#667085]">
                    {acctFilter
                      ? 'No entries in your account yet.'
                      : personFilter
                        ? `No entries for ${personFilter} yet.`
                        : 'No entries match your filter.'}
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry) => {
                  const displayType =
                    personFilter && entry.transfer_id && entry.type !== 'charge'
                      ? entry.type === 'debit'
                        ? 'credit'
                        : 'debit'
                      : entry.type;
                  const out = isEntryOut(displayType);
                  const bal = balanceMap[entry.id] ?? 0;
                  const imagePath = resolveImagePath(entry);

                  return (
                    <tr key={entry.id} className="hover:bg-[#fafbff] transition-colors">
                      <td className="py-2.5 px-3 text-xs text-[#667085] tabular-nums whitespace-nowrap">
                        {entry.expense_date}
                      </td>
                      <td className="py-2.5 px-3 text-[13px] font-semibold text-[#101828]">
                        <div className="flex items-center gap-1.5">
                          <span>{entry.description}</span>
                          {entry.transfer_id && (
                            <span
                              title="Transfer between two accounts"
                              className="inline-flex items-center text-[#667085]"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </span>
                          )}
                          {imagePath && (
                            <button
                              type="button"
                              onClick={() => onViewImage(imagePath)}
                              aria-label={`View attachment for ${entry.description}`}
                              className="inline-flex items-center p-1 rounded-md border border-[#e7ebf3] text-[#4149c8] hover:bg-[#eef2ff] cursor-pointer"
                            >
                              <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[13px] text-[#101828] whitespace-nowrap">
                        {entry.person ? (
                          <button
                            type="button"
                            onClick={() => {
                              onSetAcctFilter(false);
                              onSetPersonFilter(entry.person);
                            }}
                            className="hover:text-[#4f46e5] hover:underline cursor-pointer font-medium"
                          >
                            {entry.person}
                          </button>
                        ) : (
                          <span className="text-[#667085]">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full font-bold ${
                            displayType === 'credit'
                              ? 'bg-[#e7f8f1] text-[#046c4e]'
                              : displayType === 'charge'
                                ? 'bg-[#fef4e6] text-[#a15c07]'
                                : 'bg-[#fdebea] text-[#b42318]'
                          }`}
                        >
                          {getTypeLabel(displayType)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[#667085] whitespace-nowrap">
                        {getMethodLabel(entry.method)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[13px] tabular-nums whitespace-nowrap">
                        {out ? formatMoney(entry.amount) : ''}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[13px] tabular-nums whitespace-nowrap">
                        {!out ? formatMoney(entry.amount) : ''}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right text-[13px] font-bold tabular-nums whitespace-nowrap ${
                          bal < 0
                            ? 'text-[#d92d20]'
                            : bal > 0
                              ? 'text-[#079455]'
                              : 'text-[#101828]'
                        }`}
                      >
                        {formatMoney(bal)}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {imagePath && (
                            <button
                              type="button"
                              onClick={() => onViewImage(imagePath)}
                              aria-label={`View receipt for ${entry.description}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#e7ebf3] text-xs font-semibold text-[#101828] hover:border-[#d5dcec] cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>View</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteEntry(entry)}
                            aria-label={`Delete ${entry.description}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#e7ebf3] text-xs font-semibold text-[#d92d20] hover:bg-[#fdebea] hover:border-[#fecdca] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
