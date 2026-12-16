import type { Item, MetadataDefinition } from '../types';

export type ItemSortField = 'name' | 'date' | 'quantity' | `metadata:${number}`;
export interface ItemSortCriterion {
  field: ItemSortField;
  direction: 'asc' | 'desc';
}

function isItemSortField(field: unknown): field is ItemSortField {
  return typeof field === 'string' && /^(name|date|quantity|metadata:[1-9]\d*)$/.test(field);
}

export function parseItemSortCriteria(value: unknown): ItemSortCriterion[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 50) throw new Error('Criteri di ordinamento non validi');
  const criteria: ItemSortCriterion[] = [];
  for (const entry of value as unknown[]) {
    if (typeof entry !== 'object' || entry === null || !('field' in entry) || !('direction' in entry)
      || !isItemSortField(entry.field)
      || (entry.direction !== 'asc' && entry.direction !== 'desc')
      || criteria.some(criterion => criterion.field === entry.field)) throw new Error('Criterio non valido');
    criteria.push({ field: entry.field, direction: entry.direction });
  }
  return criteria;
}

function metadataValue(item: Item, definition: MetadataDefinition): string | number | null {
  const value = item.metadata_values?.find(entry => entry.definition_id === definition.id);
  if (!value) return null;
  if (definition.field_type === 'NUMBER') {
    if (value.value_number == null || value.value_number === '') return null;
    const number = Number(value.value_number);
    return Number.isFinite(number) ? number : null;
  }
  if (definition.field_type === 'BOOLEAN') {
    return typeof value.value_boolean === 'boolean' ? Number(value.value_boolean) : null;
  }
  if (definition.field_type === 'DATE') return value.value_date || null;
  if (!value.value_text) return null;
  return definition.field_type === 'LIST'
    ? definition.list_options.find(option => option.value === value.value_text)?.label ?? value.display_value ?? value.value_text
    : value.value_text;
}

export function sortItems(
  items: Item[], criteria: ItemSortCriterion[], definitions: MetadataDefinition[],
  isChecklist: boolean, priorityOrder: 'asc' | 'desc',
): Item[] {
  return [...items].sort((a, b) => {
    if (isChecklist) {
      const done = Number(a.quantity > 0) - Number(b.quantity > 0);
      if (done) return done;
      const priority = (a.priority ?? 0) - (b.priority ?? 0);
      if (priority) return priorityOrder === 'asc' ? priority : -priority;
    } else {
      if (a.quantity === 0 && b.quantity > 0) return 1;
      if (a.quantity > 0 && b.quantity === 0) return -1;
    }
    for (const criterion of criteria) {
      let left: string | number | null;
      let right: string | number | null;
      if (criterion.field === 'name') {
        left = a.name; right = b.name;
      } else if (criterion.field === 'quantity') {
        if (isChecklist) continue;
        left = a.quantity; right = b.quantity;
      } else if (criterion.field === 'date') {
        const aTime = Date.parse(a.data_mod); const bTime = Date.parse(b.data_mod);
        left = Number.isFinite(aTime) ? aTime : null;
        right = Number.isFinite(bTime) ? bTime : null;
      } else {
        const definition = definitions.find(entry => `metadata:${entry.id}` === criterion.field && entry.is_active);
        if (!definition) continue;
        left = metadataValue(a, definition); right = metadataValue(b, definition);
      }
      if (left === null || right === null) {
        if (left !== right) return left === null ? 1 : -1;
        continue;
      }
      const difference = typeof left === 'number' && typeof right === 'number'
        ? left - right : String(left).localeCompare(String(right));
      if (difference) return criterion.direction === 'asc' ? difference : -difference;
    }
    return 0;
  });
}
