import { useEffect, useState, useRef, useContext } from 'react'
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import {
  // Inventory related imports
  createInventory,
  deleteInventory,
  getInventories,
  getSharableUsers as getInventorySharableUsers,
  getAllGroups as getAllInventoryGroups, 
  shareInventoryWithUser,
  unshareInventoryWithUser,
  shareInventoryWithGroup,
  unshareInventoryFromGroup,
  getInventoryUserShares,
  getInventoryGroupShares, 
  updateInventoryName,
  // Checklist related imports
  createChecklist,
  deleteChecklist,
  getChecklists,
  getSharableUsers as getChecklistSharableUsers,
  getAllGroups as getAllChecklistGroups,
  shareChecklistWithUser,
  unshareChecklistWithUser,
  shareChecklistWithGroup,
  unshareChecklistFromGroup,
  getChecklistUserShares,
  getChecklistGroupShares,
  updateChecklistName
} from '../api';
import { AuthContext } from '../auth-context'
import { InventoryWithMatches, ChecklistWithMatches } from "../types"
import InventoryQrDialog from '../components/InventoryQrDialog'
import AppDialog from '../components/AppDialog'
import ConfirmDialog from '../components/ConfirmDialog'
import { adminButton, adminControl } from '../components/adminStyles'
import { FiGrid } from 'react-icons/fi'
import { scrollPageToTop } from '../utils/scrollPageToTop'
import MobileItemFilters from '../components/MobileItemFilters'
import { useDesktopLayout } from '../useDesktopLayout'
import { renderHighlightedText } from '../utils/highlightText'
import { sortContainers } from '../utils/containerNavigation'
import { getErrorMessage } from '../utils/errorMessages'
import { formatDateTime } from '../utils/dateTime'

function NewItemModal({ isOpen, onClose, onCreate, isInventory }: {
  isOpen: boolean
  onClose: () => void
  onCreate: (name: string) => void
  isInventory: boolean
}) {
  const [name, setName] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

    useEffect(() => {
      if (isOpen) {
        setTimeout(() => inputRef.current?.focus(), 0)
      }
    }, [isOpen])

    const handleSubmit = (e?: React.FormEvent) => {
      if (e) e.preventDefault()
      if (name.trim()) {
        onCreate(name.trim())
        setName('')
        onClose()
      }
    }
  return (
    <AppDialog open={isOpen} onClose={onClose} title={isInventory ? 'Nuovo Inventario' : 'Nuova lista'}>
          <form onSubmit={handleSubmit}>
            <input
              type="text"
              placeholder={isInventory ? 'Nome inventario' : 'Nome lista'}
              aria-label={isInventory ? 'Nome inventario' : 'Nome lista'}
              value={name}
              onChange={e => setName(e.target.value)}
              onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleSubmit()
                  }
                }}
              ref={inputRef}
              className={`${adminControl} mb-4`}
            />
            <div className="flex justify-end space-x-2">
              <button type="button" onClick={onClose} className={adminButton.secondary}>Annulla</button>
              <button type="submit" className={adminButton.primary}>Crea</button>
            </div>
          </form>
    </AppDialog>
  )
}

