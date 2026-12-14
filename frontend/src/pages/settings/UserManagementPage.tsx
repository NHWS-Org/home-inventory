import { useEffect, useState, useRef } from "react";
import { getUsers, getRoles, updateUser, createUser, deleteUser } from "../../api"; // Assicurati che esista o crealo
import { User, Role } from "../../types";
import AppDialog from "../../components/AppDialog";
import ConfirmDialog from "../../components/ConfirmDialog";
import FeedbackMessage from "../../components/FeedbackMessage";
import { adminButton, adminControl } from "../../components/adminStyles";
import { formatDateTime } from "../../utils/dateTime";

export default function UserManagementPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newUserData, setNewUserData] = useState<{ username: string; email: string; roleId: number; isBlocked: boolean; password: string; confirmPassword: string }>({ username: "", email: "", roleId: 0, isBlocked: false, password: "", confirmPassword: "" });
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [newEmail, setNewEmail] = useState<string>("");
  const [newRole, setNewRole] = useState<string>("");
  const [newIsBlocked, setNewIsBlocked] = useState<boolean>(false);
  const [password, setPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [message, setMessage] = useState<string>("");
  const [messageType, setMessageType] = useState<"success" | "error" | "">("");
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);

  const createUsernameRef = useRef<HTMLInputElement>(null);
  const createEmailRef = useRef<HTMLInputElement>(null);
  const messageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (messageTimer.current) clearTimeout(messageTimer.current);
  }, []);

  useEffect(() => {
    getUsers().then((data) => setUsers(data as User[]))
      .catch(() => { setMessage("Errore durante il caricamento degli utenti"); setMessageType("error"); });
    getRoles().then((data) => {
      if (Array.isArray(data)) {
        setRoles(data as Role[]);
      } else {
        console.error("Dati ruolo non validi:", data);
        setRoles([]);
      }
    }).catch(() => { setMessage("Errore durante il caricamento dei ruoli"); setMessageType("error"); });
  }, []);

  useEffect(() => {
    if (isCreateModalOpen) {
      setTimeout(() => {
        if (createUsernameRef.current) {
          createUsernameRef.current.focus();
        }
      }, 0);
    }
  }, [isCreateModalOpen]);

  const openModal = (user: User) => {
    setSelectedUser(user);
    setNewEmail(user.email);
    setNewRole(user.role.name);
    setNewIsBlocked(user.is_blocked);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setSelectedUser(null);
    setPassword("");
    setConfirmPassword("");
    setIsModalOpen(false);
  };

  const deleteUserHandler = async (userId: number) => {
    try {
      await deleteUser(userId);
      setUsers(previous => previous.filter(user => user.id !== userId));
      showMessage("Utente eliminato con successo", "success");
    } catch {
      showMessage("Errore durante l'eliminazione dell'utente", "error");
    }
  };

  const showMessage = (text: string, type: "success" | "error") => {
    setMessage(text);
    setMessageType(type);
    if (messageTimer.current) clearTimeout(messageTimer.current);
    messageTimer.current = setTimeout(() => {
      setMessage("");
      setMessageType("");
    }, type === "success" ? 5000 : 10000);
  };

  const saveChanges = () => {
    if (password && password !== confirmPassword) {
      showMessage("Le password non coincidono", "error");
      return;
    }

    const updatedUserData = {
      username: selectedUser?.username || "", // non modificabile
      email: newEmail,
      role_id: roles.find(role => role.name === newRole)?.id as number,
      is_blocked: newIsBlocked,
      password: password || undefined
    };

    updateUser(selectedUser?.id as number, updatedUserData).then(() => {
      showMessage("Utente aggiornato con successo", "success");
  
      // aggiorna lo stato localmente
      setUsers(prev =>
        prev.map(u =>
          u.id === selectedUser?.id
            ? {
                ...u,
                email: newEmail,
                role: roles.find(r => r.name === newRole)!,
                is_blocked: newIsBlocked,
                data_mod: new Date().toISOString(),
              }
            : u
        )
      );
  
      closeModal();
    }).catch(() => showMessage("Errore durante l'aggiornamento dell'utente", "error"));
  };

  const createUserHandler = async () => {
    try {
      await createUser(newUserData);
      showMessage("Utente creato con successo", "success");
      const updatedUsers = await getUsers();
      setUsers(updatedUsers as User[]);
      setIsCreateModalOpen(false);
      setNewUserData({ username: "", email: "", roleId: 0, isBlocked: false, password: "", confirmPassword: "" });
    } catch {
      showMessage("Errore durante la creazione dell'utente", "error");
    }
  };

  const filteredUsers = users.filter(user =>
    (roleFilter === "all" || user.role?.name === roleFilter) &&
    (statusFilter === "all" || (statusFilter === "active" ? !user.is_blocked : user.is_blocked))
  );

  return (
    <div className="space-y-4 px-2 sm:px-4">
      <h2 className="text-lg font-semibold">Gestione utenti</h2>
  
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between space-y-2 sm:space-y-0">
        <div className="flex flex-wrap gap-2">
          <select
            value={roleFilter}
            aria-label="Filtra per ruolo"
            onChange={(e) => setRoleFilter(e.target.value)}
            className={adminControl}
          >
            <option value="all">Tutti i ruoli</option>
            {[...new Set(users.map(u => u.role?.name).filter(Boolean))].map(role => (
              <option key={role} value={role}>{role}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            aria-label="Filtra per stato"
            onChange={(e) => setStatusFilter(e.target.value)}
            className={adminControl}
          >
            <option value="all">Tutti gli status</option>
            <option value="active">Attivi</option>
            <option value="blocked">Bloccati</option>
          </select>
        </div>
        <button onClick={() => setIsCreateModalOpen(true)} className={adminButton.primary}>+ Nuovo utente</button>
      </div>
  
      <ul className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
            {filteredUsers.map((user) => (
              <li key={user.id} className="flex flex-col gap-3 border-b border-gray-200 p-4 last:border-0 dark:border-gray-700 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0">
                  <p className="break-words font-semibold">{user.username}</p>
                  <p className="break-all text-sm text-gray-600 dark:text-gray-300">{user.email}</p>
                  <p className="mt-1 text-sm">{user.role?.name ?? "-"} · {user.is_blocked ? "Bloccato" : "Attivo"}</p>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Creato: {formatDateTime(user.data_ins)} · Modificato: {formatDateTime(user.data_mod)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    className={adminButton.secondary}
                    onClick={() => openModal(user)}
                  >
                    Modifica
                  </button>
                  <button
                    className={adminButton.danger}
                    onClick={() => setDeleteTarget(user)}
                  >
                    Elimina
                  </button>
                </div>
              </li>
            ))}
      </ul>
  
      {message && messageType && !isModalOpen && !isCreateModalOpen && <FeedbackMessage type={messageType}>{message}</FeedbackMessage>}

      <AppDialog open={isModalOpen} onClose={closeModal} title="Modifica utente">
            {message && messageType === "error" && <FeedbackMessage type="error">{message}</FeedbackMessage>}
            {selectedUser && (
              <div className="space-y-3 text-sm">
                  <p><span className="font-medium">Username:</span> {selectedUser.username}</p>
                  <label className="block font-medium">Email
                    <input type="email" className={`${adminControl} mt-1`} value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
                  </label>
                  <label className="block font-medium">Ruolo
                    <select value={newRole} onChange={(e) => setNewRole(e.target.value)} className={`${adminControl} mt-1`}>
                      {roles.map(role => (
                        <option key={role.id} value={role.name}>{role.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex min-h-11 items-center gap-2 font-medium"><input type="checkbox" checked={newIsBlocked} onChange={(e) => setNewIsBlocked(e.target.checked)} /> Bloccato</label>
                  <label className="block font-medium">Nuova password
                      <input
                        type="password"
                        autoComplete="new-password"
                        className={`${adminControl} mt-1`}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                  </label>
                  <label className="block font-medium">Ripeti password
                      <input
                        type="password"
                        autoComplete="new-password"
                        className={`${adminControl} mt-1`}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                      />
                  </label>
                  {(password || confirmPassword) && (
                    <p role="status">
                        {password === confirmPassword ? (
                          <span className="text-green-600">✔️ Le password coincidono</span>
                        ) : (
                          <span className="text-red-600">❌ Le password non coincidono</span>
                        )}
                    </p>
                  )}
              </div>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={closeModal}
                className={adminButton.secondary}
              >
                Chiudi
              </button>
              <button
                onClick={saveChanges}
                disabled={!!((password || confirmPassword) && password !== confirmPassword)}
                className={adminButton.primary}
              >
                Salva
              </button>
            </div>
      </AppDialog>

      <AppDialog open={isCreateModalOpen} onClose={() => setIsCreateModalOpen(false)} title="Crea utente">
            {message && messageType === "error" && <FeedbackMessage type="error">{message}</FeedbackMessage>}
            <div className="space-y-3 text-sm">
                <label className="block font-medium">Username<input
                  type="text"
                  ref={createUsernameRef}
                  autoComplete="username"
                  className={`${adminControl} mt-1`}
                  value={newUserData.username}
                  onChange={(e) => setNewUserData({ ...newUserData, username: e.target.value })}
                /></label>
                <label className="block font-medium">Email<input type="email" ref={createEmailRef} className={`${adminControl} mt-1`} value={newUserData.email} onChange={(e) => setNewUserData({ ...newUserData, email: e.target.value })} /></label>
                <label className="block font-medium">Ruolo
                  <select value={newUserData.roleId} onChange={(e) => setNewUserData({ ...newUserData, roleId: Number(e.target.value) })} className={`${adminControl} mt-1`}>
                    <option value={0}>Seleziona un ruolo</option>
                    {roles.map(role => (
                      <option key={role.id} value={role.id}>{role.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block font-medium">Password<input type="password" autoComplete="new-password" className={`${adminControl} mt-1`} value={newUserData.password} onChange={(e) => setNewUserData({ ...newUserData, password: e.target.value })} /></label>
                <label className="block font-medium">Ripeti password<input type="password" autoComplete="new-password" className={`${adminControl} mt-1`} value={newUserData.confirmPassword} onChange={(e) => setNewUserData({ ...newUserData, confirmPassword: e.target.value })} /></label>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className={adminButton.secondary}
              >
                Chiudi
              </button>
              <button
                onClick={createUserHandler}
                className={adminButton.primary}
              >
                Crea
              </button>
            </div>
      </AppDialog>
      <ConfirmDialog open={deleteTarget !== null} title="Elimina utente" message={`Eliminare ${deleteTarget?.username ?? ""}?`} onClose={() => setDeleteTarget(null)} onConfirm={() => {
        if (deleteTarget) void deleteUserHandler(deleteTarget.id);
        setDeleteTarget(null);
      }} />
    </div>
  );
}
