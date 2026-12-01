import { useId, type ReactNode } from 'react';
import { useI18n } from '../../i18n/I18nProvider';
import { StarRating } from './StarRating';

export const newEntrySubmitClass = 'w-full rounded-lg bg-amber-700 px-3 py-2 text-sm text-white hover:bg-amber-800 disabled:bg-gray-300';

export function NewEntrySection({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  const id = useId();
  return <section aria-labelledby={id} className="min-w-0 space-y-4 rounded-xl border border-gray-100 bg-white p-4 shadow-sm sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id={id} className="text-lg font-semibold">{title}</h2>
      {action}
    </div>
    {children}
  </section>;
}

export function SavedProductControls({ label, emptyLabel, value, options, onChange, save }: {
  label: string;
  emptyLabel: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  save?: { label: string; disabled?: boolean; onClick: () => void };
}) {
  const id = useId();
  return <div className={`grid min-w-0 items-end gap-2 ${save ? 'sm:grid-cols-[minmax(0,1fr)_auto]' : ''}`}>
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-gray-500">{label}</label>
      <select id={id} className="w-full min-w-0 rounded-lg border bg-white p-2 text-base"
        value={value} onChange={event => onChange(event.target.value)}>
        <option value="">{emptyLabel}</option>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
    {save && <button type="button" className="rounded-lg border bg-white px-3 py-2 text-sm hover:bg-gray-50 disabled:bg-gray-100"
      onClick={save.onClick} disabled={save.disabled}>{save.label}</button>}
  </div>;
}

export function NewEntryRating({ value, onChange, disabled }: {
  value: number; onChange: (value: number) => void; disabled?: boolean;
}) {
  const { t } = useI18n();
  const id = useId();
  return <div role="group" aria-labelledby={id}>
    <div id={id} className="mb-1 text-xs font-medium text-gray-500">{t('brew.field.rating')}</div>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <StarRating value={value} onChange={onChange} disabled={disabled} />
      <div className="text-sm tabular-nums text-gray-600">{value.toFixed(1)}</div>
    </div>
  </div>;
}
