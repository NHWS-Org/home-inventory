import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { loginDestination } from '../utils/loginRedirect'
import { FiLoader } from 'react-icons/fi'
import { loginUser, getUserInfo, logoutApi } from '../api'
import { useAuth } from '../useAuth'
import { User } from '../types'
import { disablePushForBrowser } from '../utils/pushNotifications'
import { AuthCard, PasswordField } from '../components/AuthFields'
import { adminButton, adminControl } from '../components/adminStyles'
import FeedbackMessage from '../components/FeedbackMessage'
import { getApiErrorMessage } from '../utils/errorMessages'

function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const destination = loginDestination(location.search)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const { user, setUser } = useAuth()

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setIsLoading(true)
    try {
      if (user) {
        try {
          await disablePushForBrowser(user.username)
        } catch (cleanupError) {
          console.error("Browser push cleanup failed during account switch.", cleanupError)
        }
        try {
          await logoutApi()
        } catch {
          if (localStorage.getItem('access_token')) {
            throw new Error('Impossibile chiudere la sessione precedente. Riprova prima di cambiare account.')
          }
        } finally {
          localStorage.removeItem('access_token')
          setUser(null)
        }
      }
      const data = await loginUser(username, password)
      localStorage.setItem('access_token', data.access_token)
      const userInfo = await getUserInfo()
      if (userInfo && typeof userInfo === 'object' && 'username' in userInfo) {
        setUser(userInfo as User)
      } else {
        console.error('Formato utente non valido ricevuto da getUserInfo:', userInfo)
      }
      navigate(destination, { replace: true })
    } catch (err: unknown) {
      setIsLoading(false)
      localStorage.removeItem('access_token');
      console.error('Login error:', err)
  
      setError(getApiErrorMessage(err, err instanceof Error ? `Errore: ${err.message}` : 'Errore durante il login'))
    }
  }

  return (
    <AuthCard title="Login">
      <form onSubmit={handleLogin} className="space-y-4">
        {error && (
          <div id="login-error"><FeedbackMessage type="error">{error}</FeedbackMessage></div>
        )}
        <div>
          <label className="block text-sm font-medium mb-1" htmlFor="username">Username</label>
          <input
            id="username"
            type="text"
            className={adminControl}
            value={username}
            onChange={e => setUsername(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="username"
            aria-describedby={error ? 'login-error' : undefined}
            required
          />
        </div>
        <PasswordField id="password" label="Password" value={password} onChange={setPassword}
          autoComplete="current-password" describedBy={error ? 'login-error' : undefined} required />
        <button
          type="submit"
          disabled={isLoading}
          aria-busy={isLoading}
          className={`${adminButton.primary} w-full gap-2`}
        >
          {isLoading ? (
            <>
              <FiLoader className="h-5 w-5 animate-spin" aria-hidden="true" />
              <span>Accesso in corso...</span>
            </>
          ) : (
            'Login'
          )}
        </button>
        <p className="text-sm mt-4 text-center">
          Non hai un account? <Link to={destination === '/' ? '/register' : `/register?${new URLSearchParams({ returnTo: destination })}`} className="text-blue-600 hover:underline">Registrati</Link>
        </p>
      </form>
    </AuthCard>
  )
}

export default LoginPage