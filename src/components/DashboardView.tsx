import React from 'react';
import type { LedgerEntry, LedgerStats, PersonSummary, VaultDocument } from '../types/vaultly';
import {
  computeMonthlySummary,
  computePeopleTotals,
  formatMoney,
  getMethodLabel,
  getTypeLabel,
  isEntryOut,
  todayIso,
} from '../utils/ledger';

interface DashboardViewProps {
  entries: LedgerEntry[];
  docs: VaultDocument[];
  stats: LedgerStats;
  peopleData: Record<string, PersonSummary>;
  onAddEntry: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  entries,
  docs,
  stats,
  peopleData,
  onAddEntry,
}) => {
  const { owedToYou, youOwe } = computePeopleTotals(peopleData);
  const currentMonth = todayIso().slice(0, 7);
  const monthSummary = computeMonthlySummary(entries, currentMonth);
  const monthMax = Math.max(monthSummary.moneyIn, monthSummary.moneyOut, 1);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#edf0f7] rounded-2xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
            Account balance
          </div>
          <div
            className={`text-2xl font-extrabold mt-2 tabular-nums ${
              stats.balance < 0
                ? 'text-[#d92d20]'
                : stats.balance > 0
                  ? 'text-[#079455]'
                  : 'text-[#101828]'
            }`}
          >
            {formatMoney(stats.balance)}
          </div>
          <div className="text-xs text-[#667085] mt-1.5">Credits − debits − charges</div>
        </div>

        <div className="bg-white border border-[#edf0f7] rounded-2xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
            Money in (credits)
          </div>
          <div className="text-2xl font-extrabold mt-2 text-[#079455] tabular-nums">
            {formatMoney(stats.inTotal)}
          </div>
          <div className="text-xs text-[#667085] mt-1.5 tabular-nums">
            {stats.inCount} credit entries
          </div>
        </div>

        <div className="bg-white border border-[#edf0f7] rounded-2xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
            Money out (debits + charges)
          </div>
          <div className="text-2xl font-extrabold mt-2 text-[#d92d20] tabular-nums">
            {formatMoney(stats.outTotal)}
          </div>
          <div className="text-xs text-[#667085] mt-1.5 tabular-nums">
            {stats.outCount} debit/charge entries
          </div>
        </div>

        <div className="bg-white border border-[#edf0f7] rounded-2xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
            People
          </div>
          <div className="text-2xl font-extrabold mt-2 text-[#101828] tabular-nums">
            {Object.keys(peopleData).length}
          </div>
          <div className="text-xs text-[#667085] mt-1.5 tabular-nums truncate" title={`Owed ${formatMoney(owedToYou)} · You owe ${formatMoney(youOwe)} · ${docs.length} docs`}>
            Owed {formatMoney(owedToYou)} · Owe {formatMoney(youOwe)} · {docs.length} docs
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_0.7fr] gap-4 items-stretch">
        <div className="bg-white border border-[#edf0f7] rounded-2xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <h2 className="text-base font-bold text-[#101828] mb-3.5">Recent activity</h2>
          {entries.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#667085]">
              <p>No activity yet.</p>
              <button
                type="button"
                onClick={onAddEntry}
                className="mt-3 px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#4f46e5] hover:bg-[#4338ca] transition cursor-pointer"
              >
                Log First Entry
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#edf0f7]">
              {entries.slice(0, 6).map((entry) => {
                const out = isEntryOut(entry.type);
                return (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-4 py-3 first:pt-1 last:pb-1"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#101828] truncate">
                        {entry.description}
                      </div>
                      <div className="text-xs text-[#667085] mt-0.5 flex flex-wrap items-center gap-x-1.5">
                        <span className="tabular-nums">{entry.expense_date}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            entry.type === 'credit'
                              ? 'text-[#046c4e]'
                              : entry.type === 'charge'
                                ? 'text-[#a15c07]'
                                : 'text-[#b42318]'
                          }`}
                        >
                          {getTypeLabel(entry.type)}
                        </span>
                        {entry.person && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{entry.person}</span>
                          </>
                        )}
                        {entry.method && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{getMethodLabel(entry.method)}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div
                      className={`text-sm font-extrabold tabular-nums shrink-0 ${
                        out ? 'text-[#d92d20]' : 'text-[#079455]'
                      }`}
                    >
                      {out ? '-' : '+'}
                      {formatMoney(entry.amount)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#edf0f7] rounded-2xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-[#101828] mb-4">This month</h2>

            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs font-medium">
                  <span className="text-[#667085]">Money in</span>
                  <span className="font-bold text-[#079455] tabular-nums">
                    {formatMoney(monthSummary.moneyIn)}
                  </span>
                </div>
                <div className="h-2 bg-[#edf0f4] rounded-full overflow-hidden mt-2">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#12b76a] to-[#079455]"
                    style={{ width: `${(monthSummary.moneyIn / monthMax) * 100}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-medium">
                  <span className="text-[#667085]">Money out</span>
                  <span className="font-bold text-[#d92d20] tabular-nums">
                    {formatMoney(monthSummary.moneyOut)}
                  </span>
                </div>
                <div className="h-2 bg-[#edf0f4] rounded-full overflow-hidden mt-2">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#f97066] to-[#d92d20]"
                    style={{ width: `${(monthSummary.moneyOut / monthMax) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-between items-center text-sm pt-4 mt-6 border-t border-[#edf0f7]">
            <span className="text-[#667085] font-medium">Net this month</span>
            <span
              className={`font-extrabold tabular-nums ${
                monthSummary.net < 0 ? 'text-[#d92d20]' : 'text-[#079455]'
              }`}
            >
              {formatMoney(monthSummary.net)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
