import { useState, useEffect, useContext, useMemo, ReactNode, useCallback } from 'react';
import { ItemVersion, InventoryVersion } from '../types';
import {
  getItemHistory,
  rollbackItem,
  getInventoryHistory,
  rollbackInventory,
  getChecklistHistory,
  rollbackChecklist,
  deleteItemHistoryVersion,
  deleteItemHistoryVersions,
  deleteInventoryHistoryVersion,
  deleteInventoryHistoryVersions,
  deleteChecklistHistoryVersion,
  deleteChecklistHistoryVersions,
} from '../api';
import { AuthContext } from '../auth-context-instance';
import { parseDiffEntries } from '../utils/auditDiff';
import ConfirmDialog from './ConfirmDialog';
import AppDialog from './AppDialog';
import { adminButton } from './adminStyles';
import { formatDateTime } from '../utils/dateTime';

interface HistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRollback?: () => void;
  entityType: 'item' | 'inventory' | 'checklist';
  itemContainerType?: 'INVENTORY' | 'CHECKLIST';
  entityId: number;
  entityName: string;
}

export function HistoryModal({
  isOpen,
  onClose,
  onRollback,
  entityType,
  itemContainerType,
  entityId,
  entityName,
}: HistoryModalProps) {
  const authContext = useContext(AuthContext);
  const user = authContext?.user;
  const isAdmin = user?.role?.name === 'admin';
  const canRollback = Boolean(user?.role?.name && user.role.name !== 'viewer');
  const [versions, setVersions] = useState<(ItemVersion | InventoryVersion)[]>([]);
    const displayedVersions = useMemo(
      () => [...versions].sort((a, b) => b.version_num - a.version_num),
      [versions]
    );

    const latestVersionNum = useMemo(
      () => (versions.length > 0 ? Math.max(...versions.map((v) => v.version_num)) : null),
      [versions]
    );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedVersionNums, setSelectedVersionNums] = useState<number[]>([]);
  const [confirmation, setConfirmation] = useState<
    | { action: 'rollback'; version: number }
    | { action: 'delete'; version: number }
    | { action: 'deleteSelected'; versions: number[] }
    | null
  >(null);

  const describeVersion = (version: ItemVersion | InventoryVersion): { label: string; content: ReactNode }[] => {
    if (version.operation === 'CREATE') {
      return [{ label: 'Azione', content: 'Record creato' }];
    }
    if (version.operation === 'DELETE') {
      return [{ label: 'Azione', content: 'Record eliminato' }];
    }

    if (!version.diff) {
      return [{ label: 'Modifiche', content: 'Nessuna modifica dettagliata disponibile' }];
    }

    const isChecklistQuantity =
      version.operation === 'UPDATE' &&
      entityType === 'item' &&
      itemContainerType === 'CHECKLIST';

    const entries = parseDiffEntries(version.diff, isChecklistQuantity);
    if (entries.length === 0) {
      return [{ label: 'Modifiche', content: 'Nessuna modifica rilevata' }];
    }

    return entries.map((entry) => ({
      label: entry.label,
      content: entry.formattedChange,
    }));
  };

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let data;
      if (entityType === 'item') {
        data = await getItemHistory(entityId);
      } else if (entityType === 'inventory') {
        data = await getInventoryHistory(entityId);
      } else {
        data = await getChecklistHistory(entityId);
      }
      setVersions(data);
      setSelectedVersionNums([]);
    } catch (err) {
      setError('Errore nel caricamento della cronologia');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [entityId, entityType]);

  useEffect(() => {
    if (!isOpen) {
      setConfirmation(null);
      return;
    }
    fetchHistory();
  }, [isOpen, fetchHistory]);

  const handleRollback = async (versionNum: number) => {
    try {
      if (entityType === 'item') {
        await rollbackItem(entityId, versionNum);
      } else if (entityType === 'inventory') {
        await rollbackInventory(entityId, versionNum);
      } else {
        await rollbackChecklist(entityId, versionNum);
      }
      
      if (onRollback) onRollback();
      onClose();
    } catch (err) {
      setError('Errore nel ripristino della versione');
      console.error(err);
    }
  };

  const toggleVersionSelection = (versionNum: number) => {
    setSelectedVersionNums((prev) =>
      prev.includes(versionNum)
        ? prev.filter((v) => v !== versionNum)
        : [...prev, versionNum]
    );
  };

  const handleDeleteSingle = async (versionNum: number) => {
    try {
      if (entityType === 'item') {
        await deleteItemHistoryVersion(entityId, versionNum);
      } else if (entityType === 'inventory') {
        await deleteInventoryHistoryVersion(entityId, versionNum);
      } else {
        await deleteChecklistHistoryVersion(entityId, versionNum);
      }
      await fetchHistory();
      if (onRollback) onRollback();
    } catch (err) {
      setError('Errore durante la cancellazione della versione');
      console.error(err);
    }
  };

  const handleDeleteSelected = async (versionNums: number[]) => {
    try {
      if (entityType === 'item') {
        await deleteItemHistoryVersions(entityId, versionNums);
      } else if (entityType === 'inventory') {
        await deleteInventoryHistoryVersions(entityId, versionNums);
      } else {
        await deleteChecklistHistoryVersions(entityId, versionNums);
      }
      await fetchHistory();
      if (onRollback) onRollback();
    } catch (err) {
      setError('Errore durante la cancellazione massiva');
      console.error(err);
    }
  };

  const operationBadge = (op: string) => {
    const colors: { [key: string]: string } = {
      'CREATE': 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
      'UPDATE': 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
      'DELETE': 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
    };
    return colors[op] || '';
  };

  return (
    <AppDialog open={isOpen} onClose={onClose} title={`Cronologia: ${entityName}`} size="2xl" scrollable closeLabel="Chiudi cronologia"
      footer={<button
        onClick={onClose}
        className={`${adminButton.secondary} w-full`}
      >Chiudi</button>}
    >
            {loading && <div className="text-center text-gray-500">Caricamento...</div>}
            {error && <div className="text-center text-red-500 mb-4">{error}</div>}

            {!loading && versions.length > 0 && (
              <div className="space-y-3">
                {isAdmin && (
                      <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:justify-end">
                    <button
                      onClick={() => setSelectedVersionNums(displayedVersions.map((v) => v.version_num))}
                      className={`${adminButton.secondary} w-full sm:w-auto`}
                    >
                      Seleziona tutte
                    </button>
                    <button
                      onClick={() => setSelectedVersionNums([])}
                      className={`${adminButton.secondary} w-full sm:w-auto`}
                    >
                      Deseleziona
                    </button>
                    <button
                      onClick={() => setConfirmation({ action: 'deleteSelected', versions: [...selectedVersionNums] })}
                      disabled={selectedVersionNums.length === 0}
                      className={`${adminButton.danger} col-span-2 w-full sm:col-span-1 sm:w-auto`}
                    >
                      Elimina selezionate ({selectedVersionNums.length})
                    </button>
                  </div>
                )}

                {displayedVersions.map((version) => (
                  <div
                    key={version.version_num}
                    className="border rounded-lg p-4 dark:border-gray-700 dark:bg-gray-800"
                  >
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          {isAdmin && (
                            <input
                              type="checkbox"
                              checked={selectedVersionNums.includes(version.version_num)}
                              onChange={() => toggleVersionSelection(version.version_num)}
                              className="w-4 h-4"
                              title={`Seleziona versione v${version.version_num}`}
                            />
                          )}
                          <span className={`px-2 py-1 rounded text-sm font-semibold ${operationBadge(version.operation)}`}>
                            {version.operation}
                          </span>
                          <span className="text-sm font-mono bg-gray-200 dark:bg-gray-700 px-2 py-1 rounded">
                            v{version.version_num}
                          </span>
                        </div>
                        <div className="text-sm text-gray-600 dark:text-gray-400 mb-2">
                          <p>
                            da <strong>{version.changed_by_username || 'Sconosciuto'}</strong> il{' '}
                            <time>{formatDateTime(version.changed_at)}</time>
                          </p>
                        </div>

                        <div className="text-xs bg-gray-50 dark:bg-gray-700/40 rounded p-3 space-y-1">
                          {describeVersion(version).map((entry, entryIdx) => (
                            <p key={entryIdx} className="text-gray-700 dark:text-gray-200">
                              <span className="font-semibold">{entry.label}:</span> {entry.content}
                            </p>
                          ))}
                        </div>
                      </div>

                      <div className="flex w-full gap-2 sm:w-auto sm:items-center">
                        {canRollback && version.operation !== 'DELETE' && version.version_num !== latestVersionNum && (
                          <button
                            onClick={() => setConfirmation({ action: 'rollback', version: version.version_num })}
                            className={`${adminButton.primary} flex-1 sm:flex-none sm:whitespace-nowrap`}
                          >
                            Ripristina
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            onClick={() => setConfirmation({ action: 'delete', version: version.version_num })}
                            className={`${adminButton.danger} flex-1 sm:flex-none sm:whitespace-nowrap`}
                          >
                            Elimina
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!loading && versions.length === 0 && (
              <div className="text-center text-gray-500">Nessuna cronologia disponibile</div>
            )}
      <ConfirmDialog
        open={isOpen && confirmation !== null}
        title={confirmation?.action === 'rollback' ? 'Ripristina versione' : 'Elimina versioni'}
        message={confirmation?.action === 'rollback'
          ? `Vuoi ripristinare la versione ${confirmation.version}?`
          : confirmation?.action === 'delete'
            ? `Vuoi eliminare la versione v${confirmation.version}?`
            : `Vuoi eliminare ${confirmation?.versions.length ?? 0} versioni selezionate?`}
        confirmLabel={confirmation?.action === 'rollback' ? 'Ripristina' : 'Elimina'}
        onClose={() => setConfirmation(null)}
        onConfirm={() => {
          if (!confirmation) return;
          setConfirmation(null);
          if (confirmation.action === 'rollback') void handleRollback(confirmation.version);
          else if (confirmation.action === 'delete') void handleDeleteSingle(confirmation.version);
          else void handleDeleteSelected(confirmation.versions);
        }}
      />
    </AppDialog>
  );
}
