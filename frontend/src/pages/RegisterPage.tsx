import { useState, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { loginDestination, loginUrl } from "../utils/loginRedirect";
import { FiLoader } from "react-icons/fi";
import { registerUser, getSetting } from "../api";
import { AuthCard, PasswordField } from "../components/AuthFields";
import { adminButton, adminControl } from "../components/adminStyles";
import FeedbackMessage from "../components/FeedbackMessage";

export default function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordMatch, setPasswordMatch] = useState<null | boolean>(null);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [registrationEnabled, setRegistrationEnabled] = useState(true);

  useEffect(() => {
    const checkRegistration = async () => {
      try {
        const setting = await getSetting("ENABLE_REGISTRATION");
        setRegistrationEnabled(String(setting.value).toLowerCase() === "true");
      } catch {
        setRegistrationEnabled(true); // fallback in caso di errore
      }
    };
    checkRegistration();
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);
    try {
      await registerUser(username, password, email);
      navigate(loginUrl(loginDestination(location.search)), { replace: true });
    } catch {
      setError("Errore durante la registrazione");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthCard title="Registrazione">
      {!registrationEnabled && (
        <p className="text-gray-500 mb-4" role="status">
          La registrazione è attualmente disabilitata.
        </p>
      )}
      {error && <div className="mb-4"><FeedbackMessage type="error">{error}</FeedbackMessage></div>}
      <form onSubmit={handleRegister} className="space-y-4">
        <div>
          <label htmlFor="reg-username" className="block text-sm font-medium mb-1">
            Username <span className="text-red-500">*</span>
          </label>
          <input
            id="reg-username"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className={`${adminControl} disabled:opacity-60`}
            required
            autoComplete="username"
            disabled={!registrationEnabled || isLoading}
          />
        </div>
        <div>
          <label htmlFor="reg-email" className="block text-sm font-medium mb-1">Email</label>
          <input
            id="reg-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={`${adminControl} disabled:opacity-60`}
            autoComplete="email"
            disabled={!registrationEnabled || isLoading}
          />
        </div>
        <PasswordField id="reg-password" label="Password" value={password}
              onChange={(value) => {
                setPassword(value);
                setPasswordMatch(
                  value && confirmPassword
                    ? value === confirmPassword
                    : null
                );
              }}
              required autoComplete="new-password" disabled={!registrationEnabled || isLoading} />
        <PasswordField id="reg-confirm-password" label="Conferma password" value={confirmPassword}
              onChange={(value) => {
                setConfirmPassword(value);
                setPasswordMatch(
                  password && value
                    ? password === value
                    : null
                );
              }}
              required autoComplete="new-password" disabled={!registrationEnabled || isLoading} />
        {passwordMatch === false && (
          <p className="text-red-500 text-sm" role="status" aria-live="polite">Le password non coincidono.</p>
        )}
        {passwordMatch === true && (
          <p className="text-green-600 text-sm" role="status" aria-live="polite">Le password coincidono.</p>
        )}
        <button
          type="submit"
          className={`${adminButton.primary} w-full gap-2`}
          disabled={
            !registrationEnabled ||
            isLoading ||
            !password ||
            !confirmPassword ||
            password !== confirmPassword
          }
          aria-busy={isLoading}
        >
          {isLoading ? (
            <>
              <FiLoader className="h-5 w-5 animate-spin" aria-hidden="true" />
              <span>Registrazione in corso...</span>
            </>
          ) : (
            "Registrati"
          )}
        </button>
        <p className="text-sm mt-4 text-center">
          Hai già un account? <Link to={loginUrl(loginDestination(location.search))} className="text-blue-600 hover:underline">Accedi</Link>
        </p>
      </form>
    </AuthCard>
  );
}
