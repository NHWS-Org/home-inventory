import { useParams, useLocation, useSearchParams, Link } from "react-router-dom";
import { useRef, useEffect, useState, useCallback, useId } from 'react';
import {
  getInventoryById, getInventoryItems,
  getChecklistById, getChecklistItems,
  createItem, updateItem, deleteItem,
  getMetadataDefinitions, getItemMetadataValues,
  bulkUpsertItemMetadataValues, deleteItemMetadataValue, createAssignment, deleteAssignment } from "../api";
import { Inventory, InventoryItem, Item, User, MetadataDefinition, ItemMetadataValue, ItemMetadataValueUpsert } from "../types";
import { FiArrowLeft, FiClock } from 'react-icons/fi';
import { createPortal } from 'react-dom';
import { useContext } from "react";
import { AuthContext } from "../auth-context";
import { useSwipeable } from 'react-swipeable';
import { HistoryModal } from "../components/HistoryModal";
import { ITEMS_CHANGED_EVENT } from "../components/GlobalBarcodeScan";
import ItemBarcodesEditor from "../components/ItemBarcodesEditor";
import { AddFromInventoryDialog, AssignExistingListItemDialog, AssignToListDialog, EditAssignmentDialog, ListLinkField, SourceAssignmentsDialog } from "../components/AssignmentDialogs";
import { scrollPageToTop } from "../utils/scrollPageToTop";
import MobileItemFilters from "../components/MobileItemFilters";
import { useDesktopLayout } from "../useDesktopLayout";
import { highlightSearchText } from "../utils/highlightText";
import { evaluateFilter, getFilter, getFilters, type FilterResponse } from "../filtersApi";
import ConfirmDialog from "../components/ConfirmDialog";
import AppDialog from "../components/AppDialog";
import { adminButton, adminControl } from "../components/adminStyles";
import ContainerNavigation from "../components/ContainerNavigation";
import { getApiErrorMessage, getErrorMessage } from "../utils/errorMessages";
import { formatDateTime } from "../utils/dateTime";

interface Props {
  item: Item;
  search?: string;
  isMobile: boolean;
  isChecklist: boolean;
  isInventory: boolean;
  user: User | null;
  isEditMode: boolean;
  selectedItems: number[];
  setSelectedItems: React.Dispatch<React.SetStateAction<number[]>>;
  setItemBeingEdited: (item: Item) => void;
  updateItem: (id: number, item: Partial<Item>, onInsufficient?: 'zero') => Promise<Item | null>;
  deleteItem: (id: number) => Promise<void>;
  setIsCloning: React.Dispatch<React.SetStateAction<boolean>>;
  setItems: React.Dispatch<React.SetStateAction<Item[]>>;
}

type MetadataDraftMap = Record<number, ItemMetadataValueUpsert>;

async function createItemWithFeedback(data: Parameters<typeof createItem>[0]) {
  try {
    return await createItem(data);
  } catch (error) {
    const detail = getApiErrorMessage(error, "");
    window.alert(detail ? `Creazione non riuscita: ${detail}` : "Creazione non riuscita. Riprova.");
    return null;
  }
}

const ITEM_PRIORITY_OPTIONS = [
  { value: 2, label: "🔥🔥 Molto alta" },
  { value: 1, label: "🔥 Alta" },
  { value: 0, label: "● Media" },
  { value: -1, label: "▼ Bassa" },
  { value: -2, label: "▼▼ Molto bassa" },
];

const ITEM_PRIORITY_LABELS: Record<number, string> = {
  [-2]: "Molto bassa",
  [-1]: "Bassa",
  0: "Media",
  1: "Alta",
  2: "Molto alta",
};

const rowActionButton = "h-9 w-9 shrink-0 rounded-lg bg-gray-200 text-sm text-gray-700 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-100 dark:hover:bg-gray-600 md:h-auto md:w-auto md:rounded md:px-3 md:py-1 md:whitespace-nowrap";

function getPriorityIndicator(priority: number) {
  return {
    label: ITEM_PRIORITY_LABELS[priority] ?? ITEM_PRIORITY_LABELS[0],
    symbol: priority > 0 ? "▲".repeat(priority) : priority < 0 ? "▼".repeat(-priority) : "●",
    className: priority === 2
      ? "text-red-600 dark:text-red-400"
      : priority === 1
        ? "text-orange-500 dark:text-orange-400"
        : priority === -2
          ? "text-blue-700 dark:text-blue-300"
          : priority === -1
            ? "text-sky-500 dark:text-sky-400"
            : "text-gray-500 dark:text-gray-400",
  };
}

function createEmptyMetadataDraft(fieldType: MetadataDefinition['field_type']): ItemMetadataValueUpsert {
  if (fieldType === 'TEXT' || fieldType === 'LIST') {
    return { definition_id: 0, value_text: null };
  }
  if (fieldType === 'NUMBER') {
    return { definition_id: 0, value_number: null };
  }
  if (fieldType === 'BOOLEAN') {
    return { definition_id: 0, value_boolean: null };
  }
  return { definition_id: 0, value_date: null };
}

function getTypedValueForDefinition(
  definition: MetadataDefinition,
  value?: ItemMetadataValue | ItemMetadataValueUpsert,
): string {
  if (!value) {
    return '';
  }
  if (definition.field_type === 'TEXT' || definition.field_type === 'LIST') {
    return value.value_text ?? '';
  }
  if (definition.field_type === 'NUMBER') {
    return value.value_number != null ? String(value.value_number) : '';
  }
  if (definition.field_type === 'BOOLEAN') {
    if (value.value_boolean === true) return 'true';
    if (value.value_boolean === false) return 'false';
    return '';
  }
  return value.value_date ?? '';
}

function normalizeMetadataDraft(
  definition: MetadataDefinition,
  draft?: ItemMetadataValueUpsert,
): ItemMetadataValueUpsert | null {
  if (!draft) {
    return null;
  }

  if (definition.field_type === 'TEXT' || definition.field_type === 'LIST') {
    const nextValue = draft.value_text?.trim() ?? '';
    return nextValue ? { definition_id: definition.id, value_text: nextValue } : null;
  }

  if (definition.field_type === 'NUMBER') {
    if (draft.value_number === null || draft.value_number === undefined || draft.value_number === '') {
      return null;
    }
    return { definition_id: definition.id, value_number: draft.value_number };
  }

  if (definition.field_type === 'BOOLEAN') {
    if (draft.value_boolean === null || draft.value_boolean === undefined) {
      return null;
    }
    return { definition_id: definition.id, value_boolean: draft.value_boolean };
  }

  return draft.value_date ? { definition_id: definition.id, value_date: draft.value_date } : null;
}

function buildMetadataDraftMap(values: ItemMetadataValue[]): MetadataDraftMap {
  return values.reduce<MetadataDraftMap>((accumulator, value) => {
    accumulator[value.definition_id] = {
      definition_id: value.definition_id,
      value_text: value.value_text ?? null,
      value_number: value.value_number ?? null,
      value_boolean: value.value_boolean ?? null,
      value_date: value.value_date ?? null,
    };
    return accumulator;
  }, {});
}

function formatItemMetadataValue(value: ItemMetadataValue): string {
  if (value.display_value) {
    return value.display_value;
  }
  if (value.field_type === 'BOOLEAN') {
    return value.value_boolean ? 'Sì' : 'No';
  }
  if (value.field_type === 'NUMBER') {
    return value.value_number != null ? String(value.value_number) : '';
  }
  if (value.field_type === 'DATE') {
    return value.value_date ? value.value_date : '';
  }
  return value.value_text ?? '';
}

