import { adminButton, adminControl } from './adminStyles';
import { FiChevronDown, FiChevronUp, FiTrash2 } from 'react-icons/fi';
import type { ItemSortCriterion, ItemSortField } from '../utils/itemSorting';

interface Props {
  criteria: ItemSortCriterion[];
  options: ReadonlyArray<{ value: ItemSortField; label: string }>;
  onChange: (criteria: ItemSortCriterion[]) => void;
  checklist: boolean;
}

export default function ItemSortEditor({ criteria, options, onChange, checklist }: Props) {
  const available = options.filter(option => !criteria.some(criterion => criterion.field === option.value));
  const update = (index: number, patch: Partial<ItemSortCriterion>) =>
    onChange(criteria.map((criterion, i) => i === index ? { ...criterion, ...patch } : criterion));
  const move = (index: number, offset: number) => {
    const reordered = [...criteria];
    [reordered[index], reordered[index + offset]] = [reordered[index + offset], reordered[index]];
    onChange(reordered);
  };
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium">Ordinamento multiplo</legend>
      <p className="text-xs text-gray-600 dark:text-gray-400">I criteri vengono applicati dall’alto verso il basso. I valori mancanti sono sempre in fondo. ASC: crescente; DESC: decrescente.</p>
      <p className="text-xs text-gray-600 dark:text-gray-400">
        {checklist ? 'Prima gli item non completati, poi la priorità selezionata.' : 'Gli item con quantità zero restano in fondo.'}
      </p>
      {criteria.map((criterion, index) => {
        const selected = options.find(option => option.value === criterion.field);
        return (
          <div key={index} className="flex items-center rounded-xl border border-gray-300 p-1 dark:border-gray-600">
            <select aria-label={`Campo ordinamento ${index + 1}`} title={selected?.label ?? `Campo non disponibile (${criterion.field})`} value={criterion.field}
              onChange={event => {
                const option = options.find(entry => entry.value === event.target.value);
                if (option) update(index, { field: option.value });
              }} className={`${adminControl} min-w-0 flex-1 text-base md:text-sm`}>
              {!selected && <option value={criterion.field}>Campo non disponibile ({criterion.field})</option>}
              {options.filter(option => option.value === criterion.field || !criteria.some(other => other.field === option.value))
                .map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <select aria-label={`Direzione ordinamento ${index + 1}`} title="ASC: crescente; DESC: decrescente" value={criterion.direction}
              onChange={event => update(index, { direction: event.target.value === 'desc' ? 'desc' : 'asc' })}
              className="h-11 w-17 shrink-0 rounded-xl border border-gray-300 bg-white px-1 text-base text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-gray-600 dark:bg-gray-800 dark:text-white md:text-sm">
              <option value="asc" aria-label="Crescente">ASC</option><option value="desc" aria-label="Decrescente">DESC</option>
            </select>
            <button type="button" className="inline-flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-gray-800 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-100 dark:hover:bg-gray-800" disabled={index === 0}
              aria-label={`Sposta criterio ${index + 1} in alto`} title="Sposta in alto" onClick={() => move(index, -1)}><FiChevronUp aria-hidden="true" /></button>
            <button type="button" className="inline-flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-gray-800 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50 dark:text-gray-100 dark:hover:bg-gray-800" disabled={index === criteria.length - 1}
              aria-label={`Sposta criterio ${index + 1} in basso`} title="Sposta in basso" onClick={() => move(index, 1)}><FiChevronDown aria-hidden="true" /></button>
            <button type="button" className="inline-flex h-11 w-9 shrink-0 items-center justify-center rounded-xl border border-red-300 text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950" disabled={criteria.length === 1}
              aria-label={`Rimuovi criterio ${index + 1}`} title="Rimuovi criterio" onClick={() => onChange(criteria.filter((_, i) => i !== index))}><FiTrash2 aria-hidden="true" /></button>
          </div>
        );
      })}
      {criteria.length >= 50 && <p className="text-xs text-gray-600 dark:text-gray-400">Sono consentiti al massimo 50 criteri.</p>}
      <button type="button" className={adminButton.secondary} disabled={!available.length || criteria.length >= 50}
        onClick={() => onChange([...criteria, { field: available[0].value, direction: 'asc' }])}>
        Aggiungi criterio
      </button>
    </fieldset>
  );
}
