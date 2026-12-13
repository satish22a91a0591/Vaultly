import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { PersonSummary } from '../types/vaultly';
import { computePeopleTotals, formatMoney } from '../utils/ledger';

interface PeopleViewProps {
  peopleData: Record<string, PersonSummary>;
  onSelectPerson: (person: string) => void;
  onAddPersonEntry: () => void;
  onClearAllPeople: () => void;
}

export const PeopleView: React.FC<PeopleViewProps> = ({
  peopleData,
  onSelectPerson,
  onAddPersonEntry,
  onClearAllPeople,
}) => {
  const rows = Object.entries(peopleData).sort(
    (a, b) =>
      b[1].given -
      b[1].received -
      b[1].charged -
      (a[1].given - a[1].received - a[1].charged)
  );
  const { owedToYou, youOwe } = computePeopleTotals(peopleData);

  return (
    <div className="bg-white border border-[#edf0f7] rounded-2xl p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-4">
          <h2 className="text-base font-bold text-[#101828]">People accounts</h2>
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold tabular-nums">
            <span className="text-[#046c4e]">
              Owed to you: <strong>{formatMoney(owedToYou)}</strong>
            </span>
            <span aria-hidden="true" className="text-[#d0d7e6]">
              ·
            </span>
            <span className="text-[#b42318]">
              You owe: <strong>{formatMoney(youOwe)}</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onAddPersonEntry}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-br from-[#6d6ff2] to-[#4f46e5] shadow-[0_6px_16px_-6px_rgba(79,70,229,0.5)] cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add person entry</span>
          </button>
          <button
            type="button"
            onClick={onClearAllPeople}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-[#d92d20] bg-white border border-[#e7ebf3] hover:bg-[#fdebea] hover:border-[#fecdca] transition cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear all</span>
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="py-10 text-center text-sm text-[#667085]">
          No people yet — add an entry with a person name in the Ledger page.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {rows.map(([name, summary]) => {
            const net = summary.given - summary.received - summary.charged;
            return (
              <button
                key={name}
                type="button"
                onClick={() => onSelectPerson(name)}
                className="text-left bg-white border border-[#edf0f7] rounded-2xl p-4 hover:-translate-y-0.5 hover:border-[#d9dff0] hover:shadow-[0_12px_30px_-18px_rgba(16,24,40,0.28)] transition cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[15px] font-bold text-[#101828] truncate">{name}</span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                      net > 0
                        ? 'bg-[#e7f8f1] text-[#046c4e]'
                        : net < 0
                          ? 'bg-[#fdebea] text-[#b42318]'
                          : 'bg-[#eef1f6] text-[#566072]'
                    }`}
                  >
                    {net > 0 ? 'Owes you' : net < 0 ? 'You owe' : 'Settled'}
                  </span>
                </div>

                <div
                  className={`text-xl font-extrabold mt-2.5 mb-1 tabular-nums ${
                    net > 0
                      ? 'text-[#079455]'
                      : net < 0
                        ? 'text-[#d92d20]'
                        : 'text-[#101828]'
                  }`}
                >
                  {formatMoney(Math.abs(net))}
                </div>

                <div className="text-xs text-[#667085] tabular-nums leading-relaxed">
                  Given {formatMoney(summary.given)} · Received {formatMoney(summary.received)}
                  {summary.charged > 0 ? ` · Charged ${formatMoney(summary.charged)}` : ''} ·{' '}
                  {summary.count} {summary.count === 1 ? 'entry' : 'entries'}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