function MetadataFieldsSection({
  definitions,
  drafts,
  onChange,
}: {
  definitions: MetadataDefinition[];
  drafts: MetadataDraftMap;
  onChange: (definition: MetadataDefinition, value: string) => void;
}) {
  const fieldPrefix = useId();
  if (definitions.length === 0) {
    return null;
  }

  return (
    <div className="mt-4 rounded-xl border border-gray-200 p-3 dark:border-gray-700">
      <div className="space-y-3">
        {definitions.map((definition) => {
          const currentValue = getTypedValueForDefinition(definition, drafts[definition.id]);

          return (
            <div key={definition.id}>
              <label htmlFor={`${fieldPrefix}-${definition.id}`} className="mb-1 block text-sm font-medium">
                {definition.label}
                {definition.is_required ? ' *' : ''}
              </label>
              {definition.description && (
                <div className="mb-1 text-xs text-gray-500 dark:text-gray-400">
                  {definition.description}
                </div>
              )}
              {definition.field_type === 'TEXT' && (
                <input
                  id={`${fieldPrefix}-${definition.id}`}
                  type="text"
                  className={adminControl}
                  value={currentValue}
                  onChange={(event) => onChange(definition, event.target.value)}
                />
              )}
              {definition.field_type === 'LIST' && (
                <select
                  id={`${fieldPrefix}-${definition.id}`}
                  className={adminControl}
                  value={currentValue}
                  onChange={(event) => onChange(definition, event.target.value)}
                >
                  <option value="">[Vuoto]</option>
                  {(definition.list_options ?? []).map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              )}
              {definition.field_type === 'NUMBER' && (
                <input
                  id={`${fieldPrefix}-${definition.id}`}
                  type="number"
                  inputMode="decimal"
                  step="0.0001"
                  className={adminControl}
                  value={currentValue}
                  onChange={(event) => onChange(definition, event.target.value)}
                />
              )}
              {definition.field_type === 'DATE' && (
                <div className="space-y-2">
                  <div className="space-y-2">
                    <input
                      id={`${fieldPrefix}-${definition.id}`}
                      type="date"
                      className={adminControl}
                      value={currentValue}
                      onChange={(event) => onChange(definition, event.target.value)}
                    />
                    {currentValue && (
                      <button
                        type="button"
                        className={`${adminButton.secondary} w-full`}
                        onClick={() => onChange(definition, '')}
                      >
                        Svuota
                      </button>
                    )}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    {currentValue ? `Valore impostato: ${currentValue}` : 'Non impostata'}
                  </div>
                </div>
              )}
              {definition.field_type === 'BOOLEAN' && (
                <select
                  id={`${fieldPrefix}-${definition.id}`}
                  className={adminControl}
                  value={currentValue}
                  onChange={(event) => onChange(definition, event.target.value)}
                >
                  <option value="">Non impostato</option>
                  <option value="true">Sì</option>
                  <option value="false">No</option>
                </select>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ItemTextFields({ prefix, name, description, onNameChange, onDescriptionChange }: {
  prefix: string;
  name: string;
  description: string;
  onNameChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
}) {
  return <>
    <div className="mb-3">
      <label htmlFor={`${prefix}-name`} className="mb-1 block text-sm font-medium">Nome</label>
      <input id={`${prefix}-name`} type="text" className={adminControl} value={name} onChange={event => onNameChange(event.target.value)} />
    </div>
    <div className="mb-3">
      <label htmlFor={`${prefix}-description`} className="mb-1 block text-sm font-medium">Descrizione</label>
      <input id={`${prefix}-description`} type="text" className={adminControl} value={description} onChange={event => onDescriptionChange(event.target.value)} />
    </div>
  </>;
}

function ItemQuantityFields({ prefix, isChecklist, isInventory, quantity, priority, onQuantityChange, onPriorityChange }: {
  prefix: string;
  isChecklist: boolean;
  isInventory: boolean;
  quantity: number;
  priority: number;
  onQuantityChange: (value: number) => void;
  onPriorityChange: (value: number) => void;
}) {
  return <>
    {isInventory && <div className="mb-4">
      <label htmlFor={`${prefix}-quantity`} className="mb-1 block text-sm font-medium">Quantità</label>
      <div className="grid grid-cols-3 gap-2">
        <button type="button" onClick={() => onQuantityChange(Math.max(0, quantity - 1))}
          aria-label="Diminuisci quantità" className={`${adminButton.secondary} text-xl`}>−</button>
        <input id={`${prefix}-quantity`} type="number" inputMode="numeric" min="0"
          className={`${adminControl} text-center`} value={quantity}
          onChange={event => onQuantityChange(Math.max(0, Number(event.target.value)))} />
        <button type="button" onClick={() => onQuantityChange(quantity + 1)}
          aria-label="Aumenta quantità" className={`${adminButton.secondary} text-xl`}>+</button>
      </div>
    </div>}
    {isChecklist && <>
      <label className="mb-4 flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={quantity > 0} onChange={event => onQuantityChange(event.target.checked ? 1 : 0)} />
        Elemento completato
      </label>
      <div className="mb-4">
        <label htmlFor={`${prefix}-priority`} className="mb-1 block text-sm font-medium">Priorità</label>
        <select id={`${prefix}-priority`} value={priority} onChange={event => onPriorityChange(Number(event.target.value))} className={adminControl}>
          {ITEM_PRIORITY_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </div>
    </>}
  </>;
}

export function SwipeableItemRow({
  item, search = '', isMobile, isChecklist, isInventory, user,
  isEditMode, selectedItems, setSelectedItems, setItemBeingEdited,
  updateItem, deleteItem, setItems, setIsCloning, 
}: Props) {
  const [action, setAction] = useState<'left' | 'right' | null>(null);
  const [isItemHistoryOpen, setIsItemHistoryOpen] = useState(false);
  const [isPriorityMenuOpen, setIsPriorityMenuOpen] = useState(false);
  const [assignDialog, setAssignDialog] = useState<'assign' | 'link' | 'sources' | 'edit' | null>(null);
  const [rowConfirmation, setRowConfirmation] = useState<{ type: 'delete' } | { type: 'stock'; message: string; updated: Item } | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const priorityMenuRef = useRef<HTMLSpanElement>(null);

  // Gestione click fuori per chiudere i pulsanti swipe
  useEffect(() => {
    if (!action) return;

    function handleClickOutside(e: MouseEvent) {
      // Se il target ha la classe "swipe-button", ignora
      if ((e.target as HTMLElement).classList.contains("swipe-button")) {
        return;
      }
      setAction(null);
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [action]);

  const swipeHandlers = useSwipeable({
    onSwipedLeft: () => setAction('left'),
    onSwipedRight: () => setAction('right'),
    //onTap: () => setAction(null),
    trackMouse: false,
    delta: 40,
  });

  const isViewer = user?.role?.name === 'viewer';
  const priority = item.priority ?? 0;
  const priorityIndicator = getPriorityIndicator(priority);

  // Chiudi il menu priorità al click fuori
  useEffect(() => {
    if (!isPriorityMenuOpen) return;

    function handleClickOutside(e: MouseEvent) {
      if (priorityMenuRef.current && !priorityMenuRef.current.contains(e.target as Node)) {
        setIsPriorityMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isPriorityMenuOpen]);

  const changePriority = async (value: number) => {
    setIsPriorityMenuOpen(false);
    if (value === priority) return;
    try {
      const updated = await updateItem(item.id, { ...item, priority: value });
      if (updated) setItems(prev => prev.map(i => i.id === updated.id ? updated : i));
    } catch {
      alert('Aggiornamento priorità non riuscito');
    }
  };

  const cloneItem = () => {
    const cloned = {
      ...item,
      name: `${item.name} (copia)`
    };
    setItemBeingEdited(cloned);
    setIsCloning(true);
  };

  // Combine refs for swipeHandlers and rowRef to avoid duplicate ref assignment
  const combinedRef = (el: HTMLDivElement | null) => {
    rowRef.current = el;
    if (isMobile && swipeHandlers.ref) {
      swipeHandlers.ref(el);
    }
  };

  const handleClone = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    //console.log("Clona premuto", item);
    cloneItem();
    setAction(null);
  };

  const handleEdit = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    //console.log("Modifica premuto", item);
    setItemBeingEdited(item);
    setIsCloning(false);
    setAction(null);
  };

  const handleDelete = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setRowConfirmation({ type: 'delete' });
    setAction(null);
  };

  const applyUpdate = (upd: Item | null) => {
    if (upd) setItems(prev => prev.map(i => i.id === upd.id ? upd : i));
  };

  const toggleChecked = async (checked: boolean) => {
    const updated = { ...item, quantity: checked ? 1 : 0 };
    try {
      applyUpdate(await updateItem(item.id, updated));
    } catch (err) {
      const detail = (err as { response?: { status?: number; data?: { detail?: { code?: string; available?: number; requested?: number; source_name?: string } } } })?.response;
      if (detail?.status === 409 && detail.data?.detail?.code === 'insufficient_stock') {
        const d = detail.data.detail;
        setRowConfirmation({ type: 'stock', message: `Stock insufficiente per "${d.source_name}": disponibili ${d.available}, richiesti ${d.requested}. Vuoi azzerare lo stock e spuntare?`, updated });
        return;
      }
      alert('Operazione non riuscita');
    }
  };

  const changeQuantity = async (delta: number) => {
    const updated = { ...item, quantity: Math.max(0, item.quantity + delta) };
    const result = await updateItem(item.id, updated);
    if (result) {
      applyUpdate(result);
      window.dispatchEvent(new Event(ITEMS_CHANGED_EVENT));
    }
  };

  return (
    <div
      ref={combinedRef}
      className="relative mb-2"
    >
      {/* Action buttons */}
      {(action === 'left') && !isViewer && (
        <>
          <button
            type="button"
            aria-label="Clona item"
            title="Clona item"
            className="swipe-button absolute transition-transform duration-300 ease-in-out transform translate-x-0 right-1/4 top-0 h-full w-1/4 bg-yellow-500 text-white font-bold z-20"
            onClick={handleClone}
          >
            📄
          </button>
          <button
            type="button"
            aria-label="Modifica item"
            title="Modifica item"
            className="swipe-button absolute transition-transform duration-300 ease-in-out transform translate-x-0 right-0 top-0 h-full w-1/4 bg-blue-600 text-white font-bold z-20"
            onClick={handleEdit}
          >
            ✏️
          </button>
        </>
      )}
      {(action === 'right') && !isViewer && (
        <button
          type="button"
          aria-label="Elimina item"
          title="Elimina item"
          className="swipe-button absolute transition-transform duration-300 ease-in-out transform translate-x-0 left-0 top-0 h-full w-1/4 bg-red-600 text-white font-bold z-20"
          onClick={handleDelete}
        >
          🗑️
        </button>
      )}

      {/* Actual list item */}
      <li
        className={`relative grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1 border px-2 py-1.5 rounded shadow-sm md:items-center md:gap-y-0 md:p-2
    ${isEditMode && selectedItems.includes(item.id) ? "bg-blue-100 dark:bg-blue-900" : "bg-white dark:bg-gray-800"}
    md:hover:bg-gray-100 dark:md:hover:bg-gray-700
    ${(isChecklist && item.quantity > 0) || (isInventory && item.quantity === 0) ? "text-gray-400" : ""}`}
        onClick={() => {
          if (isEditMode) {
            setSelectedItems(prev =>
              prev.includes(item.id) ? prev.filter(id => id !== item.id) : [...prev, item.id]
            );
          } else {
            setAction(null);
          }
        }}
      >
        <div className="col-start-1 row-start-1 flex min-w-0 flex-row items-start gap-2 md:items-center">
          {isEditMode && (
            <div className="flex shrink-0 items-center md:mr-1">
              <span className="text-base">
                {selectedItems.includes(item.id) ? '☑️' : '⬜️'}
              </span>
            </div>
          )}
          <div className="flex min-w-0 flex-col">
            <div className="font-semibold flex flex-wrap items-center gap-x-2 gap-y-1 leading-5 md:leading-normal">
              <span className="min-w-0 break-words [overflow-wrap:anywhere]">{highlightSearchText(item.name, search)}</span>
              {isChecklist && (
                <span ref={priorityMenuRef} className="relative inline-flex">
                  <button
                    type="button"
                    disabled={isViewer}
                    aria-label={`Priorità ${priorityIndicator.label.toLowerCase()}${isViewer ? '' : ' - tocca per modificare'}`}
                    title={`Priorità ${priorityIndicator.label}${isViewer ? '' : ' - tocca per modificare'}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!isViewer) setIsPriorityMenuOpen((open) => !open);
                    }}
                    className={`flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-gray-300 bg-gray-100 px-2 text-sm leading-none dark:border-gray-600 dark:bg-gray-700 md:min-h-7 md:min-w-7 ${
                      isViewer ? '' : 'hover:bg-gray-200 dark:hover:bg-gray-600 cursor-pointer'
                    } ${priorityIndicator.className}`}
                  >
                    {priorityIndicator.symbol}
                  </button>
                  {isPriorityMenuOpen && (
                    <div
                      className="absolute left-0 top-full z-30 mt-1 w-48 overflow-hidden rounded-lg border border-gray-300 bg-white shadow-lg dark:border-gray-600 dark:bg-gray-800"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {ITEM_PRIORITY_OPTIONS.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void changePriority(option.value);
                          }}
                          className={`block min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700 ${
                            option.value === priority ? 'bg-blue-50 font-semibold dark:bg-blue-900' : ''
                          }`}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  )}
                </span>
              )}
              {(item.barcodes?.length ?? 0) > 0 && (
                <span
                  className="text-xs bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200 px-2 py-1 rounded whitespace-nowrap"
                  title={item.barcodes?.map((b) => b.code).join('\n')}
                >
                  🏷️ {item.barcodes?.length}
                </span>
              )}
            </div>
            {item.description && (
              <div className="break-words text-sm leading-tight text-gray-500 dark:text-gray-200 md:leading-5">{highlightSearchText(item.description, search)}</div>
            )}
            {isChecklist && item.assignment && (
              <button
                type="button"
                disabled={isViewer}
                onClick={(e) => { e.stopPropagation(); setAssignDialog('edit'); }}
                className={`mt-1 min-h-9 max-w-full self-start break-words rounded-lg px-2 py-1 text-xs md:min-h-11 md:rounded-xl md:px-3 md:py-2 md:text-sm ${
                  item.quantity === 0 && ((item.assignment.source_stock ?? 0) < item.assignment.qty || (item.assignment.source_net_qty ?? 0) < 0)
                    ? 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200'
                    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200'
                }`}
              >
                📦 ×{item.assignment.qty} · {item.assignment.source_inventory_name} · stock {item.assignment.source_stock ?? '?'}
                {item.quantity === 0 && (item.assignment.source_net_qty ?? 0) < 0 ? ` · netto ${item.assignment.source_net_qty}` : ''}
                {item.quantity === 0 && ((item.assignment.source_stock ?? 0) < item.assignment.qty || (item.assignment.source_net_qty ?? 0) < 0) ? ' ⚠️' : ''}
              </button>
            )}
            {isInventory && ((item.assignment_count ?? 0) > 0 || (item.assigned_qty ?? 0) > 0) && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setAssignDialog('sources'); }}
                className={`mt-1 min-h-9 max-w-full self-start break-words rounded-lg px-2 py-1 text-xs md:min-h-11 md:rounded-xl md:px-3 md:py-2 md:text-sm ${
                  (item.net_qty ?? 0) < 0
                    ? 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200'
                    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200'
                }`}
                title="Quantità assegnate a liste"
              >
                📋 {item.assigned_qty ?? 0} assegnati → {item.net_qty ?? item.quantity} netti
                {(item.assignment_count ?? 0) > (item.assigned_qty ?? 0) && ` · ${item.assignment_count} collegamenti`}
              </button>
            )}
            {item.metadata_values && item.metadata_values.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {item.metadata_values
                  .filter((value) => value.definition_label && formatItemMetadataValue(value))
                  .map((value) => (
                    <span
                      key={value.id}
                      className="max-w-full break-words rounded-full bg-slate-100 px-1.5 py-0.5 text-xs leading-4 text-slate-700 dark:bg-slate-700 dark:text-slate-100 md:px-2 md:text-sm md:leading-5"
                    >
                      {value.definition_label}: {highlightSearchText(formatItemMetadataValue(value), search)}
                    </span>
                  ))}
              </div>
            )}
            <div className="min-w-0 break-words text-[11px] leading-4 text-gray-400 [overflow-wrap:anywhere] md:mt-1 md:text-xs">
              <span className="sr-only md:not-sr-only">Ultima modifica: </span>
              {item.username_mod} - {formatDateTime(item.data_mod)}{" "}
              <span className="whitespace-nowrap">· v{item.version_num}</span>
            </div>
          </div>
        </div>
        <div className="col-start-2 row-start-1 flex flex-col-reverse items-end justify-center gap-1 min-[520px]:flex-row-reverse min-[520px]:items-center md:flex-row md:gap-1.5">
          <div className="flex flex-wrap justify-end gap-1 md:contents">
            <button
              type="button"
              className={rowActionButton}
              onClick={(e) => {
                e.stopPropagation();
                setIsItemHistoryOpen(true);
              }}
              title="Visualizza cronologia item"
              aria-label="Visualizza cronologia item"
            >
              <span className="inline md:hidden">🕓</span>
              <span className="hidden md:inline">Cronologia</span>
            </button>
            {isInventory && !isViewer && !isEditMode && (
              <button
                type="button"
                className={rowActionButton}
                onClick={(e) => { e.stopPropagation(); setAssignDialog('assign'); }}
                title="Assegna a una lista"
                aria-label="Assegna a una lista"
              >
                <span className="inline md:hidden">📋</span>
                <span className="hidden md:inline">📋 Assegna</span>
              </button>
            )}
            {isChecklist && !item.assignment && !isViewer && !isEditMode && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setAssignDialog('link'); }}
                className={rowActionButton}
                title="Assegna da inventario"
                aria-label="Assegna da inventario"
              >
                <span className="inline md:hidden">📥</span>
                <span className="hidden md:inline">📥 Assegna</span>
              </button>
            )}
            {isEditMode && !isViewer && (
              <>
                <button
                  type="button"
                  className="h-9 w-9 shrink-0 rounded-lg bg-yellow-500 text-base text-white md:h-auto md:w-auto md:rounded md:px-2 md:py-1 md:text-sm"
                  onClick={(e) => {
                    handleClone(e);
                  }}
                  aria-label="Clona item"
                >
                  <span className="inline md:hidden">📄</span>
                  <span className="hidden md:inline">📄 Clona</span>
                </button>
                <button
                  type="button"
                  className="h-9 w-9 shrink-0 rounded-lg bg-blue-500 text-base text-white md:h-auto md:w-auto md:rounded md:px-2 md:py-1 md:text-sm"
                  onClick={(e) => {
                    handleEdit(e);
                  }}
                  aria-label="Modifica item"
                >
                  <span className="inline md:hidden">✏️</span>
                  <span className="hidden md:inline">✏️ Modifica</span>
                </button>
              </>
            )}
          </div>
          {isChecklist ? (
            <label className="col-start-2 row-start-1 flex h-11 min-w-11 items-center justify-end self-center md:h-full md:min-w-0">
              <input
                type="checkbox"
                checked={item.quantity > 0}
                disabled={isViewer}
                onChange={(e) => {
                  if (isViewer) return;
                  toggleChecked(e.target.checked);
                }}
                className="h-11 w-11 accent-blue-600 focus:ring-2 rounded shadow-sm border-2 border-gray-400 dark:border-gray-600 md:h-10 md:w-10"
                aria-label="Completato"
              />
            </label>
          ) : isInventory && !isViewer ? (
            <div className="col-start-2 row-start-1 grid grid-cols-[44px_minmax(28px,auto)_44px] items-center gap-1 self-center md:flex md:gap-1.5">
              <button
                type="button"
                aria-label="Diminuisci quantità"
                disabled={item.quantity <= 0}
                className="min-h-11 w-full rounded-lg bg-gray-400 text-lg hover:bg-gray-600 disabled:opacity-40 md:min-h-0 md:w-auto md:rounded md:px-3 md:py-1 md:text-sm"
                onClick={(e) => {
                  e.stopPropagation();
                  void changeQuantity(-1);
                }}
              >
                -
              </button>
              <span className="flex min-h-11 items-center justify-center rounded-lg border border-gray-200 text-base font-semibold dark:border-gray-700 md:min-h-0 md:min-w-[24px] md:rounded-none md:border-0 md:text-base md:font-normal">{item.quantity}</span>
              <button
                type="button"
                aria-label="Aumenta quantità"
                className="min-h-11 w-full rounded-lg bg-gray-400 text-lg hover:bg-gray-600 md:min-h-0 md:w-auto md:rounded md:px-3 md:py-1 md:text-sm"
                onClick={(e) => {
                  e.stopPropagation();
                  void changeQuantity(1);
                }}
              >
                +
              </button>
            </div>
          ) : (
            <span className="col-start-2 row-start-1 min-w-[36px] self-center text-center md:min-w-[24px]">{item.quantity}</span>
          )}
        </div>
      </li>

      {assignDialog === 'assign' && <AssignToListDialog item={item} onClose={() => setAssignDialog(null)} />}
      {assignDialog === 'sources' && <SourceAssignmentsDialog item={item} onClose={() => setAssignDialog(null)} />}
      {assignDialog === 'link' && (
        <AssignExistingListItemDialog item={item} onClose={() => setAssignDialog(null)} />
      )}
      {assignDialog === 'edit' && item.assignment && (
        <EditAssignmentDialog assignment={item.assignment} listItemId={item.id} onClose={() => setAssignDialog(null)} />
      )}

      <HistoryModal
        isOpen={isItemHistoryOpen}
        onClose={() => setIsItemHistoryOpen(false)}
        onRollback={async () => {
          const getItems = isInventory ? getInventoryItems : getChecklistItems;
          const refreshed = await getItems(item.inventory_id);
          if (refreshed) setItems(refreshed as Item[]);
        }}
        entityType="item"
        itemContainerType={isChecklist ? 'CHECKLIST' : 'INVENTORY'}
        entityId={item.id}
        entityName={item.name}
      />
      {rowConfirmation && <ConfirmDialog
        open
        title={rowConfirmation.type === 'delete' ? 'Elimina elemento' : 'Stock insufficiente'}
        message={rowConfirmation.type === 'delete' ? 'Vuoi eliminare questo elemento?' : rowConfirmation.message}
        confirmLabel={rowConfirmation.type === 'delete' ? 'Elimina' : 'Azzera e spunta'}
        onClose={() => setRowConfirmation(null)}
        onConfirm={() => {
          const current = rowConfirmation;
          setRowConfirmation(null);
          void (async () => {
            try {
              if (current.type === 'delete') {
                await deleteItem(item.id);
                setItems(prev => prev.filter(i => i.id !== item.id));
              } else {
                applyUpdate(await updateItem(item.id, current.updated, 'zero'));
              }
            } catch {
              alert('Operazione non riuscita');
            }
          })();
        }}
      />}
    </div>
  );
}

export default function InventoryDetailPage() {
  const location = useLocation();
  return <InventoryDetailContent key={location.pathname} />;
}

function InventoryDetailContent() {
  const pageRef = useRef<HTMLDivElement>(null);
  const isMobile = !useDesktopLayout();
  const compactControls = !useDesktopLayout(1280);
  const authContext = useContext(AuthContext);
  const user = authContext?.user ?? null;
  const isAdmin = user?.role?.name === 'admin';
  const isViewer = user?.role?.name === 'viewer';
  const canEdit = Boolean(user?.role?.name && user.role.name !== 'viewer');
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [csvTextarea, setCsvTextarea] = useState('');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const { id } = useParams();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const filterText = searchParams.get('filtro') || "";
  const setFilterText = useCallback((value: string) => {
    const params = new URLSearchParams(searchParams);
    if (value) params.set('filtro', value);
    else params.delete('filtro');
    params.delete('item');
    if (params.toString() !== searchParams.toString()) {
      setSearchParams(params, { replace: true, state: location.state });
    }
  }, [searchParams, setSearchParams, location.state]);
  const [isAddFromInventoryOpen, setIsAddFromInventoryOpen] = useState(false);
  const [barcodeFilter, setBarcodeFilter] = useState<'all' | 'with' | 'without'>('all');
  const basePath = location.pathname.split("/")[1] as "inventories" | "checklists";
  const isInventory = basePath === "inventories";
  const isChecklist = basePath === "checklists";
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isInsertMode, setisInsertMode] = useState(false);
  const [newItemLink, setNewItemLink] = useState<{ item: InventoryItem; qty: number } | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [newItemName, setNewItemName] = useState("");
  const [newItemDescription, setNewItemDescription] = useState("");
  const [newItemQuantity, setNewItemQuantity] = useState(isChecklist ? 0 : 1);
  const [newItemPriority, setNewItemPriority] = useState(0);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isMoreActionsOpen, setIsMoreActionsOpen] = useState(false);
  const [selectedItems, setSelectedItems] = useState<number[]>([]);
  const [deleteTargets, setDeleteTargets] = useState<number[] | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deletingItems, setDeletingItems] = useState(false);
  const [sortBy, setSortBy] = useState<'name' | 'date' | 'quantity'>(() => {
    const stored = localStorage.getItem('item_sortBy');
    // Migrazione: se era "date" (vecchio default), "priority" o non impostato, passa a "name"
    if (stored === 'name' || stored === 'quantity') {
      return stored;
    }
    localStorage.setItem('item_sortBy', 'name');
    return 'name';
  });
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(() => {
    const stored = localStorage.getItem('item_sortOrder');
    if (stored === 'asc' || stored === 'desc') return stored;
    return 'asc';
  });
  // Ordinamento per priorità: separato e prioritario rispetto agli altri criteri (solo checklist)
  const [prioritySortOrder, setPrioritySortOrder] = useState<'asc' | 'desc'>(() => {
    const stored = localStorage.getItem('item_prioritySortOrder');
    if (stored === 'asc' || stored === 'desc') return stored;
    return 'desc';
  });
  const [itemBeingEdited, setItemBeingEdited] = useState<Item | null>(null);
  const [isCloning, setIsCloning] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [metadataDefinitions, setMetadataDefinitions] = useState<MetadataDefinition[]>([]);
  const [newItemMetadataDrafts, setNewItemMetadataDrafts] = useState<MetadataDraftMap>({});
  const [editingMetadataDrafts, setEditingMetadataDrafts] = useState<MetadataDraftMap>({});
  const [editingMetadataValues, setEditingMetadataValues] = useState<ItemMetadataValue[]>([]);
  const [metadataLoading, setMetadataLoading] = useState(false);
  const [metadataFilteredItemIds, setMetadataFilteredItemIds] = useState<number[] | null>(null);
  const [metadataFilterSummary, setMetadataFilterSummary] = useState<string | null>(null);
  const [filterTemplates, setFilterTemplates] = useState<FilterResponse[]>([]);
  const initialFilterId = new URLSearchParams(location.search).get('filter_id');
  const [selectedTemplateId, setSelectedTemplateId] = useState<number | ''>(
    initialFilterId && /^[1-9]\d*$/.test(initialFilterId) ? Number(initialFilterId) : '',
  );
  const [filterApplyError, setFilterApplyError] = useState('');
  const filterEvaluationRequest = useRef(0);

  useEffect(() => {
    if (!initialFilterId) return;
    if (!/^[1-9]\d*$/.test(initialFilterId)) {
      setFilterApplyError('Il filtro collegato alla notifica non è valido.');
      return;
    }
    setSelectedTemplateId(Number(initialFilterId));
    setMetadataFilteredItemIds(null);
    setMetadataFilterSummary(null);
  }, [initialFilterId]);

  const editingMetadataRecap = metadataDefinitions
    .filter((definition) => definition.is_active)
    .flatMap((definition) => {
      const rawValue = getTypedValueForDefinition(definition, editingMetadataDrafts[definition.id]).trim();
      if (!rawValue) return [];
      const value = definition.field_type === 'BOOLEAN'
        ? (rawValue === 'true' ? 'Sì' : 'No')
        : definition.field_type === 'LIST'
          ? (definition.list_options?.find((option) => option.value === rawValue)?.label ?? rawValue)
          : rawValue;
      return [{ id: definition.id, label: definition.label, value }];
    });

  useEffect(() => {
    const scroller = pageRef.current?.closest('[data-page-scroll]');
    if (scroller) scroller.scrollTop = 0;
  }, []);

  useEffect(() => {
    let active = true;
    const fetchData = async () => {
      if (!id) return;
      try {
        const getById = isInventory ? getInventoryById : getChecklistById;
        const getItems = isInventory ? getInventoryItems : getChecklistItems;
        const inventoryData = await getById(Number(id));
        const definitionsData = await getMetadataDefinitions(Number(id), true);
        const itemsData = await getItems(Number(id));
        if (!active) return;
        setInventory(inventoryData);
        setMetadataDefinitions(definitionsData);
        setItems(itemsData);
        setLoadError('');
        try {
          const filtersData = await getFilters();
          const targetType = isChecklist ? 'CHECKLIST' : 'INVENTORY';
          if (active) setFilterTemplates(filtersData.filter(filter =>
            (filter.container_type === null || filter.container_type === targetType)
            && !filter.validation_error
            && filter.scope_preview.scope_type !== 'none'
            && (filter.scope_preview.scope_type === 'global'
              || filter.scope_preview.scope_type === 'all_inventories' && targetType === 'INVENTORY'
              || filter.scope_preview.scope_type === 'all_checklists' && targetType === 'CHECKLIST'
              || filter.scope_preview.inventories.some(container => container.id === Number(id))),
          ));
        } catch {
          if (active) setFilterApplyError('Impossibile caricare i filtri salvati.');
        }
      } catch {
        if (active) setLoadError('Impossibile caricare il contenitore. Potrebbe non essere più disponibile.');
      }
    };
    void fetchData();
    return () => { active = false; };
  }, [id, isInventory, isChecklist, loadAttempt]);

  useEffect(() => {
    const refresh = async () => {
      if (!id) return;
      const getItems = isInventory ? getInventoryItems : getChecklistItems;
      const refreshed = await getItems(Number(id));
      if (Array.isArray(refreshed)) setItems(refreshed as Item[]);
    };
    window.addEventListener(ITEMS_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(ITEMS_CHANGED_EVENT, refresh);
  }, [id, isInventory]);

  const openedItemParam = useRef<string | null>(null);
  useEffect(() => {
    const itemParam = new URLSearchParams(location.search).get('item');
    if (!itemParam) {
      openedItemParam.current = null;
      return;
    }
    const key = `${id}:${itemParam}:${location.key}`;
    if (openedItemParam.current === key) return;
    const target = items.find((i) => i.id === Number(itemParam));
    if (!target) return;
    openedItemParam.current = key;
    queueMicrotask(() => {
      if (isViewer) setFilterText(target.name);
      else setItemBeingEdited(target);
    });
  }, [items, location.search, location.key, id, isViewer, setFilterText]);

  useEffect(() => {
    if (!itemBeingEdited) {
      setEditingMetadataValues([]);
      setEditingMetadataDrafts({});
      return;
    }

    const loadItemMetadata = async () => {
      setMetadataLoading(true);
      try {
        const values = await getItemMetadataValues(itemBeingEdited.id);
        setEditingMetadataValues(values);
        setEditingMetadataDrafts(buildMetadataDraftMap(values));
      } catch {
        setEditingMetadataValues([]);
        setEditingMetadataDrafts({});
      } finally {
        setMetadataLoading(false);
      }
    };

    void loadItemMetadata();
  }, [itemBeingEdited]);

  useEffect(() => {
    setNewItemMetadataDrafts({});
  }, [inventory?.id]);

  useEffect(() => {
    if (selectedTemplateId === '') return;
    const exists = filterTemplates.some((template) => template.id === selectedTemplateId);
    if (!exists && filterTemplates.length > 0) {
      filterEvaluationRequest.current += 1;
      if (initialFilterId && Number(initialFilterId) === selectedTemplateId) {
        setFilterApplyError('Il filtro collegato alla notifica non è disponibile per questo contenitore.');
      }
      setSelectedTemplateId('');
      setMetadataFilteredItemIds(null);
      setMetadataFilterSummary(null);
    }
  }, [filterTemplates, selectedTemplateId, initialFilterId]);

  useEffect(() => {
    localStorage.setItem("item_sortBy", sortBy);
    localStorage.setItem("item_sortOrder", sortOrder);
    localStorage.setItem("item_prioritySortOrder", prioritySortOrder);
  }, [sortBy, sortOrder, prioritySortOrder]);

  const sortedItems = [...items]
    .filter((item) => {
      const matchesMetadata = metadataFilteredItemIds === null || metadataFilteredItemIds.includes(item.id);
      const normalizedFilter = filterText.toLowerCase();
      const metadataValues = item.metadata_values ?? [];
      const matchesTextMetadata = metadataValues.some((value) => {
        if (value.field_type !== 'TEXT' && value.field_type !== 'LIST') {
          return false;
        }

        return [
          value.display_value,
          value.value_text,
          formatItemMetadataValue(value),
        ].some((candidate) => candidate?.toLowerCase().includes(normalizedFilter));
      });
      const matchesText =
        item.name.toLowerCase().includes(normalizedFilter) ||
        item.description?.toLowerCase().includes(normalizedFilter) ||
        (item.barcodes ?? []).some((barcode) => barcode.code.toLowerCase().includes(normalizedFilter)) ||
        matchesTextMetadata;

      const hasBarcodes = (item.barcodes?.length ?? 0) > 0;
      const matchesBarcodeFilter =
        barcodeFilter === 'all' || (barcodeFilter === 'with' ? hasBarcodes : !hasBarcodes);

      return matchesMetadata && matchesText && matchesBarcodeFilter;
    })
    .sort((a, b) => {
      // 1) Completato/non completato (checklist) o quantità zero in fondo (inventario)
      if (isChecklist) {
        const aDone = a.quantity > 0;
        const bDone = b.quantity > 0;
        if (aDone !== bDone) return aDone ? 1 : -1;
        // 2) Priorità: criterio prioritario e separato (default: alta prima)
        const priorityDiff = (b.priority ?? 0) - (a.priority ?? 0);
        if (priorityDiff !== 0) return prioritySortOrder === "desc" ? priorityDiff : -priorityDiff;
      } else {
        if (a.quantity === 0 && b.quantity > 0) return 1;
        if (a.quantity > 0 && b.quantity === 0) return -1;
      }
      // 3) Criterio di ordinamento selezionato
      let result = 0;
      const activeSortBy = isChecklist && sortBy === "quantity" ? "name" : sortBy;
      if (activeSortBy === "name") result = a.name.localeCompare(b.name);
      else if (activeSortBy === "quantity") result = a.quantity - b.quantity;
      else result = new Date(a.data_mod).getTime() - new Date(b.data_mod).getTime();
      return sortOrder === "asc" ? result : -result;
    });

    const handleCSVImport = async (csvText: string) => {
        if (!inventory) return;
      
        const rows = csvText.trim().split('\n');
        const [header, ...lines] = rows;
        //const columns = header.split(',').map(c => c.trim().replace(/"/g, ''));
        const separator = header.includes(';') ? ';' : ',';
        const columns = header.split(separator).map(c => c.trim().replace(/"/g, ''));
        const nameIndex = columns.indexOf('name');
        const descIndex = columns.indexOf('description');
        const qtyIndex = columns.indexOf('quantity');
      
        if (nameIndex === -1) {
          alert('Il CSV deve contenere almeno la colonna "name".');
          return;
        }
      
        const parsedItems = lines.map(line => {
          //const parts = line.split(',').map(p => p.replace(/^"|"$/g, '').replace(/""/g, '"'));
          const parts = line.split(separator).map(p => p.replace(/^"|"$/g, '').replace(/""/g, '"'));
          return {
            name: parts[nameIndex],
            description: parts[descIndex] || '',
            quantity: qtyIndex >= 0 ? Number(parts[qtyIndex]) || 0 : (isChecklist ? 0 : 1),
            inventory_id: inventory.id
          };
        });
      
        // const merge = window.confirm("Vuoi unire (merge) con gli elementi esistenti per nome?\nPremi Annulla per eliminare tutto e reinserire da zero.");
        const merge = importMode === 'merge';
        if (!merge) {
          await Promise.all(items.map(item => deleteItem(item.id)));
          const inserted = await Promise.all(parsedItems.map(createItem));
          setItems(inserted.filter(Boolean));
        } else {
          const updated = [...items];
          for (const newItem of parsedItems) {
          const existing = updated.find(i => i.name.toLowerCase() === newItem.name.toLowerCase());
            if (existing) {
              const merged = { ...existing, ...newItem };
              const result = await updateItem(existing.id, merged);
              if (result) {
                const idx = updated.findIndex(i => i.id === existing.id);
                updated[idx] = result;
              }
            } else {
              const created = await createItem(newItem);
              if (created) updated.push(created);
            }
          }
          setItems(updated);
        }
      };

    const applyTemplateToList = useCallback(async (filterId: number) => {
      const request = ++filterEvaluationRequest.current;
      setFilterApplyError('');
      try {
        const filter = await getFilter(filterId);
        if (filter.validation_error || filter.conditions.length === 0) {
          if (request === filterEvaluationRequest.current) {
            setMetadataFilteredItemIds(null);
            setMetadataFilterSummary(null);
            setFilterApplyError(filter.validation_error || 'Il filtro non contiene condizioni valide.');
          }
          return;
        }
        const result = await evaluateFilter(filterId, {
          inventory_id: Number(id),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Rome',
        });
        if (request !== filterEvaluationRequest.current) return;
        const container = result.containers.find(item => item.id === Number(id));
        const itemIds = container?.item_ids ?? [];
        setMetadataFilteredItemIds(itemIds);
        setMetadataFilterSummary(`${filter.name} (${itemIds.length} risultati)`);
      } catch {
        if (request !== filterEvaluationRequest.current) return;
        setMetadataFilteredItemIds(null);
        setMetadataFilterSummary(null);
        setFilterApplyError('Impossibile applicare il filtro. Potrebbe non essere compatibile con questo contenitore o non essere più accessibile.');
      }
    }, [id]);

  useEffect(() => {
    if (selectedTemplateId === '') {
      filterEvaluationRequest.current += 1;
      return;
    }
    if (!inventory) {
      return;
    }

    setMetadataFilteredItemIds(null);
    setMetadataFilterSummary(null);
    void applyTemplateToList(selectedTemplateId);
  }, [selectedTemplateId, inventory, items, applyTemplateToList]);

  const compactActions = canEdit && (
    <div className={isMobile
      ? "fixed bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] left-1/2 z-40 flex -translate-x-1/2 flex-col items-center"
      : "fixed right-4 top-4 z-40 flex justify-end rounded-2xl bg-white/95 p-1 shadow-lg backdrop-blur dark:bg-gray-900/95"}>
      {isMoreActionsOpen && (
        <div className={`${isMobile ? 'relative mb-2' : 'absolute right-0 top-full mt-2'} z-40 flex w-56 flex-col gap-2 rounded-2xl border border-gray-200 bg-white p-2 shadow-xl dark:border-gray-700 dark:bg-gray-800`}>
          {isEditMode && (
            <>
              <button type="button" onClick={() => setSelectedItems(sortedItems.map(item => item.id))} className="min-h-11 w-full rounded-xl bg-blue-500 px-3 text-left text-sm text-white">Seleziona tutti</button>
              <button type="button" onClick={() => setSelectedItems([])} className="min-h-11 w-full rounded-xl bg-gray-500 px-3 text-left text-sm text-white">Deseleziona tutti</button>
            </>
          )}
          {isEditMode && selectedItems.length > 0 && (
            <button type="button" disabled={deletingItems} onClick={() => setDeleteTargets([...selectedItems])} className="min-h-11 w-full rounded-xl bg-red-600 px-3 text-left text-sm font-medium text-white disabled:opacity-50">🗑️ Elimina selezionati ({selectedItems.length})</button>
          )}
          {isChecklist && (
            <button type="button" onClick={() => { setIsMoreActionsOpen(false); setIsAddFromInventoryOpen(true); }} className="min-h-11 w-full rounded-xl bg-emerald-600 px-3 text-left text-sm font-medium text-white">📥 Aggiungi da inventario</button>
          )}
          <button type="button" onClick={() => {
            setIsMoreActionsOpen(false);
            const now = new Date();
            const header = `${inventory?.name} (${formatDateTime(now)})`;
            const withQty = items.filter((item) => item.quantity > 0).sort((a, b) => a.name.localeCompare(b.name));
            const zeroQty = items.filter((item) => item.quantity === 0).sort((a, b) => a.name.localeCompare(b.name));
            const lines = [...withQty, ...zeroQty].map((item) => `- ${item.quantity}x ${item.name}${item.description ? ` (${item.description})` : ''}`);
            window.open(`https://wa.me/?text=${encodeURIComponent([header, ...lines].join('\n'))}`, '_blank');
          }} className="min-h-11 w-full rounded-xl bg-green-700 px-3 text-left text-sm font-medium text-white">📲 Condividi su WhatsApp</button>
          {isAdmin && (
            <button type="button" onClick={() => { setIsMoreActionsOpen(false); setIsShareModalOpen(true); }} className="min-h-11 w-full rounded-xl bg-green-600 px-3 text-left text-sm font-medium text-white">📤 Importa / esporta</button>
          )}
        </div>
      )}
      <div className={isMobile ? "relative z-40 flex gap-1 rounded-2xl bg-white/90 p-1 shadow-lg backdrop-blur dark:bg-gray-900/90" : "relative z-40 flex flex-wrap gap-2"}>
        <button type="button" onClick={() => setisInsertMode(true)} aria-label="Aggiungi item" title="Aggiungi item"
          className={isMobile ? "flex h-10 min-w-12 items-center justify-center rounded-xl bg-blue-500 px-3 py-2 text-lg text-white shadow-lg hover:bg-blue-600" : "min-h-11 rounded-xl bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700"}
        >{isMobile ? '➕' : 'Nuovo'}</button>
        <button type="button" onClick={() => { setIsEditMode((current) => !current); setSelectedItems([]); }} aria-label={isEditMode ? 'Esci dalla modifica' : 'Modifica item'} title={isEditMode ? 'Esci dalla modifica' : 'Modifica item'}
          className={isMobile ? `flex h-10 w-12 items-center justify-center rounded-xl text-lg text-white shadow-lg ${isEditMode ? 'bg-yellow-700' : 'bg-yellow-500'}` : "min-h-11 rounded-xl border border-gray-300 px-4 text-sm dark:border-gray-600"}
        >{isMobile ? (isEditMode ? '✖️' : '✏️') : (isEditMode ? 'Fine modifica' : 'Modifica')}</button>
        <button type="button" onClick={(event) => scrollPageToTop(event.currentTarget)} aria-label="Torna in cima alla pagina" title="Torna in cima alla pagina"
          className={isMobile ? "flex h-10 w-12 items-center justify-center rounded-xl bg-gray-600 text-lg text-white shadow-lg" : "grid h-11 w-11 place-items-center rounded-xl border border-gray-300 dark:border-gray-600"}
        >↑</button>
        <button type="button" onClick={() => setIsMoreActionsOpen((open) => !open)} aria-label={isMoreActionsOpen ? 'Chiudi altre azioni' : 'Altre azioni'} aria-expanded={isMoreActionsOpen} title="Altre azioni"
          className={isMobile ? "flex h-10 w-12 items-center justify-center rounded-xl bg-gray-700 text-lg text-white shadow-lg dark:bg-gray-600" : "grid h-11 w-11 place-items-center rounded-xl border border-gray-300 text-lg dark:border-gray-600"}
        >⋯</button>
      </div>
    </div>
  );

  return (
    <div ref={pageRef} className="relative p-3 sm:p-4">
      {inventory && (
        <div className="fixed inset-x-4 top-20 z-50 md:hidden">
          <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-2">
            <Link
              to={`/${basePath}${filterText ? `?filtro=${encodeURIComponent(filterText)}` : ""}`}
              aria-label={`Torna all'elenco ${isChecklist ? 'delle liste' : 'degli inventari'}`}
              className="grid h-11 w-12 place-items-center rounded-xl bg-gray-100 text-xl text-blue-700 dark:bg-gray-800 dark:text-blue-300"
            ><FiArrowLeft aria-hidden="true" /></Link>
            <h1 className="truncate text-center text-lg font-bold" title={inventory.name}>{inventory.name}</h1>
            <button type="button" onClick={() => setIsHistoryOpen(true)} aria-label="Apri log modifiche" title="Log modifiche" className="grid h-11 w-12 place-items-center rounded-xl bg-gray-100 text-lg text-gray-700 dark:bg-gray-800 dark:text-gray-200">
              <FiClock aria-hidden="true" />
            </button>
          </div>
          <p className="mt-1 truncate px-1 text-xs leading-tight text-gray-600 dark:text-gray-300">
            Creato da: {inventory.owner.username ? `${inventory.owner.username}` : "Sconosciuto"} | Data modifica: {formatDateTime(inventory.data_mod)}{" "}
            <span className="whitespace-nowrap">· v{inventory.version_num}</span>
          </p>
        </div>
      )}
      <div className="sticky top-0 z-20 bg-white pb-1 dark:bg-gray-900 md:pt-16">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <Link
            to={`/${basePath}${filterText ? `?filtro=${encodeURIComponent(filterText)}` : ""}`}
            className="mb-1 hidden text-sm text-blue-500 hover:underline md:inline-block"
          >
            ← Torna all'elenco {isChecklist ? "delle liste" : "degli inventari"}
          </Link>
          <div className="min-w-0 flex-1">
            <ContainerNavigation basePath={basePath} currentId={Number(id)} search={filterText} />
          </div>
        </div>
        {inventory && (
          <>
            <div className="mb-1 hidden flex-wrap items-center justify-between gap-2 md:flex">
              <h2 className="flex items-center gap-1.5 text-lg font-bold sm:gap-2 sm:text-xl">
                {isChecklist ? "Lista: " : "Inventario: "}
                {inventory.name}
              </h2>
              <button
                onClick={() => setIsHistoryOpen(true)}
                className="h-10 w-10 shrink-0 rounded-lg bg-gray-200 px-1 text-gray-700 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-100 dark:hover:bg-gray-600 sm:h-auto sm:w-auto sm:rounded sm:px-3 sm:py-1 sm:text-sm sm:whitespace-nowrap"
                title="Visualizza cronologia modifiche"
              >
                <span className="inline md:hidden">📋</span>
                <span className="hidden md:inline">Cronologia</span>
              </button>
            </div>
            <p className="mb-1 hidden text-xs text-gray-600 dark:text-gray-400 sm:mb-2 sm:text-sm md:block">
              Creato da: {inventory.owner.username ? `${inventory.owner.username}` : "Sconosciuto"} | Data modifica:{" "}
              {formatDateTime(inventory.data_mod)}{" "}
              <span className="whitespace-nowrap">· v{inventory.version_num}</span>
            </p>
            <hr className="mb-1 hidden sm:mb-2 md:block" />
          </>
        )}
          {inventory && (
            <MobileItemFilters
              search={filterText}
              onSearch={setFilterText}
              sortBy={isChecklist && sortBy === 'quantity' ? 'name' : sortBy}
              sortOptions={[
                { value: 'name', label: 'Nome' },
                { value: 'date', label: 'Data modifica' },
                ...(!isChecklist ? [{ value: 'quantity' as const, label: 'Quantità' }] : []),
              ]}
              onSortBy={(value) => { localStorage.setItem('item_sortBy', value); setSortBy(value); }}
              sortOrder={sortOrder}
              onSortOrder={(value) => { localStorage.setItem('item_sortOrder', value); setSortOrder(value); }}
              checklist={isChecklist}
              priorityOrder={prioritySortOrder}
              onPriorityOrder={(value) => { localStorage.setItem('item_prioritySortOrder', value); setPrioritySortOrder(value); }}
              barcode={barcodeFilter}
              onBarcode={setBarcodeFilter}
              templateId={selectedTemplateId}
              templates={filterTemplates}
              onTemplate={(value) => {
                setSelectedTemplateId(value);
                setFilterApplyError('');
                if (value === '') {
                  setMetadataFilteredItemIds(null);
                  setMetadataFilterSummary(null);
                }
              }}
              metadataSummary={metadataFilterSummary}
              onClearMetadata={() => {
                setSelectedTemplateId('');
                setMetadataFilteredItemIds(null);
                setMetadataFilterSummary(null);
                setFilterApplyError('');
                const params = new URLSearchParams(location.search);
                params.delete('filter_id');
                setSearchParams(params, { replace: true, state: location.state });
              }}
              onReset={() => {
                setBarcodeFilter('all');
                setSelectedTemplateId('');
                setMetadataFilteredItemIds(null);
                setMetadataFilterSummary(null);
                setSearchParams({}, { replace: true, state: location.state });
              }}
              selectionActions={isEditMode ? (
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setSelectedItems(sortedItems.map(item => item.id))} className={adminButton.primary}>Seleziona tutti</button>
                  <button type="button" onClick={() => setSelectedItems([])} className={adminButton.secondary}>Deseleziona tutti</button>
                </div>
              ) : undefined}
            />
          )}
      </div>

      {loadError ? (
        <div role="alert" className="rounded-xl bg-red-50 p-3 text-red-700 dark:bg-red-950 dark:text-red-200">
          {loadError} <button type="button" className={adminButton.secondary} onClick={() => setLoadAttempt(value => value + 1)}>Riprova</button>
        </div>
      ) : inventory ? (
        <div>
          {compactControls && !isMobile && !canEdit && (
            <div className="fixed right-4 top-4 z-40 flex justify-end rounded-2xl bg-white/95 p-1 shadow-lg backdrop-blur dark:bg-gray-900/95">
              <button type="button" onClick={(event) => scrollPageToTop(event.currentTarget)} aria-label="Torna in cima alla pagina" className="min-h-11 rounded-xl border border-gray-300 px-3 text-sm dark:border-gray-600">↑ In cima</button>
            </div>
          )}
          {filterApplyError && <p role="alert" className="mb-2 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200">{filterApplyError}</p>}
          <ul className="mb-20">
            {sortedItems.map((item) => (
              <SwipeableItemRow
                key={item.id}
                item={item}
                search={filterText}
                isMobile={isMobile}
                isChecklist={isChecklist}
                isInventory={isInventory}
                user={user}
                isEditMode={isEditMode}
                selectedItems={selectedItems}
                setSelectedItems={setSelectedItems}
                setItemBeingEdited={setItemBeingEdited}
                updateItem={async (id, itemArg, onInsufficient) =>
                  await updateItem(id, {
                    name: itemArg.name ?? "",
                    description: itemArg.description,
                    quantity: itemArg.quantity ?? 0,
                    priority: isChecklist ? itemArg.priority ?? 0 : 0,
                    inventory_id: itemArg.inventory_id ?? inventory?.id ?? 0,
                  }, onInsufficient)
                }
                deleteItem={deleteItem}
                setItems={setItems}
                setIsCloning={setIsCloning}
              />
            ))}
          </ul>
        </div>
      ) : (
        <p>Caricamento {isChecklist ? "checklist" : "inventaro"}...</p>
      )}

      {!compactControls && <div className="fixed right-4 top-4 z-40 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={(event) => scrollPageToTop(event.currentTarget)} className="flex h-10 min-w-12 items-center justify-center rounded-xl bg-gray-700 px-3 py-2 text-white shadow-lg hover:bg-gray-800" aria-label="Torna in cima alla pagina" title="Torna in cima alla pagina">
          ↑ In cima
        </button>
        {isEditMode && selectedItems.length > 0 && (
          <button
            disabled={deletingItems}
            onClick={() => setDeleteTargets([...selectedItems])}
            className="flex h-10 min-w-12 items-center justify-center rounded-xl bg-red-600 px-3 py-2 text-white shadow-lg hover:bg-red-700 disabled:opacity-50"
          >
            <span className="inline md:hidden">🗑️ {( selectedItems.length )}</span>
            <span className="hidden md:inline">Elimina {( selectedItems.length )}</span>
          </button>
        )}
        {isChecklist && canEdit && (
          <button
            onClick={() => setIsAddFromInventoryOpen(true)}
            className="flex h-10 min-w-12 items-center justify-center rounded-xl bg-emerald-600 px-3 py-2 text-white shadow-lg hover:bg-emerald-700"
            title="Aggiungi da inventario"
          >
            <span className="inline md:hidden">📥</span>
            <span className="hidden md:inline">📥 Da inventario</span>
          </button>
        )}
        {(isInventory || isChecklist) && canEdit && (
          <button
            onClick={() => {
              const now = new Date();
              const header = `${inventory?.name} (${formatDateTime(now)})`;
              const withQty = items.filter(i => i.quantity > 0).sort((a, b) => a.name.localeCompare(b.name));
              const zeroQty = items.filter(i => i.quantity === 0).sort((a, b) => a.name.localeCompare(b.name));
              const lines = [...withQty, ...zeroQty].map(i =>
                `- ${i.quantity}x ${i.name}${i.description ? ` (${i.description})` : ''}`
              );
              const text = encodeURIComponent([header, ...lines].join('\n'));
              //window.location.href = `https://wa.me/?text=${text}`;
              window.open(`https://wa.me/?text=${text}`, '_blank');
            }}
            className="flex h-10 min-w-12 items-center justify-center rounded-xl bg-green-700 px-3 py-2 text-white shadow-lg hover:bg-green-800"
          >
            <span className="inline md:hidden">📲</span>
            <span className="hidden md:inline">📲 WhatsApp</span>
          </button>
        )}
        {(isInventory || isChecklist) && isAdmin && (
          <button
            onClick={() => setIsShareModalOpen(true)}
            className="flex h-10 min-w-12 items-center justify-center rounded-xl bg-green-600 px-3 py-2 text-white shadow-lg hover:bg-green-700"
          >
            <span className="inline md:hidden">📤</span>
            <span className="hidden md:inline">Import/Export</span>
          </button>
        )}
        {(isInventory || isChecklist) && canEdit && (
          <>
            <button
              onClick={() => {
                setIsEditMode((prev) => !prev);
                setSelectedItems([]);
              }}
              className={`flex h-10 min-w-12 items-center justify-center rounded-xl px-3 py-2 text-white shadow-lg ${
                isEditMode ? "bg-yellow-700" : "bg-yellow-500 hover:bg-yellow-600"
              }`}
            >
              <span className="inline md:hidden">{isEditMode ? "✖️" : "✏️"}</span>
              <span className="hidden md:inline">{isEditMode ? "Chiudi" : "Modifica"}</span>
            </button>
            <button
              onClick={() => setisInsertMode(true)}
              className="flex h-10 min-w-12 items-center justify-center rounded-xl bg-blue-500 px-3 py-2 text-white shadow-lg hover:bg-blue-600"
            >
              <span className="inline md:hidden">➕</span>
              <span className="hidden md:inline">Nuovo</span>
            </button>
          </>
        )}
      </div>}

      {compactControls && compactActions}

      {compactControls && isMoreActionsOpen && createPortal(
        <button type="button" aria-label="Chiudi altre azioni" onClick={() => setIsMoreActionsOpen(false)} className="fixed inset-0 z-[39]" />,
        document.body,
      )}

      <AppDialog open={isInsertMode} onClose={() => setisInsertMode(false)} title="Nuovo oggetto" size="2xl">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!inventory) return;
                const metadataValues = metadataDefinitions
                  .map((definition) => normalizeMetadataDraft(definition, newItemMetadataDrafts[definition.id]))
                  .filter((value): value is ItemMetadataValueUpsert => value !== null);
                const newItem = await createItemWithFeedback({
                  name: newItemName,
                  description: newItemDescription,
                  quantity: newItemQuantity,
                  priority: isChecklist ? newItemPriority : 0,
                  inventory_id: inventory.id,
                  metadata_values: metadataValues,
                });
                if (newItem) {
                  if (isChecklist && newItemLink) {
                    try {
                      await createAssignment(newItem.id, newItemLink.item.id, newItemLink.qty);
                    } catch (err) {
                      window.alert(getErrorMessage(err, "Collegamento non riuscito"));
                    }
                  }
                  const getItems = isInventory ? getInventoryItems : getChecklistItems;
                  const refreshed = inventory && await getItems(inventory.id);
                  if (refreshed) setItems(refreshed);
                  setNewItemName("");
                  setNewItemDescription("");
                  setNewItemQuantity(isChecklist ? 0 : 1);
                  setNewItemPriority(0);
                  setNewItemMetadataDrafts({});
                  setNewItemLink(null);
                  setisInsertMode(false);
                }
              }}
            >
              <ItemTextFields prefix="new-item" name={newItemName} description={newItemDescription}
                onNameChange={setNewItemName} onDescriptionChange={setNewItemDescription} />
              {isChecklist && canEdit && (
                <ListLinkField
                  current={newItemLink ? { name: newItemLink.item.name, qty: newItemLink.qty } : null}
                  onPick={async (picked, qty) => {
                    setNewItemLink({ item: picked, qty });
                    if (!newItemName.trim()) setNewItemName(picked.name);
                  }}
                  onClear={() => setNewItemLink(null)}
                />
              )}
              <ItemQuantityFields prefix="new-item" isInventory={isInventory} isChecklist={isChecklist}
                quantity={newItemQuantity} priority={newItemPriority}
                onQuantityChange={setNewItemQuantity} onPriorityChange={setNewItemPriority} />
              <MetadataFieldsSection
                definitions={metadataDefinitions.filter((definition) => definition.is_active)}
                drafts={newItemMetadataDrafts}
                onChange={(definition, value) => {
                  setNewItemMetadataDrafts((current) => {
                    const nextDraft = createEmptyMetadataDraft(definition.field_type);
                    nextDraft.definition_id = definition.id;

                    if (definition.field_type === 'TEXT' || definition.field_type === 'LIST') {
                      nextDraft.value_text = value || null;
                    } else if (definition.field_type === 'NUMBER') {
                      nextDraft.value_number = value === '' ? null : value;
                    } else if (definition.field_type === 'BOOLEAN') {
                      nextDraft.value_boolean = value === '' ? null : value === 'true';
                    } else {
                      nextDraft.value_date = value || null;
                    }

                    return {
                      ...current,
                      [definition.id]: nextDraft,
                    };
                  });
                }}
              />
              <div className="grid w-full grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setisInsertMode(false);
                    setNewItemMetadataDrafts({});
                  }}
                  className={`${adminButton.secondary} w-full`}
                >
                  Chiudi
                </button>
                <button type="submit" className={`${adminButton.primary} w-full`}>
                  Aggiungi
                </button>
              </div>
            </form>
      </AppDialog>

      <AppDialog open={!!itemBeingEdited} onClose={() => setItemBeingEdited(null)} title={isCloning ? "Clona oggetto" : "Modifica oggetto"} size="2xl">
            {itemBeingEdited && (
              <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (isCloning) {
                  if (!inventory) return;
                  const metadataValues = metadataDefinitions
                    .map((definition) => normalizeMetadataDraft(definition, editingMetadataDrafts[definition.id]))
                    .filter((value): value is ItemMetadataValueUpsert => value !== null);
                  const newItem = await createItemWithFeedback({
                    name: itemBeingEdited.name,
                    description: itemBeingEdited.description ?? "",
                    quantity: itemBeingEdited.quantity,
                    priority: isChecklist ? itemBeingEdited.priority ?? 0 : 0,
                    inventory_id: inventory.id,
                    metadata_values: metadataValues,
                  });
                  if (newItem) {
                    const getItems = isInventory ? getInventoryItems : getChecklistItems;
                    const refreshed = inventory && await getItems(inventory.id);
                    if (refreshed) setItems(refreshed);
                    setItemBeingEdited(null);
                    setIsCloning(false);
                  }
                } else {
                  const updated = await updateItem(itemBeingEdited.id, {
                    name: itemBeingEdited.name,
                    description: itemBeingEdited.description ?? "",
                    quantity: itemBeingEdited.quantity,
                    priority: isChecklist ? itemBeingEdited.priority ?? 0 : 0,
                    inventory_id: itemBeingEdited.inventory_id,
                  });
                  if (updated) {
                    const existingValuesByDefinitionId = new Map(
                      editingMetadataValues.map((value) => [value.definition_id, value]),
                    );

                    const metadataValuesToUpsert = metadataDefinitions
                      .map((definition) => normalizeMetadataDraft(definition, editingMetadataDrafts[definition.id]))
                      .filter((value): value is ItemMetadataValueUpsert => value !== null);

                    const metadataValueIdsToDelete = metadataDefinitions
                      .filter((definition) => !normalizeMetadataDraft(definition, editingMetadataDrafts[definition.id]))
                      .map((definition) => existingValuesByDefinitionId.get(definition.id)?.id)
                      .filter((valueId): valueId is number => valueId !== undefined);

                    if (metadataValueIdsToDelete.length > 0) {
                      await Promise.all(metadataValueIdsToDelete.map((valueId) => deleteItemMetadataValue(valueId)));
                    }

                    if (metadataValuesToUpsert.length > 0) {
                      await bulkUpsertItemMetadataValues({
                        item_id: updated.id,
                        values: metadataValuesToUpsert,
                      });
                    }

                    // Refresh the full list so metadata badges are up to date
                    const getItemsFn = isInventory ? getInventoryItems : getChecklistItems;
                    const refreshed = inventory && await getItemsFn(inventory.id);
                    if (refreshed) setItems(refreshed as Item[]);
                    setItemBeingEdited(null);
                  }
                }
              }}
              >
                <ItemTextFields prefix="edit-item" name={itemBeingEdited.name} description={itemBeingEdited.description || ""}
                  onNameChange={name => setItemBeingEdited(previous => previous ? { ...previous, name } : previous)}
                  onDescriptionChange={description => setItemBeingEdited(previous => previous ? { ...previous, description } : previous)} />
                <ItemQuantityFields prefix="edit-item" isInventory={isInventory} isChecklist={isChecklist}
                  quantity={itemBeingEdited.quantity} priority={itemBeingEdited.priority ?? 0}
                  onQuantityChange={quantity => setItemBeingEdited(previous => previous ? { ...previous, quantity } : previous)}
                  onPriorityChange={priority => setItemBeingEdited(previous => previous ? { ...previous, priority } : previous)} />
                {isChecklist && !isCloning && canEdit && (
                  <ListLinkField
                    current={itemBeingEdited.assignment
                      ? { name: itemBeingEdited.assignment.source_name ?? "", inventoryName: itemBeingEdited.assignment.source_inventory_name, qty: itemBeingEdited.assignment.qty }
                      : null}
                    onPick={async (picked, qty) => {
                      const created = await createAssignment(itemBeingEdited.id, picked.id, qty);
                      setItemBeingEdited((prev) => (prev ? { ...prev, assignment: created } : prev));
                      setItems((current) => current.map((it) => (it.id === itemBeingEdited.id ? { ...it, assignment: created } : it)));
                    }}
                    onClear={async () => {
                      if (!itemBeingEdited.assignment) return;
                      await deleteAssignment(itemBeingEdited.assignment.id);
                      setItemBeingEdited((prev) => (prev ? { ...prev, assignment: null } : prev));
                      setItems((current) => current.map((it) => (it.id === itemBeingEdited.id ? { ...it, assignment: null } : it)));
                      window.dispatchEvent(new Event(ITEMS_CHANGED_EVENT));
                    }}
                    onClearAndDelete={async () => {
                      await deleteItem(itemBeingEdited.id);
                      setItems((current) => current.filter((it) => it.id !== itemBeingEdited.id));
                      setItemBeingEdited(null);
                      window.dispatchEvent(new Event(ITEMS_CHANGED_EVENT));
                    }}
                  />
                )}
                {!isCloning && (
                  <details className="mb-3 rounded-xl border border-gray-200 dark:border-gray-700">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800">
                      <span className="min-w-0">
                        <span className="block font-medium">Codici a barre / QR</span>
                        <span className="block break-all text-sm text-gray-500 dark:text-gray-400">
                          {(itemBeingEdited.barcodes?.length ?? 0) === 1
                            ? '1 codice assegnato'
                            : `${itemBeingEdited.barcodes?.length ?? 0} codici assegnati`}
                          {(itemBeingEdited.barcodes?.length ?? 0) > 0 && ` · ${itemBeingEdited.barcodes?.map((barcode) => barcode.code).join(', ')}`}
                        </span>
                      </span>
                      <span className="shrink-0 text-gray-500" aria-hidden="true">⌄</span>
                    </summary>
                    <div className="border-t border-gray-200 px-4 pt-3 dark:border-gray-700">
                      <ItemBarcodesEditor
                        itemId={itemBeingEdited.id}
                        barcodes={itemBeingEdited.barcodes ?? []}
                        onChange={(barcodes) => {
                          setItemBeingEdited((prev) => (prev ? { ...prev, barcodes } : prev));
                          setItems((current) =>
                            current.map((item) => (item.id === itemBeingEdited.id ? { ...item, barcodes } : item)),
                          );
                        }}
                      />
                    </div>
                  </details>
                )}
                {metadataDefinitions.some((definition) => definition.is_active) && (
                  <details className="mb-4 rounded-xl border border-gray-200 dark:border-gray-700">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800">
                      <span className="min-w-0">
                        <span className="block font-medium">Metadati</span>
                        {metadataLoading ? (
                          <span className="block text-sm text-gray-500 dark:text-gray-400">Caricamento valori…</span>
                        ) : editingMetadataRecap.length > 0 ? (
                          <span className="block text-sm text-gray-600 dark:text-gray-300">
                            {editingMetadataRecap.map((metadata) => `${metadata.label}: ${metadata.value}`).join(' · ')}
                          </span>
                        ) : (
                          <span className="block text-sm text-gray-500 dark:text-gray-400">Nessun metadato valorizzato</span>
                        )}
                      </span>
                      <span className="shrink-0 text-gray-500" aria-hidden="true">⌄</span>
                    </summary>
                    <div className="border-t border-gray-200 px-4 pt-1 dark:border-gray-700">
                      {metadataLoading ? (
                        <div className="py-3 text-sm text-gray-500 dark:text-gray-300">Caricamento metadati…</div>
                      ) : (
                        <MetadataFieldsSection
                          definitions={metadataDefinitions.filter((definition) => definition.is_active)}
                          drafts={editingMetadataDrafts}
                          onChange={(definition, value) => {
                            setEditingMetadataDrafts((current) => {
                              const nextDraft = createEmptyMetadataDraft(definition.field_type);
                              nextDraft.definition_id = definition.id;

                              if (definition.field_type === 'TEXT' || definition.field_type === 'LIST') {
                                nextDraft.value_text = value || null;
                              } else if (definition.field_type === 'NUMBER') {
                                nextDraft.value_number = value === '' ? null : value;
                              } else if (definition.field_type === 'BOOLEAN') {
                                nextDraft.value_boolean = value === '' ? null : value === 'true';
                              } else {
                                nextDraft.value_date = value || null;
                              }

                              return {
                                ...current,
                                [definition.id]: nextDraft,
                              };
                            });
                          }}
                        />
                      )}
                    </div>
                  </details>
                )}
                <div className="grid w-full grid-cols-2 gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setItemBeingEdited(null);
                      setIsCloning(false);
                      setEditingMetadataDrafts({});
                      setEditingMetadataValues([]);
                    }}
                    className={`${adminButton.secondary} w-full`}
                  >
                    Chiudi
                  </button>
                  <button
                    type="submit"
                    className={`${adminButton.primary} w-full`}
                  >
                    {isCloning ? "Clona" : "Salva modifiche"}
                  </button>
                </div>
              </form>
            )}
      </AppDialog>
      <AppDialog open={isShareModalOpen} onClose={() => setIsShareModalOpen(false)} title="Importa / Esporta CSV" size="lg">
            <button
              onClick={() => {
                const csvContent = [
                  ['name', 'description', 'quantity'],
                  ...items.map(item => [item.name, item.description ?? '', item.quantity.toString()])
                ]
                  .map(e => e.map(v => `"${v.replace(/"/g, '""')}"`).join(','))
                  .join('\n');
                const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement("a");
                link.setAttribute("href", url);
                link.setAttribute("download", `${inventory?.name || 'inventory'}.csv`);
                link.click();
              }}
              className={`${adminButton.secondary} w-full`}
            >
              Esporta in CSV
            </button>

            <label className="block space-y-1 text-sm font-medium">
              <span>Modalità importazione</span>
              <select
                value={importMode}
                onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')}
                className={adminControl}
              >
                <option value="merge">Unisci per nome</option>
                <option value="replace">Sostituisci completamente</option>
              </select>
            </label>
            <label className="block space-y-1 text-sm font-medium">
              <span>Importa da file CSV</span>
              <input
              type="file"
              accept=".csv"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const text = await file.text();
                handleCSVImport(text);
                setIsShareModalOpen(false);
              }}
                className={`${adminControl} py-2`}
              />
            </label>

            <div>
              <label className="block space-y-1 text-sm font-medium">
              <span>Importa da testo</span>
              <textarea
                placeholder="Incolla qui il CSV"
                rows={4}
                className={`${adminControl} py-2`}
                value={csvTextarea}
                onChange={(e) => setCsvTextarea(e.target.value)}
              />
              </label>
              <button
                onClick={() => {
                  handleCSVImport(csvTextarea);
                  setCsvTextarea('');
                  setIsShareModalOpen(false);
                }}
                className={`${adminButton.primary} mt-2`}
              >
                Importa da testo
              </button>
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => setIsShareModalOpen(false)}
                className={adminButton.secondary}
              >
                Chiudi
              </button>
            </div>
      </AppDialog>

      <HistoryModal
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        onRollback={async () => {
          // Refresh inventory and items after rollback
          if (!inventory) return;
          const getById = isInventory ? getInventoryById : getChecklistById;
          const getItems = isInventory ? getInventoryItems : getChecklistItems;
          const updated = await getById(inventory.id);
          if (updated) setInventory(updated);
          const refreshed = await getItems(inventory.id);
          if (refreshed) setItems(refreshed);
        }}
        entityType={isInventory ? "inventory" : "checklist"}
        entityId={inventory?.id || 0}
        entityName={inventory?.name || ""}
      />
      {isAddFromInventoryOpen && inventory && (
        <AddFromInventoryDialog listId={inventory.id} onClose={() => setIsAddFromInventoryOpen(false)} />
      )}
      {deleteError && <div role="alert" className="fixed bottom-20 left-4 z-50 rounded-xl bg-red-700 p-3 text-white">{deleteError} <button type="button" onClick={() => setDeleteError('')} aria-label="Chiudi errore">×</button></div>}
      {deleteTargets && <ConfirmDialog
        open
        title="Elimina oggetti"
        message={`Eliminare ${deleteTargets.length} ${deleteTargets.length === 1 ? 'oggetto selezionato' : 'oggetti selezionati'}?`}
        onClose={() => setDeleteTargets(null)}
        onConfirm={() => {
          const targets = deleteTargets;
          setDeleteTargets(null);
          setDeleteError('');
          setDeletingItems(true);
          void (async () => {
            const deleted: number[] = [];
            try {
              for (const target of targets) {
                await deleteItem(target);
                deleted.push(target);
              }
              setItems(previous => previous.filter(item => !deleted.includes(item.id)));
              const getItems = isInventory ? getInventoryItems : getChecklistItems;
              if (inventory) setItems(await getItems(inventory.id));
              setIsEditMode(false);
              setIsMoreActionsOpen(false);
            } catch {
              setDeleteError(deleted.length === targets.length
                ? 'Oggetti eliminati, ma aggiornamento elenco non riuscito. Ricarica la pagina.'
                : `Eliminazione interrotta: ${deleted.length} ${deleted.length === 1 ? 'oggetto eliminato' : 'oggetti eliminati'}. Riprova.`);
            } finally {
              setItems(previous => previous.filter(item => !deleted.includes(item.id)));
              setSelectedItems(previous => previous.filter(id => !deleted.includes(id)));
              setDeletingItems(false);
            }
          })();
        }}
      />}
    </div>
  );
}
