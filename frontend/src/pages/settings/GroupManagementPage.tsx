import { useEffect, useState } from "react";
import { getAllGroups, createGroup, updateGroup, deleteGroup, getAllRoles, getUsers, addUserToGroup, removeUserFromGroup } from "../../api";
import AppDialog from "../../components/AppDialog";
import ConfirmDialog from "../../components/ConfirmDialog";
import FeedbackMessage from "../../components/FeedbackMessage";
import { adminButton, adminControl } from "../../components/adminStyles";

type Group = {
  id: number;
  name: string;
  users: (number | { id: number })[];
  role_id: number;
  role: { id: number; name: string };
};

type Role = {
  id: number;
  name: string;
};

export default function GroupManagementPage() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [allRoles, setAllRoles] = useState<Role[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);
  const [newGroupName, setNewGroupName] = useState("");
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [allUsers, setAllUsers] = useState<{ id: number; username: string }[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Group | null>(null);
  const [error, setError] = useState("");

  async function fetchGroups() {
    const data = await getAllGroups() as Group[];
    setGroups(data.sort((a, b) => a.name.localeCompare(b.name)));
  }

  useEffect(() => {
    let mounted = true;

    const loadInitialData = async () => {
      try {
        const [groupsData, rolesData, usersData] = await Promise.all([
          getAllGroups() as Promise<Group[]>,
          getAllRoles() as Promise<Role[]>,
          getUsers() as Promise<{ id: number; username: string }[]>,
        ]);

        if (!mounted) return;

        setGroups(groupsData.sort((a, b) => a.name.localeCompare(b.name)));
        setAllRoles(rolesData);
        setAllUsers(usersData);
      } catch (error) {
        if (!mounted) return;
        console.error("Errore nel caricamento dati iniziali gruppi:", error);
        setError("Errore durante il caricamento dei gruppi.");
      }
    };

    void loadInitialData();

    return () => {
      mounted = false;
    };
  }, []);

  const handleCreate = async () => {
    if (!newGroupName.trim() || selectedRoleId == null) return;
    try {
      await createGroup({ name: newGroupName.trim(), role_id: selectedRoleId });
      setNewGroupName("");
      setSelectedRoleId(null);
      setIsCreateModalOpen(false);
      await fetchGroups();
      setError("");
    } catch {
      setError("Errore durante la creazione del gruppo.");
    }
  };

  const handleUpdate = async (id: number) => {
    if (!selectedGroup) return;
    try {
      await updateGroup(id, {
        name: selectedGroup.name,
        role_id: Number(selectedGroup.role_id),
        users: selectedGroup.users.map((u: number | { id: number }) => typeof u === "object" ? u.id : u),
      });
      setSelectedGroup(null);
      await fetchGroups();
      setError("");
    } catch {
      setError("Errore durante l'aggiornamento del gruppo.");
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await deleteGroup(id);
      await fetchGroups();
      setError("");
    } catch {
      setError("Errore durante l'eliminazione del gruppo.");
    }
  };

  const closeAllModals = () => {
    setIsUserModalOpen(false);
    setIsCreateModalOpen(false);
    setSelectedGroup(null);
    setError("");
  };
  return (
    <div className="space-y-4 px-2 sm:px-4">
      <h2 className="text-lg font-semibold">Gestione Gruppi</h2>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between space-y-2 sm:space-y-0">
        <div className="flex flex-wrap gap-2">
        <select
          className={adminControl}
          aria-label="Filtra per ruolo"
          value={selectedRoleId ?? ""}
          onChange={(e) => setSelectedRoleId(Number(e.target.value))}
        >
          <option value="">-- Filtra per Ruolo --</option>
          {allRoles.map(r => (
            <option key={r.id} value={r.id}>{r.name}</option>
          ))}
        </select>
        </div>
        <button
          onClick={() => setIsCreateModalOpen(true)}
          className={adminButton.primary}
        >
          + Nuovo gruppo
        </button>
      </div>
      {error && !isCreateModalOpen && !selectedGroup && <FeedbackMessage type="error">{error}</FeedbackMessage>}
      <ul className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
          {groups.map((group) => (
            <li key={group.id} className="flex flex-col gap-3 border-b border-gray-200 p-4 last:border-0 dark:border-gray-700 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
              <p className="break-words font-semibold">{group.name}</p>
              <p className="text-sm">{group.role.name}</p>
              <p className="break-words text-sm text-gray-600 dark:text-gray-300">Utenti associati: {group.users.length === 0 ? "Nessuno" :
              group.users
                  .map((u: number | { id: number }) => {
                    const userId = typeof u === "object" ? u.id : u;
                    const user = allUsers.find(usr => usr.id === userId);
                    return user?.username || `ID ${userId}`;
                  })
                  .join(", ")}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  className={adminButton.secondary}
                  onClick={() => {
                    setSelectedGroup({
                      ...group,
                      role_id: group.role.id,
                      users: group.users.map((u: number | { id: number }) => typeof u === "object" ? u.id : u),
                    });
                    setIsUserModalOpen(true);
                }}>
                  Gestisci Utenti
                </button>
                <button
                  className={adminButton.secondary}
                  onClick={() => {
                    setSelectedGroup({
                      ...group,
                      role_id: group.role.id,
                      users: group.users.map((u: number | { id: number }) => typeof u === "object" ? u.id : u),
                    });
                  }}
                >
                  Modifica
                </button>
                <button
                  className={adminButton.danger}
                  onClick={() => setDeleteTarget(group)}
                >
                  Elimina
                </button>
              </div>
            </li>
          ))}
      </ul>
      {isCreateModalOpen && (
        <AppDialog open onClose={closeAllModals} title="Crea nuovo gruppo">
            {error && <FeedbackMessage type="error">{error}</FeedbackMessage>}
            <input
              type="text"
              placeholder="Nome gruppo"
              className={adminControl}
              aria-label="Nome gruppo"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
            />
            <select
              className={adminControl}
              aria-label="Ruolo gruppo"
              value={selectedRoleId ?? ""}
              onChange={(e) => setSelectedRoleId(Number(e.target.value))}
            >
              <option value="">-- Seleziona ruolo --</option>
              {allRoles.map(r => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                onClick={closeAllModals}
                className={adminButton.secondary}
              >
                Annulla
              </button>
              <button
                onClick={async () => {
                  if (!newGroupName.trim() || selectedRoleId == null) {
                    setError("Tutti i campi sono obbligatori.");
                    return;
                  }
                  await handleCreate();
                }}
                className={adminButton.primary}
              >
                Crea
              </button>
            </div>
        </AppDialog>
      )}
      {selectedGroup && !isUserModalOpen && (
        <AppDialog open onClose={closeAllModals} title="Modifica gruppo">
              {error && <FeedbackMessage type="error">{error}</FeedbackMessage>}
              <input
                type="text"
                value={selectedGroup.name}
                onChange={(e) =>
                  setSelectedGroup({ ...selectedGroup, name: e.target.value })
                }
                className={adminControl}
                aria-label="Nome gruppo"
              />
              <select
                className={adminControl}
                aria-label="Ruolo gruppo"
                value={selectedGroup.role_id}
                onChange={(e) =>
                  setSelectedGroup({
                    ...selectedGroup,
                    role_id: Number(e.target.value),
                  })
                }
              >
                {allRoles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <div className="flex justify-end mt-4">
                <div className="flex gap-2">
                  <button
                    onClick={closeAllModals}
                    className={adminButton.secondary}
                  >
                    Annulla
                  </button>
                  <button
                    onClick={() => handleUpdate(selectedGroup.id)}
                    className={adminButton.primary}
                  >
                    Salva
                  </button>
                </div>
              </div>
        </AppDialog>
      )}
      {isUserModalOpen && selectedGroup && (
        <AppDialog open onClose={closeAllModals} title={`Utenti associati a ${selectedGroup.name}`}>
            <ul className="space-y-1 max-h-40 overflow-y-auto border rounded p-2 text-sm">
              {selectedGroup.users.map(uid => {
                const user = allUsers.find(u => u.id === (typeof uid === "object" ? uid.id : uid));
                return (
                  <li key={typeof uid === "object" ? uid.id : uid} className="flex justify-between items-center">
                    <span>{user?.username ?? `ID ${uid}`}</span>
                    <button
                      className={adminButton.danger}
                      onClick={async () => {
                        await removeUserFromGroup((selectedGroup as Group).id, typeof uid === "object" ? uid.id : uid);
                        setSelectedGroup(prev =>
                          prev ? { ...prev, users: prev.users.filter(id => id !== uid) } : null
                        );
                        fetchGroups();
                      }}
                    >
                      Rimuovi
                    </button>
                  </li>
                );
              })}
            </ul>
            <select
              className={adminControl}
              aria-label="Aggiungi utente"
              onChange={async (e) => {
                const newId = Number(e.target.value);
                if (newId && !selectedGroup.users.map(u => typeof u === "object" ? u.id : u).includes(newId)) {
                  await addUserToGroup((selectedGroup as Group).id, newId);
                  setSelectedGroup(prev =>
                    prev ? { ...prev, users: [...prev.users, newId] } : null
                  );
                  fetchGroups();
                }
              }}
            >
              <option value="">-- Aggiungi utente --</option>
              {allUsers
                .filter(u => !selectedGroup.users.map(u => typeof u === "object" ? u.id : u).includes(u.id))
                .map(u => (
                  <option key={u.id} value={u.id}>{u.username}</option>
                ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                className={adminButton.primary}
                onClick={() => {
                  handleUpdate(selectedGroup.id);
                  setIsUserModalOpen(false);
                  setSelectedGroup(null);
                }}
              >
                Chiudi
              </button>
            </div>
        </AppDialog>
      )}
      <ConfirmDialog open={deleteTarget !== null} title="Elimina gruppo" message={`Eliminare il gruppo "${deleteTarget?.name ?? ""}"?`} onClose={() => setDeleteTarget(null)} onConfirm={() => {
        if (deleteTarget) void handleDelete(deleteTarget.id);
        setDeleteTarget(null);
      }} />
    </div>
  );
}