function EditNameModal({ isOpen, onClose, onSave, name, onNameChange }: {
  isOpen: boolean;
  onClose: () => void;
  onSave: (name: string) => void;
  name: string;
  onNameChange: (value: string) => void;
}) {
  return (
    <AppDialog open={isOpen} onClose={onClose} title="Modifica nome">
          <form onSubmit={e => { e.preventDefault(); onSave(name); }}>
            <input
              type="text"
              aria-label="Nome"
              className={`${adminControl} mb-4`}
              value={name}
              onChange={e => onNameChange(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className={adminButton.secondary}>Chiudi</button>
              <button type="submit" className={adminButton.primary}>Salva</button>
            </div>
          </form>
    </AppDialog>
  );
}

export default function GenericListPage() {
  const desktop = useDesktopLayout();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialFilter = searchParams.get('filtro') || '';
  const authContext = useContext(AuthContext);
  const user = authContext?.user;
  const isAdmin = user?.role?.name === 'admin';
  const isModerator = user?.role?.name === 'moderator';
  const canEdit = Boolean(user?.role?.name && user.role.name !== 'viewer');
  const canManage = Boolean(isAdmin || isModerator);
  const basePath = location.pathname.split("/")[1] as 'inventories' | 'checklists';
  const isInventory = basePath === 'inventories';
  //const isChecklist = basePath === 'checklists';
  const [items, setItems] = useState<(InventoryWithMatches | ChecklistWithMatches)[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  // Stati per la modale di modifica
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [itemBeingEdited, setItemBeingEdited] = useState<InventoryWithMatches | ChecklistWithMatches | null>(null);
  const [editedName, setEditedName] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [selectedItems, setSelectedItems] = useState<number[]>([]);
  const [deleteTargets, setDeleteTargets] = useState<number[] | null>(null);
  const [sortBy, setSortBy] = useState<'name' | 'date' | 'item_count' | 'created'>(
    () => {
      const stored = localStorage.getItem(isInventory ? 'inventory_sortBy' : 'checklist_sortBy');
      if (stored === 'name' || stored === 'date' || stored === 'item_count' || stored === 'created') return stored;
      return 'created';
    }
  );
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(
    () => {
      const stored = localStorage.getItem(isInventory ? 'inventory_sortOrder' : 'checklist_sortOrder');
      if (stored === 'asc' || stored === 'desc') return stored;
      return 'asc';
    }
  );
  const [searchQuery, setSearchQuery] = useState(initialFilter);
  const [message, setMessage] = useState<string>("");
  const [messageType, setMessageType] = useState<"success" | "error" | "">("");

  // Stati per la gestione accessi
  const [permissionsTarget, setPermissionsTarget] = useState<InventoryWithMatches | ChecklistWithMatches | null>(null);
  const [allUsers, setAllUsers] = useState<string[]>([]);
  const [allGroups, setAllGroups] = useState<{ id: number; name: string }[]>([]);
  const [selectedUser, setSelectedUser] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [accessUsers, setAccessUsers] = useState<{ username: string; role?: { name: string } }[]>([]);
  const [accessGroups, setAccessGroups] = useState<{ name: string; role?: { name: string } }[]>([]);
  const [qrTarget, setQrTarget] = useState<{ name: string; path: string } | null>(null);

  useEffect(() => {
    let isCurrentRequest = true;
    //setLoading(true);
    const fetchData = async () => {
      try {
        const query = searchQuery.trim();
        const res = isInventory
          ? await getInventories(query.length > 0 ? query : undefined)
          : await getChecklists(query.length > 0 ? query : undefined);
        if (isCurrentRequest) setItems(res);
      } catch (err) {
        if (isCurrentRequest) {
          setError(getErrorMessage(err, 'Errore sconosciuto'));
        }
      } finally {
        if (isCurrentRequest) setLoading(false);
      }
    };
    fetchData();
    return () => {
      isCurrentRequest = false;
    };
  }, [searchQuery, isInventory]);

  const handleClick = (id: number) => {
    const query = searchQuery.trim();
    navigate(`/${basePath}/${id}${query ? `?filtro=${encodeURIComponent(query)}` : ''}`, {
      state: { containerNavigation: { basePath, filter: query, containers: getSortedItems().map(({ id, name }) => ({ id, name })) } },
    });
  }

  const getSortedItems = () => sortContainers(items, sortBy, sortOrder);

  const showMessage = (text: string, type: "success" | "error") => {
    setMessage(text);
    setMessageType(type);
    const timeout = setTimeout(() => {
      setMessage("");
      setMessageType("");
    }, type === "success" ? 5000 : 10000);
    return () => clearTimeout(timeout);
  };

  // Funzione per aprire il dialog di gestione accessi (utenti/gruppi)
  const openAccessModal = async (item: InventoryWithMatches | ChecklistWithMatches) => {
    if (isInventory) {
      const allUsersList = await getInventorySharableUsers(item.id);
      const allGroupsList = await getAllInventoryGroups();
      setAllUsers((allUsersList as { username: string; role?: { name: string } }[])
        .filter(u => u.role?.name !== 'admin')
        .map(u => u.username));
      setAllGroups((allGroupsList as { id: number, name: string }[]).map(g => ({ id: g.id, name: g.name })));
      setPermissionsTarget(item);
      try {
        const [userList, groupList] = await Promise.all([
          getInventoryUserShares(item.id),
          getInventoryGroupShares(item.id)
        ]);
        setAccessUsers(userList as { username: string; role?: { name: string } }[]);
        setAccessGroups((groupList as string[]).map(name => ({ name })));
      } catch (err) {
        console.error("Errore caricamento accessi inventario:", err);
      }
    } else {
      const allUsersList = await getChecklistSharableUsers(item.id);
      const allGroupsList = await getAllChecklistGroups();
      setAllUsers((allUsersList as { username: string; role?: { name: string } }[])
        .filter(u => u.role?.name !== 'admin')
        .map(u => u.username));
      setAllGroups((allGroupsList as { id: number, name: string }[]).map(g => ({ id: g.id, name: g.name })));
      setPermissionsTarget(item);
      try {
        const [userList, groupList] = await Promise.all([
          getChecklistUserShares(item.id),
          getChecklistGroupShares(item.id)
        ]);
        setAccessUsers(userList as { username: string; role?: { name: string } }[]);
        setAccessGroups((groupList as string[]).map(name => ({ name })));
      } catch (err) {
        console.error("Errore caricamento accessi lista:", err);
      }
    }
  };

  // Funzione per aprire la modale di modifica
  const openEditModal = (item: InventoryWithMatches | ChecklistWithMatches) => {
    setItemBeingEdited(item);
    setEditedName(item.name);
    setIsEditModalOpen(true);
  };

  // Funzione per salvare la modifica
  const handleEditSave = async (name: string) => {
    if (!itemBeingEdited) return;
    try {
      if (isInventory) {
        await updateInventoryName(itemBeingEdited.id, name);
      } else {
        await updateChecklistName(itemBeingEdited.id, name);
      }
      setItems(prev => prev.map(i => i.id === itemBeingEdited.id ? { ...i, name } : i));
      setIsEditModalOpen(false);
      setItemBeingEdited(null);
      showMessage('Nome aggiornato con successo!', 'success');
    } catch {
      showMessage('Errore durante l\'aggiornamento del nome', 'error');
    }
  };

  if (loading) return <p>Caricamento...</p>;
  if (error) return <p>Errore: {error}</p>;

  const actions = (
    <div className={desktop
      ? 'relative mb-2 flex flex-wrap justify-end gap-2'
      : 'fixed bottom-[calc(env(safe-area-inset-bottom)+4.5rem)] left-1/2 z-40 flex -translate-x-1/2 flex-row gap-2 rounded-2xl bg-white/90 p-1 shadow-lg backdrop-blur dark:bg-gray-900/90'}>
      {editMode && selectedItems.length > 0 && (
        <button onClick={async () => {
          const deletableIds = items.filter(inv => selectedItems.includes(inv.id) && inv.item_count === 0).map(inv => inv.id);
          const nonDeletable = items.filter(inv => selectedItems.includes(inv.id) && inv.item_count > 0);
          if (deletableIds.length === 0 && nonDeletable.length > 0) {
            showMessage((isInventory ? 'Puoi eliminare solo inventari vuoti.' : 'Puoi eliminare solo liste vuote.'), 'error');
            return;
          }
          setDeleteTargets(deletableIds);
        }} className="flex h-10 min-w-12 items-center justify-center rounded-xl bg-red-600 px-3 py-2 text-white shadow-lg hover:bg-red-700">
          <span className="inline md:hidden">🗑️ </span>
          <span className="hidden md:inline">Elimina </span>
        </button>
      )}
      {canEdit && (
        <>
          <button onClick={() => setIsModalOpen(true)} className="flex h-10 min-w-12 items-center justify-center rounded-xl bg-blue-500 px-3 py-2 text-white shadow-lg hover:bg-blue-600">
            <span className="inline md:hidden">➕</span>
            <span className="hidden md:inline">Nuovo</span>
          </button>
          <button onClick={() => { setEditMode((prev) => !prev); setSelectedItems([]); }}
            className={desktop ? 'flex h-10 min-w-12 items-center justify-center rounded-xl border border-gray-300 px-3 py-2 dark:border-gray-600' : `flex h-10 min-w-12 items-center justify-center rounded-xl px-3 py-2 text-white shadow-lg ${editMode ? 'bg-yellow-700' : 'bg-yellow-500 hover:bg-yellow-600'}`}>
            <span className="inline md:hidden">{editMode ? '✖️' : '✏️'}</span>
            <span className="hidden md:inline">{editMode ? 'Chiudi' : 'Modifica'}</span>
          </button>
        </>
      )}
      <button type="button" onClick={(event) => scrollPageToTop(event.currentTarget)} aria-label="Torna in cima alla pagina" title="Torna in cima alla pagina"
        className={desktop ? 'flex h-10 min-w-12 items-center justify-center rounded-xl border border-gray-300 px-3 py-2 text-sm dark:border-gray-600' : 'flex h-10 min-w-12 items-center justify-center rounded-xl bg-gray-600 px-3 py-2 text-lg text-white shadow-lg hover:bg-gray-700'}>
        <span aria-hidden="true">↑</span>
        <span className="ml-1 hidden md:inline">In cima</span>
      </button>
    </div>
  );

  return (
    <div className="p-4">
      <div className="hidden justify-between items-center mb-4 md:flex">
        <h1 className="hidden text-2xl font-bold md:block">{isInventory ? 'Inventari' : 'Liste'}</h1>
      </div>
      {desktop && actions}
        <div className="sticky top-0 z-20 bg-white dark:bg-gray-900">
          <MobileItemFilters
          search={searchQuery}
          onSearch={setSearchQuery}
          placeholder="Cerca per oggetto…"
          sortBy={sortBy}
          sortOptions={[
            { value: 'name', label: 'Nome' },
            { value: 'date', label: 'Data modifica' },
            { value: 'created', label: 'Data creazione' },
            { value: 'item_count', label: 'Numero di oggetti' },
          ]}
          onSortBy={(value) => { localStorage.setItem(isInventory ? 'inventory_sortBy' : 'checklist_sortBy', value); setSortBy(value); }}
          sortOrder={sortOrder}
          onSortOrder={(value) => { localStorage.setItem(isInventory ? 'inventory_sortOrder' : 'checklist_sortOrder', value); setSortOrder(value); }}
          onReset={() => { setSearchQuery(''); setSelectedItems([]); }}
          selectionActions={editMode ? (
            <div className="flex gap-2">
              <button type="button" onClick={() => setSelectedItems(items.map(item => item.id))} className="min-h-11 flex-1 rounded-xl bg-blue-500 px-2 text-sm text-white">Seleziona tutti</button>
              <button type="button" onClick={() => setSelectedItems([])} className="min-h-11 flex-1 rounded-xl bg-gray-500 px-2 text-sm text-white">Deseleziona tutti</button>
            </div>
          ) : undefined}
          />
        </div>
      {canEdit && (
        <>
          <NewItemModal
            isOpen={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            onCreate={async (name) => {
              try {
                const newItem = isInventory
                  ? await createInventory(name) as unknown as InventoryWithMatches
                  : await createChecklist(name) as unknown as ChecklistWithMatches;
                if (!newItem?.id) {
                  showMessage('Errore nella risposta del server.', 'error');
                  return;
                }
                setItems((prev) => [...prev, newItem]);
                showMessage(isInventory ? 'Inventario creato con successo!' : 'Lista creata con successo!', 'success');
              } catch (error) {
                showMessage(isInventory ? "Errore durante la creazione dell'inventario" : "Errore durante la creazione della lista", 'error');
                console.error('Errore durante la creazione:', error);
              }
            }}
            isInventory={isInventory}
          />
        </>
      )}
      {items.length === 0 ? (
        <p>{isInventory ? 'Nessun inventario disponibile.' : 'Nessuna lista disponibile.'}</p>
      ) : (
        <ul className="space-y-2">
          {getSortedItems().map((inv) => (
            <li
              key={inv.id}
              className={`relative p-2 sm:p-4 border rounded shadow cursor-pointer flex justify-between items-center text-black dark:text-white ${
                selectedItems.includes(inv.id)
                  ? "bg-yellow-100"
                  : "hover:bg-gray-100 dark:hover:bg-gray-600"
              }`}
              onClick={() => {
                if (editMode) {
                  setSelectedItems((prev) =>
                    prev.includes(inv.id)
                      ? prev.filter((id) => id !== inv.id)
                      : [...prev, inv.id]
                  );
                } else {
                  handleClick(inv.id);
                }
              }}
            > 
              {editMode ? (
                <div className="flex justify-between items-center w-full">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between flex-grow gap-2">
                    <div className="flex items-center gap-2">
                      <h2 className={`text-lg font-semibold ${selectedItems.includes(inv.id) ? "dark:text-black" : "" }`}>{inv.name}</h2>
                    </div>
                    <p className="text-sm text-gray-500 dark:ext-gray-300 sm:ml-4 text-right sm:text-right w-full sm:w-auto">
                      Creatore: {inv.owner.username} | Oggetti: {inv.item_count} | Ultima modifica: {formatDateTime(inv.data_mod)}{" "}
                      <span className="whitespace-nowrap">· v{inv.version_num}</span>
                    </p>
                    {canManage && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openAccessModal(inv);
                      }}
                    className="ml-4 px-3 py-1 bg-green-500 text-white rounded hover:bg-green-700 text-sm"
                    >
                      <span className="inline md:hidden">🔐</span>
                      <span className="hidden md:inline">Accessi</span>
                    </button>
                  )}
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      openEditModal(inv);
                    }}
                    className="ml-4 px-3 py-1 bg-blue-500 text-white rounded hover:bg-blue-600 text-sm"
                  >
                    <span className="inline md:hidden">✏️</span>
                    <span className="hidden md:inline">Modifica</span>
                  </button>
                </div>
              ) : (
                <div className="flow-root min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      setQrTarget({ name: inv.name, path: `/${basePath}/${inv.id}` });
                    }}
                    className="float-right mb-1 ml-3 grid h-11 w-11 place-items-center rounded-xl bg-indigo-600 text-xl text-white hover:bg-indigo-700 sm:flex sm:w-auto sm:items-center sm:justify-center sm:px-3 sm:text-sm"
                    aria-label={`Mostra QR code per ${inv.name}`}
                    title={`Mostra QR code per ${inv.name}`}
                  >
                    <FiGrid className="sm:hidden" aria-hidden="true" />
                    <span className="hidden sm:inline">QR code</span>
                  </button>
                  <h2 className="break-words text-base font-semibold [overflow-wrap:anywhere] sm:text-lg">
                    {inv.name}
                  </h2>
                  <p className="mt-1 text-xs text-gray-500 sm:text-sm">
                    Creatore: {inv.owner.username} | Oggetti: {inv.item_count} | Ultima modifica: {formatDateTime(inv.data_mod)}{" "}
                    <span className="whitespace-nowrap">· v{inv.version_num}</span>
                  </p>
                  {inv.matching_items && inv.matching_items.length > 0 && (
                    <div className="clear-both mt-2 p-2 border rounded bg-yellow-50">
                      <p className="text-xs font-medium text-gray-700">Corrispondenze trovate:</p>
                      <ul className="text-sm list-disc list-inside dark:text-black">
                        {inv.matching_items.map((item: {
                          id: number;
                          name: string;
                          description: string;
                          quantity: number;
                          username_ins?: string;
                          username_mod?: string | null;
                          highlighted?: {
                            name: string;
                            description?: string | null;
                            metadata_text?: Array<{
                              definition_label: string;
                              value_text: string;
                            }>;
                          };
                        }) => (
                          <li key={item.id}>
                            <span>
                              {item.quantity}x {renderHighlightedText(item.highlighted?.name || item.name)}
                            </span>
                            {item.highlighted?.description && item.highlighted.description.trim() && (
                              <>
                                {' – '}
                                <span className="text-gray-500">
                                  {renderHighlightedText(item.highlighted.description)}
                                </span>
                              </>
                            )}
                            {item.highlighted?.metadata_text && item.highlighted.metadata_text.length > 0 && (
                              <ul className="ml-4 mt-1 list-disc text-xs text-gray-600 dark:text-gray-700">
                                {item.highlighted.metadata_text.map((metadata, index) => (
                                  <li key={`${item.id}-meta-${index}`}>
                                    <span>
                                      {metadata.definition_label}: {renderHighlightedText(metadata.value_text)}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {!desktop && actions}
      {message && (
        <div
          className={`fixed z-50 p-3 rounded shadow-lg text-white transition-opacity duration-1000 ${
            messageType === "success" ? "bg-green-500" : "bg-red-500"
          } ${
            window.innerWidth < 768
              ? "bottom-4 left-1/2 transform -translate-x-1/2"
              : "top-4 left-1/2 transform -translate-x-1/2"
          }`}
        >
          {message}
        </div>
      )}
      {qrTarget && <InventoryQrDialog name={qrTarget.name} path={qrTarget.path} onClose={() => setQrTarget(null)} />}
      <ConfirmDialog
        open={deleteTargets !== null}
        title="Elimina elementi"
        message={`Eliminare ${deleteTargets?.length ?? 0} ${isInventory ? 'inventari' : 'liste'} vuoti selezionati?`}
        onClose={() => setDeleteTargets(null)}
        onConfirm={() => {
          const targets = deleteTargets ?? [];
          setDeleteTargets(null);
          void (async () => {
            const deleted: number[] = [];
            try {
              for (const id of targets) {
                if (isInventory) await deleteInventory(id);
                else await deleteChecklist(id);
                deleted.push(id);
              }
              setSelectedItems([]);
              setEditMode(false);
              showMessage('Eliminazione completata.', 'success');
            } catch {
              setSelectedItems((previous) => previous.filter((id) => !deleted.includes(id)));
              showMessage(`Eliminazione interrotta: ${deleted.length} elementi eliminati. Riprova.`, 'error');
            } finally {
              setItems((previous) => previous.filter((item) => !deleted.includes(item.id)));
            }
          })();
        }}
      />
      {/* Dialog per la gestione accessi */}
      {permissionsTarget && (
        <AppDialog open onClose={() => setPermissionsTarget(null)} title={`Gestione Accessi – ${permissionsTarget.name}`} size="xl">
              <div className="mb-4">
                <label className="block font-medium mb-1">Utenti con accesso:</label>
                <ul className="mb-2">
                  {accessUsers.map(u => (
                    <li key={u.username} className="flex items-center gap-2">
                      <span>{u.username}</span>
                      <span className="text-xs text-gray-500">({u.role?.name})</span>
                      <button
                        className={adminButton.danger}
                        onClick={async () => {
                          if (isInventory) await unshareInventoryWithUser(permissionsTarget!.id, u.username);
                          else await unshareChecklistWithUser(permissionsTarget!.id, u.username);
                          setAccessUsers(prev => prev.filter(x => x.username !== u.username));
                        }}
                      >Rimuovi</button>
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2 mb-2">
                  <select
                    value={selectedUser}
                    aria-label="Seleziona utente"
                    onChange={e => setSelectedUser(e.target.value)}
                    className={adminControl}
                  >
                    <option value="">Seleziona utente</option>
                    {allUsers.filter(u => !accessUsers.some(a => a.username === u)).map(u => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                  <button
                    className={adminButton.primary}
                    onClick={async () => {
                      if (!selectedUser) return;
                      if (isInventory) await shareInventoryWithUser(permissionsTarget!.id, selectedUser);
                      else await shareChecklistWithUser(permissionsTarget!.id, selectedUser);
                      setAccessUsers(prev => [...prev, { username: selectedUser }]);
                      setSelectedUser('');
                    }}
                  >Aggiungi</button>
                </div>
              </div>
              <div className="mb-4">
                <label className="block font-medium mb-1">Gruppi con accesso:</label>
                <ul className="mb-2">
                  {accessGroups.map(g => (
                    <li key={g.name} className="flex items-center gap-2">
                      <span>{g.name}</span>
                      <button
                        className={adminButton.danger}
                        onClick={async () => {
                          const group = allGroups.find(gr => gr.name === g.name);
                          if (!group) return;
                          if (isInventory) await unshareInventoryFromGroup(permissionsTarget!.id, group.id);
                          else await unshareChecklistFromGroup(permissionsTarget!.id, group.id);
                          setAccessGroups(prev => prev.filter(x => x.name !== g.name));
                        }}
                      >Rimuovi</button>
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2 mb-2">
                  <select
                    value={selectedGroupId ?? ''}
                    aria-label="Seleziona gruppo"
                    onChange={e => setSelectedGroupId(Number(e.target.value))}
                    className={adminControl}
                  >
                    <option value="">Seleziona gruppo</option>
                    {allGroups.filter(g => !accessGroups.some(a => a.name === g.name)).map(g => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                  <button
                    className={adminButton.primary}
                    onClick={async () => {
                      if (!selectedGroupId) return;
                      const group = allGroups.find(g => g.id === selectedGroupId);
                      if (!group) return;
                      if (isInventory) await shareInventoryWithGroup(permissionsTarget!.id, group.id);
                      else await shareChecklistWithGroup(permissionsTarget!.id, group.id);
                      setAccessGroups(prev => [...prev, { name: group.name }]);
                      setSelectedGroupId(null);
                    }}
                  >Aggiungi</button>
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  onClick={() => setPermissionsTarget(null)}
                  className={adminButton.secondary}
                >Chiudi</button>
              </div>
        </AppDialog>
      )}
      {/* Modale modifica nome */}
      <EditNameModal
        isOpen={isEditModalOpen}
        onClose={() => { setIsEditModalOpen(false); setItemBeingEdited(null); }}
        onSave={handleEditSave}
        name={editedName}
        onNameChange={setEditedName}
      />
    </div>
  );
}
