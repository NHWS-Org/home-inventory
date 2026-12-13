type SelectionItem = {
  id: number;
  name: string;
  quantity: number;
  detail?: string;
  displayQuantity?: number;
  barcodeCount?: number;
};

type Props = {
  items: SelectionItem[];
  onSelect: (id: number) => void;
  emptyMessage: string;
  loading?: boolean;
  selectedId?: number | null;
  inventoryStock?: boolean;
  limit?: number;
};

export default function ItemSelectionList({
  items, onSelect, emptyMessage, loading = false, selectedId, inventoryStock = false, limit,
}: Props) {
  const sortedItems = [...items].sort((a, b) =>
    (inventoryStock ? Number(a.quantity === 0) - Number(b.quantity === 0) : 0) || a.name.localeCompare(b.name),
  ).slice(0, limit);
  return (
    <ul className="mb-3 max-h-56 overflow-y-auto rounded-xl border border-gray-200 dark:border-gray-700">
      {loading ? (
        <li className="p-3 text-sm text-gray-500 dark:text-gray-400">Caricamento inventari e item…</li>
      ) : sortedItems.length === 0 ? (
        <li className="p-3 text-sm text-gray-500 dark:text-gray-400">{emptyMessage}</li>
      ) : sortedItems.map((item) => {
        const selected = selectedId === item.id;
        const outOfStock = inventoryStock && item.quantity === 0;
        return (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onSelect(item.id)}
              aria-pressed={selectedId !== undefined ? selected : undefined}
              className={`flex min-h-12 w-full items-center justify-between gap-2 px-3 py-2 text-left ${
                selected ? 'bg-blue-600 text-white' : outOfStock
                  ? 'text-gray-400 hover:bg-gray-100 dark:text-gray-500 dark:hover:bg-gray-700'
                  : 'text-gray-900 hover:bg-gray-100 dark:text-gray-100 dark:hover:bg-gray-700'
              }`}
            >
              <span className="min-w-0">
                <span className="block truncate">{item.name}{(item.barcodeCount ?? 0) > 0 && <span className="ml-2 text-xs">🏷️ {item.barcodeCount}</span>}</span>
                {item.detail && <span className="block truncate text-xs">{item.detail}</span>}
              </span>
              {item.displayQuantity != null && <span className="whitespace-nowrap text-sm">{item.displayQuantity}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
