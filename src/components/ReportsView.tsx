import React from 'react';
import type { LedgerEntry } from '../types/vaultly';
import {
  computeMonthlyCashFlow,
  computeTopParties,
  computeTypeSummary,
  formatMoney,
} from '../utils/ledger';

interface ReportsViewProps {
  entries: LedgerEntry[];
}

export const ReportsView: React.FC<ReportsViewProps> = ({ entries }) => {
  const monthlyFlow = computeMonthlyCashFlow(entries, 6);
  const maxBar = Math.max(1, ...monthlyFlow.flatMap((m) => [m.moneyIn, m.moneyOut]));
  const typeSummary = computeTypeSummary(entries);
  const topParties = computeTopParties(entries, 8);
  const maxParty = Math.max(1, ...topParties.map((p) => p.total));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_0.7fr] gap-4 items-stretch">
        <div className="bg-white border border-[#edf0f7] rounded-2xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 className="text-base font-bold text-[#101828]">Monthly cash flow</h2>
              <div className="flex items-center gap-4 text-xs text-[#667085]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#12b76a]" aria-hidden="true" />
                  Money in
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#f04438]" aria-hidden="true" />
                  Money out
                </span>
              </div>
            </div>

            {monthlyFlow.length === 0 ? (
              <div className="h-[190px] grid place-items-center text-sm text-[#667085]">
                No data yet.
              </div>
            ) : (
              <div className="h-[200px] flex items-end gap-3 pt-4">
                {monthlyFlow.map((item) => (
                  <div key={item.month} className="flex-1 flex flex-col items-center gap-2">
                    <div className="flex items-end justify-center gap-1.5 h-[145px] w-full">
                      <div
                        title={`Money in: ${formatMoney(item.moneyIn)}`}
                        className="w-full max-w-[30px] rounded-t-md bg-[#12b76a] transition-all"
                        style={{ height: `${Math.max(8, (item.moneyIn / maxBar) * 140)}px` }}
                      />
                      <div
                        title={`Money out: ${formatMoney(item.moneyOut)}`}
                        className="w-full max-w-[30px] rounded-t-md bg-[#f04438] transition-all"
                        style={{ height: `${Math.max(8, (item.moneyOut / maxBar) * 140)}px` }}
                      />
                    </div>
                    <span className="text-[11px] font-medium text-[#667085] tabular-nums">
                      {item.month}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="bg-white border border-[#edf0f7] rounded-2xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <h2 className="text-base font-bold text-[#101828] mb-3.5">Type summary</h2>
          <div className="divide-y divide-[#edf0f7]">
            {[
              { label: 'Credit (money in)', amount: typeSummary.credits, tone: 'text-[#079455]' },
              { label: 'Debit (money out)', amount: typeSummary.debits, tone: 'text-[#d92d20]' },
              { label: 'Charge (fees)', amount: typeSummary.charges, tone: 'text-[#b54708]' },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between py-3 text-sm">
                <span className="text-[#667085]">{row.label}</span>
                <strong className={`tabular-nums ${row.tone}`}>{formatMoney(row.amount)}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#edf0f7] rounded-2xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <h2 className="text-base font-bold text-[#101828] mb-3.5">Top parties — money given to</h2>
        {topParties.length === 0 ? (
          <div className="py-8 text-center text-sm text-[#667085]">
            Add debit entries with a person name to see totals per person.
          </div>
        ) : (
          <div className="space-y-3.5">
            {topParties.map((party) => (
              <div key={party.person}>
                <div className="flex justify-between text-xs font-medium">
                  <span className="text-[#101828] font-semibold">{party.person}</span>
                  <strong className="text-[#d92d20] tabular-nums">
                    {formatMoney(party.total)}
                  </strong>
                </div>
                <div className="h-2 bg-[#edf0f4] rounded-full overflow-hidden mt-1.5">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#f97066] to-[#d92d20]"
                    style={{ width: `${(party.total / maxParty) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
