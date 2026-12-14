import { lazy, Suspense } from "react";
import Spinner from "../components/Spinner";
import { useSectionParam } from "../components/useSectionParam";
import { useAuth } from "../useAuth";

const GeneralSettings = lazy(() => import("./settings/GeneralSettings"));
const UserManagementPage = lazy(() => import("./settings/UserManagementPage"));
const GroupManagementPage = lazy(() => import("./settings/GroupManagementPage"));
const MetadataDefinitionsPage = lazy(() => import("./settings/MetadataDefinitionsPage"));
const BackupManagementPage = lazy(() => import("./settings/BackupManagementPage"));
const BarcodeManagementPage = lazy(() => import("./settings/BarcodeManagementPage"));
const AuditLogPage = lazy(() => import("./settings/AuditLogPage"));
const SecuritySettings = lazy(() => import("./settings/SecuritySettings"));

interface TabItem {
  id: string;
  name: string;
  Component: React.ComponentType;
  adminOnly?: boolean;
}

export default function SettingsPage() {
  const { user } = useAuth();
  const tabs: TabItem[] = [
    { id: "generale", name: "Generale", Component: GeneralSettings },
    { id: "utenti", name: "Utenti", Component: UserManagementPage },
    { id: "gruppi", name: "Gruppi", Component: GroupManagementPage },
    { id: "metadati", name: "Metadati", Component: MetadataDefinitionsPage },
    { id: "backup", name: "Backup", Component: BackupManagementPage },
    { id: "barcode", name: "Barcode", Component: BarcodeManagementPage, adminOnly: true },
    { id: "sicurezza", name: "Sicurezza", Component: SecuritySettings, adminOnly: true },
    { id: "audit", name: "Audit", Component: AuditLogPage },
  ].filter((tab) => !tab.adminOnly || user?.role?.name === 'admin');
  const [requestedTab, setActiveTab] = useSectionParam();

  const currentTab = tabs.find((tab) => tab.id === requestedTab) ?? tabs[0];
  const CurrentComponent = currentTab?.Component;

  return (
    <div className="p-4 overflow-x-hidden w-full max-w-full">
      <div className="sticky top-0 z-10 bg-white dark:bg-gray-900 flex flex-wrap gap-2 border-b border-gray-200 dark:border-gray-700 mb-4">
        {tabs.map((tab) => (
          <button
            key={tab.name}
            className={`px-4 py-2 transition-colors ${
              tab.id === currentTab.id
                ? "border-b-2 border-blue-500 dark:border-blue-400 text-blue-600 dark:text-blue-400 font-semibold"
                : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200"
            }`}
            onClick={() => setActiveTab(tab.id)}
            aria-current={tab.id === currentTab.id ? "page" : undefined}
          >
            {tab.name}
          </button>
        ))}
      </div>
      <div>
        <Suspense fallback={<Spinner />}>
          {CurrentComponent && <CurrentComponent />}
        </Suspense>
      </div>
    </div>
  );
}
