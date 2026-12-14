import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  getApiWelcomeInfo,
  getRecentInventoriesAndChecklists,
  InventoryOrChecklistRecent,
  getRecentItemsLimit
} from "../api";
import { useAuth } from "../useAuth";
import FeedbackMessage from "../components/FeedbackMessage";
import { adminButton } from "../components/adminStyles";
import { formatDateTime } from "../utils/dateTime";

const WelcomePage = () => {
  const [welcomeInfo, setWelcomeInfo] = useState<null | {
    title: string;
    message: string;
    stats: {
      total_inventories: number;
      total_inventories_items: number;
      total_checklists: number;
      total_checklists_items: number;
      total_users: number;
    };
  }>(null);

  const { user } = useAuth();
  const [welcomeError, setWelcomeError] = useState("");
  const [reloadRecent, setReloadRecent] = useState(0);
  const [recentResult, setRecentResult] = useState<{
    userId: number; username: string; reload: number; rows: InventoryOrChecklistRecent[]; error: string;
  } | null>(null);
  const currentResult = recentResult?.userId === user?.id && recentResult?.username === user?.username
    && recentResult?.reload === reloadRecent ? recentResult : null;
  const recenti = currentResult?.rows ?? [];
  const recentError = currentResult?.error ?? "";
  const recentLoading = !!user?.username && currentResult === null;
  useEffect(() => {
    getApiWelcomeInfo().then(setWelcomeInfo).catch(() => {
      setWelcomeError("Impossibile caricare le informazioni della homepage.");
    });
  }, []);

  useEffect(() => {
    let active = true;
    if (!user?.username) return () => { active = false; };
    const userId = user.id;
    const username = user.username;
    getRecentItemsLimit()
      .then(getRecentInventoriesAndChecklists)
      .then(rows => { if (active) setRecentResult({ userId, username, reload: reloadRecent, rows, error: "" }); })
      .catch(() => {
        if (active) setRecentResult({ userId, username, reload: reloadRecent, rows: [], error: "Impossibile caricare gli ultimi inventari e liste. Riprova." });
      });
    return () => { active = false; };
  }, [user?.id, user?.username, reloadRecent]);

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
      <h1 className="text-center text-3xl font-bold">{welcomeInfo?.title ?? "Benvenuto"}</h1>
      {welcomeError && <FeedbackMessage type="error">{welcomeError}</FeedbackMessage>}
      {recentError && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{recentError} {user?.username && <button type="button" className={adminButton.secondary} onClick={() => setReloadRecent(value => value + 1)}>Riprova</button>}</div>}
      {recentLoading && <p role="status">Caricamento ultimi inventari e liste...</p>}

      {welcomeInfo && (
        <div className="space-y-6 text-gray-700 dark:text-gray-300">
          <p className="font-medium">{welcomeInfo.message}</p>
          {user?.username && recenti.length > 0 && (
            <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-900">
              <h2 className="mb-3 text-lg font-semibold">Ultimi inventari e liste usati</h2>
              <ul className="divide-y divide-gray-200 dark:divide-gray-700">
                {recenti.map(rec => (
                  <li key={`${rec.type}-${rec.id}`}>
                    <Link to={`/${rec.type === "INVENTORY" ? "inventories" : "checklists"}/${rec.id}`}
                      className="flex min-h-11 items-center gap-3 rounded-xl px-2 py-3 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:bg-gray-800">
                      <span aria-hidden="true">{rec.type === "INVENTORY" ? "📦" : "📝"}</span>
                      <span className="min-w-0">
                        <span className="block break-words font-medium">{rec.name}</span>
                        <span className="block text-sm text-gray-500 dark:text-gray-400">
                          Ultima modifica: {formatDateTime(rec.data_mod)} · {rec.username_mod || "-"}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-900">
          <h2 className="font-semibold">Statistiche</h2>
          <ul className="mt-3 grid grid-cols-1 gap-2 text-sm text-gray-800 dark:text-gray-200 sm:grid-cols-2">
            <li>Totale inventari: {welcomeInfo.stats.total_inventories}</li>
            <li>Totale oggetti negli inventari: {welcomeInfo.stats.total_inventories_items}</li>
            <li>Totale checklist: {welcomeInfo.stats.total_checklists}</li>
            <li>Totale oggetti nelle checklist: {welcomeInfo.stats.total_checklists_items}</li>
            <li>Totale utenti: {welcomeInfo.stats.total_users}</li>
          </ul>
          </section>
        </div>
      )}
    </div>
  );
};

export default WelcomePage;