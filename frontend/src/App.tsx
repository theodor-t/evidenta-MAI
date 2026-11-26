import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import {
  Activity,
  Bell,
  ChevronDown,
  ChevronRight,
  CircleUserRound,
  Download,
  FileText,
  Folder,
  LayoutDashboard,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
  Eye,
  EyeOff,
  LogOut,
  BarChart3,
  BriefcaseBusiness,
  Bug,
  ClipboardList,
  Scale,
  Plus,
  Pencil,
  Copy,
  ExternalLink,
  Pin,
  PinOff,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import logo from './assets/sigla.png'
import JSZip from 'jszip'
import { compressImageFile } from './imageCompression'
import './App.css'

type Role = 'SUPER_ADMIN' | 'SECTOR_CHIEF' | 'USER'
type User = {
  id: string
  accessToken?: string
  name: string
  login: string
  role: Role
  sector: string
  position: string
  rank: string
  phone: string
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error(`Fișierul „${file.name}” nu a putut fi citit.`))
    }
    reader.onerror = () => reject(new Error(`Fișierul „${file.name}” nu a putut fi citit.`))
    reader.readAsDataURL(file)
  })
}

type Branding = { appName: string; logoUrl: string }
type EditableRole = 'SECTOR_CHIEF' | 'USER'
type PermissionResource = 'records' | 'files' | 'statistics'
type PermissionAction = 'create' | 'read' | 'update' | 'delete' | 'manage'
type PermissionMatrix = Record<EditableRole, Record<PermissionResource, Record<PermissionAction, boolean>>>
type AppSettings = Branding & { sectors: string[]; permissions: PermissionMatrix }
type PersonalNote = {
  id: string
  title: string
  content: string
  imageData: string | null
  pinned: boolean
  createdAt: string
  updatedAt: string
}
type VaultEntry = {
  id: string
  serviceName: string
  websiteUrl: string
  username: string
  description: string
  createdAt: string
  updatedAt: string
}
type PresenceUser = {
  id: string
  name: string
  role: Role
  lastSeen: string
  online: boolean
}
type IssueReport = {
  id: string
  ownerName: string
  title: string
  description: string
  screenshotData: string | null
  status: 'NEW' | 'IN_PROGRESS' | 'REJECTED' | 'FINISHED'
  response: string
  createdAt: string
  updatedAt: string
}

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? 'http://127.0.0.1:3001' : window.location.origin)
).replace(/\/$/, '')

let activeApiRequests = 0
const apiRequestListeners = new Set<() => void>()

function subscribeToApiRequests(listener: () => void) {
  apiRequestListeners.add(listener)
  return () => apiRequestListeners.delete(listener)
}

function notifyApiRequestListeners() {
  apiRequestListeners.forEach((listener) => listener())
}

function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  activeApiRequests += 1
  notifyApiRequestListeners()
  const finish = () => {
    activeApiRequests = Math.max(0, activeApiRequests - 1)
    notifyApiRequestListeners()
  }
  try {
    return window['fetch'](input, init).finally(finish)
  } catch (error) {
    finish()
    throw error
  }
}

function useApiRequestCount() {
  return useSyncExternalStore(
    subscribeToApiRequests,
    () => activeApiRequests,
    () => 0,
  )
}

function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`
}

function LoadingSpinner() {
  return <span className="loading-spinner" aria-hidden="true"/>
}

const navItems = [
  { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF', 'USER'] as Role[] },
  { label: 'Aduceri silite', to: '/aduceri-silite', icon: BriefcaseBusiness, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF', 'USER'] as Role[] },
  { label: 'Procese verbale', to: '/procese-verbale', icon: ClipboardList, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF', 'USER'] as Role[] },
  { label: 'RAP', to: '/rap', icon: Scale, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF', 'USER'] as Role[] },
  { label: 'Documente', to: '/documente', icon: Folder, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF', 'USER'] as Role[] },
  { label: 'Profilul meu', to: '/profil', icon: CircleUserRound, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF', 'USER'] as Role[] },
  { label: 'Notificări', to: '/notificari', icon: Bell, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF', 'USER'] as Role[] },
  { label: 'Notițe', to: '/notite', icon: FileText, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF', 'USER'] as Role[] },
  { label: 'Parole', to: '/parole', icon: ShieldCheck, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF', 'USER'] as Role[] },
  { label: 'Raportează o problemă', to: '/probleme', icon: Bug, roles: ['SECTOR_CHIEF', 'USER'] as Role[] },
]

const adminItems = [
  { label: 'Administrare utilizatori', to: '/utilizatori', icon: Users, roles: ['SUPER_ADMIN'] as Role[] },
  { label: 'Jurnal de activitate', to: '/jurnal', icon: Activity, roles: ['SUPER_ADMIN'] as Role[] },
  { label: 'Statistici', to: '/statistici', icon: BarChart3, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF'] as Role[] },
  { label: 'Coș de gunoi', to: '/cos-gunoi', icon: Trash2, roles: ['SUPER_ADMIN'] as Role[] },
  { label: 'Setări', to: '/setari', icon: Settings, roles: ['SUPER_ADMIN'] as Role[] },
  { label: 'Rapoarte de probleme', to: '/probleme', icon: Bug, roles: ['SUPER_ADMIN'] as Role[] },
]

function sessionHeaders(user: User, json = false): HeadersInit {
  return {
    ...(json ? { 'Content-Type': 'application/json' } : {}),
    ...(user.accessToken ? { Authorization: `Bearer ${user.accessToken}` } : {}),
  }
}

function getSessionExpiry(accessToken: string): number | null {
  try {
    const payloadPart = accessToken.split('.')[1]
    if (!payloadPart) return null
    const base64 = payloadPart.replace(/-/g, '+').replace(/_/g, '/')
    const paddedBase64 = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
    const bytes = Uint8Array.from(atob(paddedBase64), (character) => character.charCodeAt(0))
    const payload = JSON.parse(new TextDecoder().decode(bytes)) as { exp?: unknown }
    return typeof payload.exp === 'number' ? payload.exp * 1000 : null
  } catch {
    return null
  }
}

function Login({ onLogin, branding, brandingError }: { onLogin: (user: User) => void; branding: Branding; brandingError: string }) {
  const [showPassword, setShowPassword] = useState(false)
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loggingIn, setLoggingIn] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const account = login.trim().toLowerCase()
    if (!account || !password) {
      setError('Completați numele de utilizator și parola.')
      return
    }
    setLoggingIn(true)
    setError('')
    try {
      const response = await apiFetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: account, password }),
      })
      if (response.ok) {
        const managedUser = await response.json() as { id: string; accessToken?: string | null; name: string; login: string; role: Role; sector: string; position?: string; rank?: string; phone?: string }
        onLogin({
          id: managedUser.id,
          accessToken: managedUser.accessToken || undefined,
          name: managedUser.name,
          login: managedUser.login,
          role: managedUser.role,
          sector: managedUser.sector,
          position: managedUser.position ?? (managedUser.role === 'SUPER_ADMIN' ? 'Administrator aplicație' : managedUser.role === 'SECTOR_CHIEF' ? 'Șef de sector' : 'Utilizator'),
          rank: managedUser.rank || '',
          phone: managedUser.phone || '',
        })
        return
      }
      setError((await response.json()).error || 'Utilizator sau parolă incorectă.')
    } catch {
      setError('Serviciul de autentificare nu este disponibil.')
    } finally {
      setLoggingIn(false)
    }
  }

  return (
    <main className="login-page">
      <div className="login-brand">
        <img src={branding.logoUrl || logo} alt={`Sigla ${branding.appName}`} />
      </div>
      <section className="login-card">
        <div className="login-heading">
          <span className="eyebrow">{branding.appName} · ACCES INTERIOR</span>
          <h1>Autentificare</h1>
          <p>Introduceți datele contului autorizat.</p>
        </div>
        {brandingError && <div className="form-error" role="alert">{brandingError}</div>}
        <form onSubmit={submit}>
          {error && <div className="form-error">{error}</div>}
          <label>
            <span>Utilizator</span>
            <div className="input-wrap">
              <CircleUserRound size={18} />
              <input value={login} onChange={(e) => setLogin(e.target.value)} placeholder="nume.utilizator" autoComplete="username" />
            </div>
          </label>
          <label>
            <span>Parolă</span>
            <div className="input-wrap">
              <ShieldCheck size={18} />
              <input value={password} onChange={(e) => setPassword(e.target.value)} type={showPassword ? 'text' : 'password'} placeholder="Introduceți parola" autoComplete="current-password" />
              <button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)} aria-label="Afișare parolă">
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          <button className="login-button" type="submit" disabled={loggingIn}>
            {loggingIn ? <><LoadingSpinner/>Se verifică datele…</> : <>Autentificare <ChevronRight size={18} /></>}
          </button>
        </form>
        <p className="login-hint">Conturile sunt create exclusiv de administratorul sistemului.</p>
      </section>
    </main>
  )
}

function Shell({ user, onLogout, branding, brandingError, onBrandingChange, onUserChange }: { user: User; onLogout: () => void; branding: Branding; brandingError: string; onBrandingChange: (next: Branding) => void; onUserChange: (user: User) => void }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [unreadNotifications, setUnreadNotifications] = useState(0)
  const [notificationError, setNotificationError] = useState('')
  const [avatarData, setAvatarData] = useState<string | null>(null)
  const [avatarError, setAvatarError] = useState('')
  const [presenceUsers, setPresenceUsers] = useState<PresenceUser[]>([])
  const [presenceError, setPresenceError] = useState('')
  const [presenceLoading, setPresenceLoading] = useState(true)
  const navigate = useNavigate()

  useEffect(() => {
    let active = true
    apiFetch(apiUrl('/api/profile/avatar'), { headers: sessionHeaders(user) })
      .then(async (response) => {
        if (!response.ok) {
          const body = await response.json() as { error?: string }
          throw new Error(body.error || 'Poza de profil nu a putut fi încărcată.')
        }
        return await response.json() as { imageData: string | null }
      })
      .then((profile) => {
        if (active) {
          setAvatarData(profile.imageData)
          setAvatarError('')
        }
      })
      .catch((loadError: unknown) => {
        if (active) setAvatarError(loadError instanceof Error ? loadError.message : 'Poza de profil nu a putut fi încărcată.')
      })
    return () => { active = false }
  }, [user])

  useEffect(() => {
    let active = true
    async function sendHeartbeat() {
      try {
        const response = await apiFetch(apiUrl('/api/presence/heartbeat'), {
          method: 'POST',
          headers: sessionHeaders(user),
        })
        if (!response.ok) {
          const body = await response.json() as { error?: string }
          throw new Error(body.error || 'Prezența utilizatorilor nu a putut fi actualizată.')
        }
        const users = await response.json() as PresenceUser[]
        if (active) {
          setPresenceUsers(users)
          setPresenceError('')
        }
      } catch (heartbeatError) {
        if (active) setPresenceError(heartbeatError instanceof Error ? heartbeatError.message : 'Prezența utilizatorilor nu a putut fi actualizată.')
      } finally {
        if (active) setPresenceLoading(false)
      }
    }
    void sendHeartbeat()
    const timer = window.setInterval(() => { void sendHeartbeat() }, 30_000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [user])

  useEffect(() => {
    let active = true
    apiFetch(apiUrl('/api/notifications'), { headers: sessionHeaders(user) })
      .then(async (response) => {
        if (!response.ok) throw new Error('Numărul notificărilor necitite nu a putut fi încărcat.')
        return await response.json() as { isRead: boolean }[]
      })
      .then((items) => {
        if (active) {
          setUnreadNotifications(items.filter((item) => !item.isRead).length)
          setNotificationError('')
        }
      })
      .catch((loadError: unknown) => {
        if (active) setNotificationError(loadError instanceof Error ? loadError.message : 'Eroare la încărcarea notificărilor.')
      })
    return () => { active = false }
  }, [user])

  const updateUnreadNotifications = useCallback((count: number) => {
    setUnreadNotifications(count)
    setNotificationError('')
  }, [])

  return (
    <div className="app-shell">
      {sidebarOpen && <button className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} aria-label="Închidere navigare" />}
      <aside className={sidebarOpen ? 'sidebar open' : 'sidebar'}>
        <div className="sidebar-brand">
          <img src={branding.logoUrl || logo} alt={`Sigla ${branding.appName}`} />
          <div>
            <strong>{branding.appName}</strong>
            <span>Gestiune internă</span>
          </div>
          <button className="mobile-close" onClick={() => setSidebarOpen(false)}><X size={20} /></button>
        </div>
        <nav className="sidebar-nav">
          <span className="nav-caption">MENIU PRINCIPAL</span>
          {navItems.filter((item) => item.roles.includes(user.role)).map((item) => (
            <NavLinkItem key={item.to} item={item} onNavigate={() => setSidebarOpen(false)} />
          ))}
          {adminItems.some((item) => item.roles.includes(user.role)) && (
            <>
              <span className="nav-caption">ADMINISTRARE</span>
              {adminItems.filter((item) => item.roles.includes(user.role)).map((item) => (
                <NavLinkItem key={item.to} item={item} onNavigate={() => setSidebarOpen(false)} />
              ))}
            </>
          )}
        </nav>
        <button className="sidebar-user" onClick={() => navigate('/profil')}>
          <UserAvatar user={user} imageData={avatarData}/>
          <span><strong>{user.name}</strong><small>{user.role === 'SUPER_ADMIN' ? 'Super administrator' : user.role === 'SECTOR_CHIEF' ? 'Șef de sector' : 'Utilizator'}</small></span>
          <ChevronRight size={16} />
        </button>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <button className="menu-button" onClick={() => setSidebarOpen(true)}><Menu size={21} /></button>
          <div className="search-box"><Search size={17} /><input placeholder="Căutare globală" /><kbd>⌘ K</kbd></div>
          <div className="topbar-actions">
            <button className="icon-button" aria-label={`Notificări, ${unreadNotifications} necitite`} onClick={() => navigate('/notificari')}><Bell size={19} />{unreadNotifications > 0 && <span className="notification-dot" />}</button>
            <button className="profile-button" onClick={() => navigate('/profil')}><UserAvatar user={user} imageData={avatarData} className="small"/><span className="profile-name">{user.name}</span><ChevronDown size={15} /></button>
            <button className="icon-button logout-button" aria-label="Deconectare" onClick={onLogout}><LogOut size={18} /></button>
          </div>
        </header>
        <main className="content">
          {brandingError && <div className="form-error" role="alert">{brandingError}</div>}
          {notificationError && <div className="form-error" role="alert">{notificationError}</div>}
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<Dashboard user={user} presenceUsers={presenceUsers} presenceError={presenceError} presenceLoading={presenceLoading} />} />
            <Route path="/profil" element={<Profile user={user} avatarData={avatarData} avatarError={avatarError} onAvatarChange={(next) => { setAvatarData(next); setAvatarError('') }} onUserChange={onUserChange} />} />
            <Route path="/aduceri-silite" element={<RecordsModule user={user} type="aduceri" title="Aduceri silite" icon={BriefcaseBusiness} />} />
            <Route path="/procese-verbale" element={<RecordsModule user={user} type="procese" title="Procese verbale" icon={ClipboardList} />} />
            <Route path="/rap" element={<RecordsModule user={user} type="rap" title="RAP" icon={Scale} />} />
            <Route path="/documente" element={<FileManager user={user} />} />
            <Route path="/notificari" element={<NotificationsPage user={user} onUnreadChange={updateUnreadNotifications} />} />
            <Route path="/notite" element={<NotesPage user={user} />} />
            <Route path="/parole" element={<PasswordVaultPage user={user} />} />
            <Route path="/probleme" element={<IssueReportsPage user={user} />} />
            <Route path="/utilizatori" element={<UserManagement user={user} />} />
            <Route path="/jurnal" element={<AuditJournal user={user} />} />
            <Route path="/statistici" element={<StatisticsPage user={user} />} />
            <Route path="/cos-gunoi" element={<TrashBin user={user} />} />
            <Route path="/setari" element={<SettingsPage user={user} onBrandingChange={onBrandingChange} />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  )
}

function NavLinkItem({ item, onNavigate }: { item: (typeof navItems)[number]; onNavigate: () => void }) {
  const navigate = useNavigate()
  const active = window.location.pathname === item.to
  return <button className={active ? 'nav-item active' : 'nav-item'} onClick={() => { navigate(item.to); onNavigate() }}><item.icon size={18} /><span>{item.label}</span></button>
}

function UserAvatar({ user, imageData, className = '' }: { user: User; imageData: string | null; className?: string }) {
  const initials = user.name.split(' ').map((part) => part[0]).join('')
  return <span className={`avatar ${className}`} role="img" aria-label={`Fotografia de profil a utilizatorului ${user.name}`}>{imageData ? <img src={imageData} alt=""/> : initials}</span>
}

function formatPresence(lastSeen: string, online: boolean): string {
  if (online) return 'Online acum'
  const elapsed = Math.max(0, Date.now() - Date.parse(lastSeen))
  if (elapsed < 60_000) return 'Activ recent'
  if (elapsed < 60 * 60_000) return `Acum ${Math.floor(elapsed / 60_000)} min`
  if (elapsed < 24 * 60 * 60_000) return `Acum ${Math.floor(elapsed / (60 * 60_000))} h`
  return new Date(lastSeen).toLocaleString('ro-MD', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function PresencePanel({ users, error, loading }: { users: PresenceUser[]; error: string; loading: boolean }) {
  return (
    <section className="panel activity-panel presence-panel">
      <div className="panel-heading"><div><span>ECHIPA</span><h2>Prezență recentă</h2></div><span className="presence-refresh">Actualizare automată</span></div>
      {error
        ? <p className="presence-message" role="alert">{error}</p>
        : loading
          ? <p className="presence-message">Se încarcă prezența utilizatorilor…</p>
          : users.length === 0
            ? <p className="presence-message">Nu există activitate recentă.</p>
            : <div className="presence-list">{users.slice(0, 8).map((person) => (
              <div className="presence-row" key={person.id}>
                <span className={person.online ? 'presence-dot online' : 'presence-dot'}/>
                <div><strong>{person.name}</strong><span>{person.role === 'SUPER_ADMIN' ? 'Super administrator' : person.role === 'SECTOR_CHIEF' ? 'Șef de sector' : 'Utilizator'}</span></div>
                <time>{formatPresence(person.lastSeen, person.online)}</time>
              </div>
            ))}</div>}
    </section>
  )
}

function Dashboard({ user, presenceUsers, presenceError, presenceLoading }: { user: User; presenceUsers: PresenceUser[]; presenceError: string; presenceLoading: boolean }) {
  const navigate = useNavigate()
  const [data, setData] = useState<StatisticsData | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    apiFetch(apiUrl('/api/statistics'), { headers: sessionHeaders(user) })
      .then(async (response) => {
        if (!response.ok) throw new Error((await response.json()).error || 'Statistica nu a putut fi încărcată.')
        return await response.json() as StatisticsData
      })
      .then((statistics) => {
        if (active) {
          setData(statistics)
          setError('')
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Eroare la încărcarea statisticii.')
      })
    return () => { active = false }
  }, [user])

  const cards = [
    { label: 'Toate înregistrările', value: data?.totals.records ?? '—', icon: FileText, tone: 'blue' },
    { label: 'Aduceri silite', value: data?.totals.aduceriSilite ?? '—', icon: BriefcaseBusiness, tone: 'navy' },
    { label: 'Procese verbale', value: data?.totals.proceseVerbale ?? '—', icon: ClipboardList, tone: 'green' },
    { label: 'RAP', value: data?.totals.rap ?? '—', icon: Scale, tone: 'gold' },
  ]
  const chartData = data?.trend.map((item) => ({
    name: item.name,
    value: item.aduceri + item.procese + item.rap,
  })) || []

  function exportStatistics() {
    if (!data) return
    const rows = [
      ['Luna', 'Aduceri silite', 'Procese verbale', 'RAP'],
      ...data.trend.map((item) => [item.name, item.aduceri, item.procese, item.rap]),
    ]
    const csv = `\uFEFF${rows.map((row) => row.join(';')).join('\r\n')}`
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'raport-activitate.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <div className="page-heading">
        <div><span className="eyebrow">PANOU CENTRAL</span><h1>Bun venit, {user.name.split(' ')[0]}</h1><p>Rezumatul activității pentru {user.sector}</p></div>
        <div className="heading-actions"><button className="secondary-button" onClick={exportStatistics} disabled={!data}><Download size={17} /> Exportă</button><button className="primary-button" onClick={() => navigate('/documente')}><Upload size={17} /> Adaugă document</button></div>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="stat-grid">
        {cards.map((card) => <article className="stat-card" key={card.label}><div className={`stat-icon ${card.tone}`}><card.icon size={20} /></div><div><span>{card.label}</span><strong>{card.value}</strong></div></article>)}
      </div>
      <div className="dashboard-grid">
        <section className="panel chart-panel">
          <div className="panel-heading"><div><span>RAPORT ACTIVITATE</span><h2>Evoluția înregistrărilor</h2></div><span className="filter-button">Ultimele 6 luni</span></div>
          <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData}><defs><linearGradient id="areaBlue" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#2563eb" stopOpacity={0.28}/><stop offset="95%" stopColor="#2563eb" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e9edf5" /><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill:'#7b8496',fontSize:12}} /><YAxis axisLine={false} tickLine={false} tick={{fill:'#7b8496',fontSize:12}} /><Tooltip /><Area type="monotone" dataKey="value" stroke="#2563eb" strokeWidth={3} fill="url(#areaBlue)" /></AreaChart></ResponsiveContainer></div>
        </section>
        <PresencePanel users={presenceUsers} error={presenceError} loading={presenceLoading}/>
      </div>
      <section className="panel quick-panel">
        <div className="panel-heading"><div><span>ACȚIUNI RAPIDE</span><h2>Operațiuni frecvente</h2></div></div>
        <div className="quick-grid">
          <button onClick={() => navigate('/aduceri-silite')}><BriefcaseBusiness size={21}/><span><strong>Aduceri silite</strong><small>Deschide modulul</small></span><ChevronRight size={16}/></button>
          <button onClick={() => navigate('/procese-verbale')}><ClipboardList size={21}/><span><strong>Procese verbale</strong><small>Deschide modulul</small></span><ChevronRight size={16}/></button>
          <button onClick={() => navigate('/documente')}><Folder size={21}/><span><strong>Documente</strong><small>Deschide dosarele</small></span><ChevronRight size={16}/></button>
        </div>
      </section>
    </>
  )
}

function Profile({ user, avatarData, avatarError, onAvatarChange, onUserChange }: { user: User; avatarData: string | null; avatarError: string; onAvatarChange: (imageData: string | null) => void; onUserChange: (user: User) => void }) {
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [reading, setReading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [profileSaving, setProfileSaving] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [profileSuccess, setProfileSuccess] = useState('')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phone, setPhone] = useState('')
  const [position, setPosition] = useState('')
  const [rank, setRank] = useState('')

  function openProfileEditor() {
    const [currentFirstName, ...remainingName] = user.name.split(' ')
    setFirstName(currentFirstName || '')
    setLastName(remainingName.join(' '))
    setPhone(user.phone)
    setPosition(user.position)
    setRank(user.rank)
    setProfileError('')
    setProfileSuccess('')
    setEditOpen(true)
  }

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const payload = {
      name: `${firstName.trim()} ${lastName.trim()}`.trim(),
      phone: phone.trim(),
      position: position.trim(),
      rank: rank.trim(),
    }
    setProfileSaving(true)
    setProfileError('')
    setProfileSuccess('')
    try {
      const response = await apiFetch(apiUrl('/api/profile'), {
        method: 'PUT',
        headers: sessionHeaders(user, true),
        body: JSON.stringify(payload),
      })
      if (!response.ok) {
        const body = await response.json() as { error?: string }
        throw new Error(body.error || 'Profilul nu a putut fi actualizat.')
      }
      onUserChange({ ...user, ...payload })
      setEditOpen(false)
      setProfileSuccess('Informațiile profilului au fost actualizate.')
    } catch (saveError) {
      setProfileError(saveError instanceof Error ? saveError.message : 'Profilul nu a putut fi actualizat.')
    } finally {
      setProfileSaving(false)
    }
  }

  async function uploadAvatar(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    if (!file) return
    setError('')
    setSuccess('')
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) {
      setError('Imaginea trebuie să fie PNG, JPG sau WebP și să nu depășească 20 MB înainte de optimizare.')
      event.currentTarget.value = ''
      return
    }
    setReading(true)
    event.currentTarget.value = ''
    try {
      const optimizedFile = await compressImageFile(file, { maxSizeMB: 0.5, maxWidthOrHeight: 512 })
      const imageData = await readFileAsDataUrl(optimizedFile)
      setFileName(`${file.name} · ${Math.max(1, Math.round(optimizedFile.size / 1024))} KB`)
      setReading(false)
      void saveAvatar(imageData, `${file.name} · ${Math.max(1, Math.round(optimizedFile.size / 1024))} KB`)
    } catch (compressionError) {
      setReading(false)
      setError(compressionError instanceof Error ? compressionError.message : 'Imaginea nu a putut fi optimizată.')
    }
  }

  async function saveAvatar(imageData: string | null, selectedName = '') {
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      const response = await apiFetch(apiUrl('/api/profile/avatar'), {
        method: 'PUT',
        headers: sessionHeaders(user, true),
        body: JSON.stringify({ imageData }),
      })
      if (!response.ok) {
        const body = await response.json() as { error?: string }
        throw new Error(body.error || 'Poza de profil nu a putut fi salvată.')
      }
      const result = await response.json() as { imageData: string | null }
      onAvatarChange(result.imageData)
      setFileName(selectedName)
      setSuccess(imageData ? 'Poza de profil a fost salvată.' : 'Poza de profil a fost eliminată.')
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Poza de profil nu a putut fi salvată.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="page-heading"><div><span className="eyebrow">CONT PERSONAL</span><h1>Profilul meu</h1><p>Informații despre cont și atribuiri.</p></div></div>
      <section className="profile-layout">
        <article className="profile-card"><div className="profile-cover"/><UserAvatar user={user} imageData={avatarData} className="profile-avatar"/><h2>{user.name}</h2><p>{user.position}</p><span className="status"><i/>Cont activ</span><div className="profile-avatar-controls">
          <FilePicker id="profile-avatar-file" accept="image/png,image/jpeg,image/webp" fileName={fileName} hint="PNG, JPG sau WebP · maximum 20 MB · optimizare automată" buttonText="Alege fotografia" disabled={saving || reading} onChange={uploadAvatar}/>
          {(reading || saving) && <span className="upload-feedback" role="status"><LoadingSpinner/>{reading ? 'Se optimizează fotografia…' : 'Se salvează fotografia…'}</span>}
          {success && <span className="upload-success" role="status">{success}</span>}
          {avatarData && <button type="button" className="secondary-button" disabled={saving || reading} onClick={() => void saveAvatar(null)}>Elimină poza</button>}
          {(error || avatarError) && <span className="profile-avatar-error" role="alert">{error || avatarError}</span>}
        </div></article>
        <article className="panel profile-details"><div className="panel-heading"><div><span>DATE CONT</span><h2>Informații personale</h2></div><button type="button" className="secondary-button" onClick={openProfileEditor}>Editează</button></div>{profileSuccess && <div className="form-success" role="status">{profileSuccess}</div>}<div className="detail-grid">{[['Utilizator',user.login],['Prenume',user.name.split(' ')[0]],['Nume',user.name.split(' ').slice(1).join(' ')],['Telefon',user.phone],['Funcție',user.position],['Grad',user.rank],['Sector / Sectoare',user.sector],['Rol',user.role],['Creat la','26.11.2026']].map(([label,value]) => <div key={label}><span>{label}</span><strong>{value || '—'}</strong></div>)}</div></article>
      </section>
      {editOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (!profileSaving && event.target === event.currentTarget) setEditOpen(false) }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="profile-edit-title">
            <div className="modal-heading"><div><span className="eyebrow">CONT PERSONAL</span><h2 id="profile-edit-title">Editează profilul</h2></div><button type="button" className="icon-button" disabled={profileSaving} aria-label="Închide" onClick={() => setEditOpen(false)}><X size={18}/></button></div>
            <form className="record-form" onSubmit={(event) => void saveProfile(event)}>
              <label><span>Prenume</span><input value={firstName} maxLength={59} required disabled={profileSaving} onChange={(event) => setFirstName(event.target.value)}/></label>
              <label><span>Nume</span><input value={lastName} maxLength={59} required disabled={profileSaving} onChange={(event) => setLastName(event.target.value)}/></label>
              <label><span>Telefon</span><input value={phone} maxLength={40} disabled={profileSaving} onChange={(event) => setPhone(event.target.value)}/></label>
              <label><span>Funcție</span><input value={position} maxLength={120} required disabled={profileSaving} onChange={(event) => setPosition(event.target.value)}/></label>
              <label><span>Grad</span><input value={rank} maxLength={80} disabled={profileSaving} onChange={(event) => setRank(event.target.value)}/></label>
              {profileError && <div className="form-error" role="alert">{profileError}</div>}
              <div className="modal-actions"><button type="button" className="secondary-button" disabled={profileSaving} onClick={() => setEditOpen(false)}>Anulează</button><button type="submit" className="primary-button" disabled={profileSaving}>{profileSaving ? <><LoadingSpinner/>Se salvează…</> : 'Salvează'}</button></div>
            </form>
          </section>
        </div>
      )}
    </>
  )
}

function IssueReportsPage({ user }: { user: User }) {
  const [reports, setReports] = useState<IssueReport[]>([])
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [screenshotData, setScreenshotData] = useState<string | null>(null)
  const [screenshotName, setScreenshotName] = useState('')
  const [screenshotError, setScreenshotError] = useState('')
  const [screenshotProcessing, setScreenshotProcessing] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [savingReportId, setSavingReportId] = useState<string | null>(null)
  const [statusDrafts, setStatusDrafts] = useState<Record<string, IssueReport['status']>>({})
  const [responseDrafts, setResponseDrafts] = useState<Record<string, string>>({})
  const isAdmin = user.role === 'SUPER_ADMIN'

  const loadReports = useCallback(async () => {
    try {
      const response = await apiFetch(apiUrl('/api/issues'), { headers: sessionHeaders(user) })
      if (!response.ok) {
        const body = await response.json() as { error?: string }
        throw new Error(body.error || 'Raportările nu au putut fi încărcate.')
      }
      const items = await response.json() as IssueReport[]
      setReports(items)
      setStatusDrafts(Object.fromEntries(items.map((item) => [item.id, item.status])))
      setResponseDrafts(Object.fromEntries(items.map((item) => [item.id, item.response])))
      setError('')
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Raportările nu au putut fi încărcate.')
    }
  }, [user])

  useEffect(() => { void loadReports() }, [loadReports])

  async function uploadScreenshot(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) {
      setScreenshotError('Captura trebuie să fie PNG, JPG sau WebP și să nu depășească 20 MB înainte de optimizare.')
      event.currentTarget.value = ''
      return
    }
    event.currentTarget.value = ''
    setScreenshotProcessing(true)
    try {
      const optimizedFile = await compressImageFile(file, { maxSizeMB: 1, maxWidthOrHeight: 1920 })
      setScreenshotData(await readFileAsDataUrl(optimizedFile))
      setScreenshotName(`${file.name} · ${Math.max(1, Math.round(optimizedFile.size / 1024))} KB`)
      setScreenshotError('')
    } catch (compressionError) {
      setScreenshotError(compressionError instanceof Error ? compressionError.message : 'Captura nu a putut fi optimizată.')
    } finally {
      setScreenshotProcessing(false)
    }
  }

  async function submitReport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const response = await apiFetch(apiUrl('/api/issues'), {
        method: 'POST',
        headers: sessionHeaders(user, true),
        body: JSON.stringify({ title, description, screenshotData }),
      })
      if (!response.ok) {
        const body = await response.json() as { error?: string }
        throw new Error(body.error || 'Raportul nu a putut fi trimis.')
      }
      setTitle('')
      setDescription('')
      setScreenshotData(null)
      setScreenshotName('')
      await loadReports()
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Raportul nu a putut fi trimis.')
    } finally {
      setSaving(false)
    }
  }

  async function updateReport(report: IssueReport) {
    setSavingReportId(report.id)
    setError('')
    try {
      const response = await apiFetch(apiUrl(`/api/issues/${report.id}`), {
        method: 'PUT',
        headers: sessionHeaders(user, true),
        body: JSON.stringify({
          status: statusDrafts[report.id] || report.status,
          response: responseDrafts[report.id] ?? report.response,
        }),
      })
      if (!response.ok) {
        const body = await response.json() as { error?: string }
        throw new Error(body.error || 'Raportul nu a putut fi actualizat.')
      }
      await loadReports()
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Raportul nu a putut fi actualizat.')
    } finally {
      setSavingReportId(null)
    }
  }

  const statusLabels: Record<IssueReport['status'], string> = {
    NEW: 'Nouă',
    IN_PROGRESS: 'În lucru',
    REJECTED: 'Respins',
    FINISHED: 'Finisat',
  }

  return (
    <>
      <div className="page-heading"><div><span className="eyebrow">{isAdmin ? 'ADMINISTRARE' : 'SUPORT'}</span><h1>{isAdmin ? 'Rapoarte de probleme' : 'Raportează o problemă'}</h1><p>{isAdmin ? 'Analizați sesizările și răspundeți utilizatorilor.' : 'Descrieți problema și urmăriți răspunsul administratorului.'}</p></div></div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <section className="panel issue-compose">
        <div className="panel-heading"><div><span>SESIZARE NOUĂ</span><h2>Descrie problema</h2></div></div>
        <form className="issue-report-form" onSubmit={(event) => void submitReport(event)}>
          <label><span>Denumire</span><input value={title} maxLength={120} required onChange={(event) => setTitle(event.target.value)} placeholder="De exemplu: Nu se salvează documentul"/></label>
          <label><span>Descriere</span><textarea value={description} maxLength={10_000} rows={5} required onChange={(event) => setDescription(event.target.value)} placeholder="Descrieți pașii și ce rezultat așteptați."/></label>
          <div className="issue-screenshot-field">
            <span>Captură de ecran (opțional)</span>
            <FilePicker id="issue-screenshot-file" accept="image/png,image/jpeg,image/webp" fileName={screenshotName} hint="PNG, JPG sau WebP · maximum 20 MB · optimizare automată" disabled={screenshotProcessing || saving} onChange={uploadScreenshot}/>
            {screenshotProcessing && <span className="upload-feedback" role="status"><LoadingSpinner/>Se optimizează captura…</span>}
            {screenshotError && <span className="issue-error" role="alert">{screenshotError}</span>}
            {screenshotData && <div className="issue-screenshot-preview"><img src={screenshotData} alt="Previzualizarea capturii atașate"/><button type="button" className="secondary-button" onClick={() => { setScreenshotData(null); setScreenshotName(''); setScreenshotError('') }}>Elimină captura</button></div>}
          </div>
          <button type="submit" className="primary-button" disabled={saving || screenshotProcessing}>{saving ? 'Se trimite…' : screenshotProcessing ? 'Se optimizează captura…' : 'Trimite raportarea'}</button>
        </form>
      </section>
      <section className="issue-reports">
        <div className="panel-heading"><div><span>{isAdmin ? 'INBOX ADMINISTRATOR' : 'SPAȚIU PERSONAL'}</span><h2>{isAdmin ? 'Toate raportările' : 'Rapoartele mele'}</h2></div></div>
        {reports.length === 0
          ? <div className="panel issue-empty">Nu există raportări de afișat.</div>
          : <div className="issue-report-list">{reports.map((report) => (
            <article className="panel issue-report-card" key={report.id}>
              <header className="issue-report-heading"><div><span className={`issue-status ${report.status.toLowerCase()}`}>{statusLabels[report.status]}</span><h3>{report.title}</h3></div><time>{new Date(report.createdAt).toLocaleString('ro-MD')}</time></header>
              {isAdmin && <p className="issue-reporter">Trimis de {report.ownerName}</p>}
              <p className="issue-description">{report.description}</p>
              {report.screenshotData && <img className="issue-screenshot" src={report.screenshotData} alt={`Captură atașată: ${report.title}`} loading="lazy"/>}
              {report.response && <div className="issue-response"><strong>Răspuns de la administrator</strong><p>{report.response}</p></div>}
              {isAdmin && <form className="issue-admin-form" onSubmit={(event) => { event.preventDefault(); void updateReport(report) }}>
                <label><span>Stare</span><select value={statusDrafts[report.id] || report.status} onChange={(event) => setStatusDrafts((current) => ({ ...current, [report.id]: event.target.value as IssueReport['status'] }))}><option value="NEW">Nouă</option><option value="IN_PROGRESS">În lucru</option><option value="FINISHED">Finisat</option><option value="REJECTED">Respins</option></select></label>
                <label><span>Răspuns pentru utilizator</span><textarea value={responseDrafts[report.id] ?? report.response} maxLength={5_000} rows={3} onChange={(event) => setResponseDrafts((current) => ({ ...current, [report.id]: event.target.value }))} placeholder="Scrieți răspunsul..."/></label>
                <button type="submit" className="primary-button" disabled={savingReportId === report.id}>{savingReportId === report.id ? 'Se salvează…' : 'Salvează răspunsul'}</button>
              </form>}
            </article>
          ))}</div>}
      </section>
    </>
  )
}

type ModuleRecord = {
  id: string
  type: 'aduceri' | 'procese' | 'rap'
  title: string
  number?: string
  materialNumber?: string
  category?: 'MAI' | 'DAC' | 'DCA'
  documentType?: 'ONLINE' | 'FIZIC'
  date: string
  registrationDate?: string
  location?: string
  imageData?: string | null
  sector: string
  owner: string
  status: 'ACTIV' | 'FINISAT' | 'EXPIRAT'
}

function RecordsModule({ user, type, title }: { user: User; type: ModuleRecord['type']; title: string; icon: typeof Folder }) {
  const [records, setRecords] = useState<ModuleRecord[]>([])
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<ModuleRecord | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [readingImage, setReadingImage] = useState(false)
  const [imageCompressionProgress, setImageCompressionProgress] = useState(0)
  const [imageData, setImageData] = useState<string | null>(null)
  const [imageName, setImageName] = useState('')
  const [imageError, setImageError] = useState('')
  const [viewingPhoto, setViewingPhoto] = useState<{ data: string; fileName: string; alt: string } | null>(null)
  const closePhotoButtonRef = useRef<HTMLButtonElement>(null)

  const loadRecords = useCallback(async () => {
    setLoading(true)
    try {
      const response = await apiFetch(apiUrl(`/api/records/${type}`), { headers: sessionHeaders(user) })
      if (!response.ok) throw new Error((await response.json()).error || 'Nu s-au putut încărca înregistrările.')
      setRecords(await response.json())
      setError('')
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Eroare la încărcare.')
    } finally {
      setLoading(false)
    }
  }, [type, user])

  useEffect(() => { void loadRecords() }, [loadRecords])
  useEffect(() => {
    if (!viewingPhoto) return
    closePhotoButtonRef.current?.focus()
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setViewingPhoto(null)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [viewingPhoto])

  function openRecordDialog(record: ModuleRecord | null) {
    setEditing(record)
    setReadingImage(false)
    setImageData(record?.imageData || null)
    setImageName(record?.imageData ? 'Fotografie deja atașată' : '')
    setImageError('')
    setImageCompressionProgress(0)
    setError('')
    setSuccess('')
    setDialogOpen(true)
  }

  function openPhoto(record: ModuleRecord) {
    if (!record.imageData) return
    const mimeType = record.imageData.slice(5, record.imageData.indexOf(';'))
    const rawExtension = mimeType.split('/')[1] || 'jpg'
    const extension = rawExtension === 'jpeg' ? 'jpg' : rawExtension.replace(/[^a-z0-9]/gi, '') || 'jpg'
    const safeId = (record.number || record.id).replace(/[^a-z0-9_-]/gi, '-')
    setViewingPhoto({
      data: record.imageData,
      fileName: `${type}-${safeId}.${extension}`,
      alt: `Fotografie pentru ${record.number || record.id}`,
    })
  }

  async function uploadRecordImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    if (!file) return
    setImageError('')
    if (!file.type.startsWith('image/') && !/\.(heic|heif)$/i.test(file.name)) {
      setImageError('Selectați un fișier imagine, inclusiv o fotografie HEIC de pe iPhone.')
      event.currentTarget.value = ''
      return
    }
    setReadingImage(true)
    setImageCompressionProgress(0)
    event.currentTarget.value = ''
    try {
      const optimizedFile = await compressImageFile(file, {
        maxSizeMB: 4.5,
        maxWidthOrHeight: 2560,
        initialQuality: 0.92,
        outputType: 'image/jpeg',
        preserveExif: true,
        onProgress: setImageCompressionProgress,
      })
      setImageData(await readFileAsDataUrl(optimizedFile))
      setImageName(`${file.name} · ${Math.max(1, Math.round(optimizedFile.size / 1024))} KB`)
    } catch (compressionError) {
      setReadingImage(false)
      setImageError(compressionError instanceof Error ? compressionError.message : 'Fotografia nu a putut fi optimizată.')
    } finally {
      setReadingImage(false)
    }
  }

  async function submitRecord(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (type !== 'aduceri' && !imageData) {
      setImageError('Atașați o fotografie pentru a salva această înregistrare.')
      return
    }
    if (readingImage) return
    const form = new FormData(event.currentTarget)
    const payload = {
      title: type === 'procese' ? 'Proces verbal' : type === 'rap' ? 'Raport operativ' : String(form.get('title') || '').trim(),
      number: String(form.get('number') || '').trim(),
      materialNumber: type === 'rap' ? String(form.get('materialNumber') || '').trim() : undefined,
      category: type === 'procese' ? String(form.get('category') || '') as ModuleRecord['category'] : undefined,
      documentType: type === 'procese' ? String(form.get('documentType') || '') as ModuleRecord['documentType'] : undefined,
      date: String(form.get('date') || ''),
      registrationDate: type === 'aduceri' ? String(form.get('registrationDate') || '') : undefined,
      location: String(form.get('location') || '').trim(),
      imageData: type === 'aduceri' ? undefined : imageData,
      sector: user.role === 'SUPER_ADMIN'
        ? String(form.get('sector') || 'Sector 1')
        : editing?.sector || (user.role === 'SECTOR_CHIEF' ? 'Sector 1' : 'Sector 2'),
      status: type === 'aduceri' ? String(form.get('status') || 'ACTIV') as ModuleRecord['status'] : 'ACTIV',
    }
    const url = editing
      ? apiUrl(`/api/records/${type}/${editing.id}`)
      : apiUrl(`/api/records/${type}`)
    setSaving(true)
    setError('')
    setImageError('')
    setSuccess('')
    try {
      const response = await apiFetch(url, {
        method: editing ? 'PUT' : 'POST',
        headers: sessionHeaders(user, true),
        body: JSON.stringify(payload),
      })
      if (!response.ok) {
        setError((await response.json()).error || 'Operațiunea nu a putut fi finalizată.')
        return
      }
      setDialogOpen(false)
      setEditing(null)
      setImageData(null)
      setImageName('')
      setSuccess(editing ? 'Înregistrarea a fost actualizată.' : 'Înregistrarea a fost salvată.')
      await loadRecords()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Operațiunea nu a putut fi finalizată.')
    } finally {
      setSaving(false)
    }
  }

  async function deleteRecord(record: ModuleRecord) {
    if (!window.confirm(`Ștergeți înregistrarea ${record.id}?`)) return
    const response = await apiFetch(apiUrl(`/api/records/${type}/${record.id}`), {
      method: 'DELETE',
      headers: sessionHeaders(user),
    })
    if (response.ok) await loadRecords()
    else setError((await response.json()).error || 'Înregistrarea nu a putut fi mutată în coș.')
  }

  const visibleRecords = records.filter((record) => `${record.id} ${record.title} ${record.number || ''} ${record.location || ''} ${record.sector}`.toLowerCase().includes(search.toLowerCase()))

  return (
    <>
      <div className="page-heading">
        <div><span className="eyebrow">MODUL DE GESTIUNE</span><h1>{title}</h1><p>Înregistrări accesibile în {user.sector}</p></div>
        {user.role !== 'SECTOR_CHIEF' && <button className="primary-button" onClick={() => openRecordDialog(null)}><Plus size={17}/> Adaugă înregistrare</button>}
      </div>
      {error && <div className="form-error">{error}</div>}
      {success && <div className="form-success" role="status">{success}</div>}
      <section className="panel records-panel">
        <div className="table-search"><div className="search-box"><Search size={16}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Căutare în ${title.toLowerCase()}`}/></div></div>
        <div className="table-wrap">
          <table>
            <thead><tr>{type === 'aduceri' ? <><th>Număr</th><th>Persoană / obiect</th><th>Locul aducerii silite</th><th>Data înregistrării</th><th>Data aducerii</th><th>Tip</th></> : type === 'procese' ? <><th>Cod</th><th>Număr proces verbal</th><th>Categorie</th><th>Tip</th><th>Fotografie</th><th>Sector</th><th>Data</th><th>Adăugat de</th></> : <><th>Cod</th><th>Număr RAP</th><th>Număr material R-2</th><th>Fotografie</th><th>Sector</th><th>Data</th><th>Adăugat de</th></>}<th/></tr></thead>
            <tbody>
              {visibleRecords.map((record) => (
                <tr key={record.id}>
                  {type === 'aduceri' ? (
                    <>
                      <td><strong>{record.number || record.id}</strong></td>
                      <td>{record.title}</td>
                      <td>{record.location || '—'}</td>
                      <td>{(record.registrationDate || record.date).split('-').reverse().join('.')}</td>
                      <td>{record.date.split('-').reverse().join('.')}</td>
                      <td><span className="status-pill">{record.status}</span></td>
                    </>
                  ) : (
                    <>
                      <td><strong>{record.id}</strong></td>
                      <td>{record.number || '—'}</td>
                      {type === 'procese' ? (
                        <>
                          <td>{record.category || '—'}</td><td>{record.documentType || '—'}</td>
                          <td>{record.imageData ? <button className="record-photo-button" aria-label={`Vizualizează fotografia pentru ${record.number || record.id}`} onClick={() => openPhoto(record)}><img className="record-photo-thumb" src={record.imageData} alt=""/></button> : '—'}</td>
                          <td>{record.sector}</td><td>{record.date.split('-').reverse().join('.')}</td><td>{record.owner}</td>
                        </>
                      ) : (
                        <>
                          <td>{record.materialNumber || '—'}</td>
                          <td>{record.imageData ? <button className="record-photo-button" aria-label={`Vizualizează fotografia pentru ${record.number || record.id}`} onClick={() => openPhoto(record)}><img className="record-photo-thumb" src={record.imageData} alt=""/></button> : '—'}</td>
                          <td>{record.sector}</td><td>{record.date.split('-').reverse().join('.')}</td><td>{record.owner}</td>
                        </>
                      )}
                    </>
                  )}
                  <td><div className="row-actions"><button className="icon-button" aria-label="Editare" onClick={() => openRecordDialog(record)}><Pencil size={15}/></button><button className="icon-button" aria-label="Ștergere" onClick={() => void deleteRecord(record)}><Trash2 size={15}/></button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
          {loading
            ? <div className="empty-table loading-message"><LoadingSpinner/>Se încarcă înregistrările…</div>
            : visibleRecords.length === 0 && <div className="empty-table">Nu există înregistrări care să corespundă căutării.</div>}
        </div>
      </section>

      {dialogOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (!saving && !readingImage && event.target === event.currentTarget) setDialogOpen(false) }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="record-modal-title">
            <div className="modal-heading"><div><span className="eyebrow">{editing ? 'MODIFICARE' : 'ÎNREGISTRARE NOUĂ'}</span><h2 id="record-modal-title">{title}</h2></div><button className="icon-button" disabled={saving || readingImage} onClick={() => setDialogOpen(false)}><X size={18}/></button></div>
            <form className="record-form" onSubmit={submitRecord}>
              {type === 'aduceri' && <label><span>Persoană / obiect</span><input name="title" defaultValue={editing?.title || ''} required/></label>}
              {type === 'aduceri' ? (
                <>
                  <label><span>Număr</span><input name="number" defaultValue={editing?.number || ''} placeholder="Exemplu: 8824" required/></label>
                  <label><span>Locul aducerii silite</span><input name="location" defaultValue={editing?.location || ''} placeholder="Introduceți locul exact" required/></label>
                  <label><span>Tip</span><select name="status" defaultValue={editing?.status === 'FINISAT' ? 'FINISAT' : 'ACTIV'}><option value="ACTIV">ACTIV</option><option value="FINISAT">FINISAT</option></select></label>
                </>
              ) : (
                <label><span>{type === 'rap' ? 'Număr RAP' : 'Număr document'}</span><input name="number" defaultValue={editing?.number || ''} required/></label>
              )}
              {type === 'rap' && <label><span>Număr material R-2</span><input name="materialNumber" defaultValue={editing?.materialNumber || ''} required/></label>}
              {type === 'procese' && <>
                <label><span>Categorie</span><select name="category" defaultValue={editing?.category || 'MAI'} required><option>MAI</option><option>DAC</option><option>DCA</option></select></label>
                <label><span>Tip document</span><select name="documentType" defaultValue={editing?.documentType || 'ONLINE'} required><option>ONLINE</option><option>FIZIC</option></select></label>
              </>}
              {type !== 'aduceri' && <div className="record-photo-field">
                <span>Fotografie obligatorie</span>
                <FilePicker id={`record-photo-${type}`} accept="image/*,.heic,.heif" fileName={imageName} hint="Imagini uzuale, inclusiv HEIC · HEIC se convertește la JPG fără metadatele foto" buttonText="Alege fotografia" disabled={saving || readingImage} onChange={uploadRecordImage}/>
                {readingImage && <span className="upload-feedback" role="status"><LoadingSpinner/>Se optimizează fotografia… {Math.round(imageCompressionProgress)}%</span>}
                {imageData && <img className="record-photo-preview" src={imageData} alt="Previzualizarea fotografiei atașate"/>}
                {imageError && <span className="profile-avatar-error" role="alert">{imageError}</span>}
              </div>}
              {type === 'aduceri' ? (
                <>
                  <label><span>Data înregistrării aducerii silite</span><input type="date" name="registrationDate" defaultValue={editing?.registrationDate || editing?.date || new Date().toISOString().slice(0, 10)} required/></label>
                  <label><span>Data aducerii silite</span><input type="date" name="date" defaultValue={editing?.date || new Date().toISOString().slice(0, 10)} required/></label>
                </>
              ) : (
                <label><span>Data</span><input type="date" name="date" defaultValue={editing?.date || new Date().toISOString().slice(0, 10)} required/></label>
              )}
              {type !== 'aduceri' && user.role === 'SUPER_ADMIN' && <label><span>Sector</span><select name="sector" defaultValue={editing?.sector || 'Sector 1'}><option>Sector 1</option><option>Sector 2</option><option>Sector 3</option><option>Sector 4</option></select></label>}
              {error && <div className="form-error form-wide" role="alert">{error}</div>}
              <div className="modal-actions"><button type="button" className="secondary-button" disabled={saving || readingImage} onClick={() => setDialogOpen(false)}>Anulează</button><button type="submit" className="primary-button" disabled={saving || readingImage}>{saving ? <><LoadingSpinner/>Se salvează…</> : 'Salvează'}</button></div>
            </form>
          </section>
        </div>
      )}
      {viewingPhoto && (
        <div className="photo-viewer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setViewingPhoto(null) }}>
          <section className="photo-viewer" role="dialog" aria-modal="true" aria-label="Vizualizare fotografie">
            <div className="photo-viewer-actions">
              <a className="secondary-button" href={viewingPhoto.data} download={viewingPhoto.fileName}><Download size={16}/> Descarcă fotografia</a>
              <button ref={closePhotoButtonRef} className="icon-button" aria-label="Închide fotografia" onClick={() => setViewingPhoto(null)}><X size={19}/></button>
            </div>
            <img src={viewingPhoto.data} alt={viewingPhoto.alt}/>
          </section>
        </div>
      )}
    </>
  )
}

type StatisticsData = {
  availableSectors: string[]
  totals: { records: number; aduceriSilite: number; proceseVerbale: number; rap: number; files: number }
  bySector: { sector: string; records: number }[]
  trend: { name: string; aduceri: number; procese: number; rap: number }[]
}

function TrashBin({ user }: { user: User }) {
  type TrashItem = {
    id: string
    itemType: 'record' | 'file' | 'folder'
    module: string
    label: string
    owner: string
    deletedAt: string
    deletedBy: string
    recordType?: 'aduceri' | 'procese' | 'rap'
  }
  const [items, setItems] = useState<TrashItem[]>([])
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')

  const loadTrash = useCallback(async () => {
    try {
      const response = await apiFetch(apiUrl('/api/trash'), { headers: sessionHeaders(user) })
      if (!response.ok) throw new Error((await response.json()).error || 'Coșul de gunoi nu a putut fi încărcat.')
      setItems(await response.json())
      setError('')
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Eroare la încărcarea coșului de gunoi.')
    }
  }, [user])

  useEffect(() => { void loadTrash() }, [loadTrash])

  async function restoreItem(item: TrashItem) {
    const url = item.itemType === 'folder'
      ? apiUrl(`/api/trash/folders/${item.id}/restore`)
      : item.itemType === 'file'
        ? apiUrl(`/api/trash/files/${item.id}/restore`)
        : apiUrl(`/api/trash/records/${item.recordType}/${item.id}/restore`)
    const response = await apiFetch(url, { method: 'PUT', headers: sessionHeaders(user) })
    if (!response.ok) {
      setError((await response.json()).error || 'Elementul nu a putut fi restaurat.')
      return
    }
    await loadTrash()
  }

  async function deleteItem(item: TrashItem) {
    if (!window.confirm(`Ștergeți definitiv „${item.label}”? Această acțiune nu poate fi anulată.`)) return
    const url = item.itemType === 'folder'
      ? apiUrl(`/api/trash/folders/${item.id}`)
      : item.itemType === 'file'
        ? apiUrl(`/api/trash/files/${item.id}`)
        : apiUrl(`/api/trash/records/${item.recordType}/${item.id}`)
    const response = await apiFetch(url, { method: 'DELETE', headers: sessionHeaders(user) })
    if (!response.ok) {
      setError((await response.json()).error || 'Elementul nu a putut fi șters definitiv.')
      return
    }
    await loadTrash()
  }

  const visibleItems = items.filter((item) =>
    `${item.label} ${item.module} ${item.owner} ${item.deletedBy}`.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <>
      <div className="page-heading"><div><span className="eyebrow">ADMINISTRARE</span><h1>Coș de gunoi</h1><p>Restaurare sau ștergere definitivă a fișierelor, mapelor și înregistrărilor.</p></div></div>
      {error && <div className="form-error">{error}</div>}
      <section className="panel records-panel">
        <div className="table-search"><div className="search-box"><Search size={16}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Căutare în coș"/></div></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Element</th><th>Modul</th><th>Proprietar</th><th>Șters de</th><th>Șters la</th><th/></tr></thead>
            <tbody>{visibleItems.map((item) => (
              <tr key={`${item.itemType}-${item.id}`}>
                <td><strong>{item.label}</strong></td>
                <td>{item.module}</td>
                <td>{item.owner}</td>
                <td>{item.deletedBy}</td>
                <td>{new Date(item.deletedAt).toLocaleString('ro-MD')}</td>
                <td><div className="row-actions"><button className="secondary-button" onClick={() => void restoreItem(item)}>Restaurează</button><button className="icon-button" aria-label="Ștergere definitivă" onClick={() => void deleteItem(item)}><Trash2 size={15}/></button></div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {visibleItems.length === 0 && <div className="empty-table">Coșul de gunoi este gol.</div>}
      </section>
    </>
  )
}

function StatisticsPage({ user }: { user: User }) {
  const [data, setData] = useState<StatisticsData | null>(null)
  const [sector, setSector] = useState(user.role === 'SUPER_ADMIN' ? 'Toate sectoarele' : user.sector.split(' • ')[0])
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const query = new URLSearchParams()
    if (sector !== 'Toate sectoarele') query.set('sector', sector)
    if (from) query.set('from', from)
    if (to) query.set('to', to)
    void apiFetch(apiUrl(`/api/statistics?${query}`), { headers: sessionHeaders(user) })
      .then(async (response) => {
        if (!response.ok) throw new Error((await response.json()).error || 'Statisticile nu au putut fi încărcate.')
        setData(await response.json())
        setError('')
      })
      .catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : 'Eroare la încărcarea statisticilor.'))
  }, [user, sector, from, to])

  const cards = data ? [
    { label: 'Toate înregistrările', value: data.totals.records, icon: FileText, tone: 'blue' },
    { label: 'Aduceri silite', value: data.totals.aduceriSilite, icon: BriefcaseBusiness, tone: 'navy' },
    { label: 'Procese verbale', value: data.totals.proceseVerbale, icon: ClipboardList, tone: 'green' },
    { label: 'RAP', value: data.totals.rap, icon: Scale, tone: 'gold' },
    { label: 'Fișiere', value: data.totals.files, icon: Folder, tone: 'blue' },
  ] : []

  return (
    <>
      <div className="page-heading"><div><span className="eyebrow">RAPOARTE</span><h1>Statistici</h1><p>Rezultatele sunt filtrate conform accesului contului.</p></div></div>
      {error && <div className="form-error">{error}</div>}
      <section className="panel statistics-filters">
        <label><span>Sector</span><select value={sector} onChange={(event) => setSector(event.target.value)}>{user.role === 'SUPER_ADMIN' && <option>Toate sectoarele</option>}{(data?.availableSectors || user.sector.split(' • ')).map((item) => <option key={item}>{item}</option>)}</select></label>
        <label><span>De la data</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)}/></label>
        <label><span>Până la data</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)}/></label>
      </section>
      <div className="stat-grid statistics-cards">
        {cards.map((card) => <article className="stat-card" key={card.label}><div className={`stat-icon ${card.tone}`}><card.icon size={20}/></div><div><span>{card.label}</span><strong>{card.value}</strong></div></article>)}
      </div>
      <div className="dashboard-grid statistics-grid">
        <section className="panel chart-panel">
          <div className="panel-heading"><div><span>TENDINȚĂ</span><h2>Înregistrări pe lună</h2></div></div>
          <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data?.trend || []}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e9edf5"/><XAxis dataKey="name" axisLine={false} tickLine={false}/><YAxis axisLine={false} tickLine={false} allowDecimals={false}/><Tooltip/><Area type="monotone" dataKey="aduceri" name="Aduceri silite" stroke="#2563eb" fill="#dbeafe"/><Area type="monotone" dataKey="procese" name="Procese verbale" stroke="#16a36a" fill="#dcfce7"/><Area type="monotone" dataKey="rap" name="RAP" stroke="#d99a16" fill="#fef3c7"/></AreaChart></ResponsiveContainer></div>
        </section>
        <section className="panel sector-stats">
          <div className="panel-heading"><div><span>REPARTIZARE</span><h2>Înregistrări pe sector</h2></div></div>
          <div className="sector-stat-list">{(data?.bySector || []).map((item) => <div key={item.sector}><span>{item.sector}</span><strong>{item.records}</strong></div>)}</div>
        </section>
      </div>
    </>
  )
}

function AuditJournal({ user }: { user: User }) {
  type AuditEntry = { id: string; date: string; user: string; role: string; action: string; module: string; details: string; ip: string }
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [search, setSearch] = useState('')
  const [moduleFilter, setModuleFilter] = useState('Toate modulele')
  const [actionFilter, setActionFilter] = useState('Toate acțiunile')
  const [error, setError] = useState('')

  const loadAudit = useCallback(async () => {
    try {
      const response = await apiFetch(apiUrl('/api/audit'), { headers: sessionHeaders(user) })
      if (!response.ok) throw new Error((await response.json()).error || 'Jurnalul nu a putut fi încărcat.')
      setEntries(await response.json())
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Eroare la încărcarea jurnalului.')
    }
  }, [user])

  useEffect(() => { void loadAudit() }, [loadAudit])

  const visibleEntries = entries.filter((entry) =>
    (moduleFilter === 'Toate modulele' || entry.module === moduleFilter) &&
    (actionFilter === 'Toate acțiunile' || entry.action === actionFilter) &&
    `${entry.user} ${entry.action} ${entry.module} ${entry.details}`.toLowerCase().includes(search.toLowerCase())
  )
  const modules = ['Toate modulele', ...Array.from(new Set(entries.map((entry) => entry.module)))]
  const actions = ['Toate acțiunile', ...Array.from(new Set(entries.map((entry) => entry.action)))]

  return (
    <>
      <div className="page-heading"><div><span className="eyebrow">ADMINISTRARE</span><h1>Jurnal de activitate</h1><p>Istoricul autentificărilor și al operațiunilor din aplicație.</p></div></div>
      {error && <div className="form-error">{error}</div>}
      <section className="panel audit-panel">
        <div className="audit-toolbar">
          <div className="search-box"><Search size={16}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Căutare în jurnal"/></div>
          <select value={moduleFilter} onChange={(event) => setModuleFilter(event.target.value)}>{modules.map((module) => <option key={module}>{module}</option>)}</select>
          <select value={actionFilter} onChange={(event) => setActionFilter(event.target.value)}>{actions.map((action) => <option key={action}>{action}</option>)}</select>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Data și ora</th><th>Utilizator</th><th>Rol</th><th>Acțiune</th><th>Modul</th><th>Detalii</th><th>IP</th></tr></thead>
            <tbody>{visibleEntries.map((entry) => (
              <tr key={entry.id}>
                <td>{new Date(entry.date).toLocaleString('ro-MD')}</td>
                <td><strong>{entry.user}</strong></td>
                <td>{entry.role}</td>
                <td><span className="status-pill">{entry.action}</span></td>
                <td>{entry.module}</td>
                <td>{entry.details}</td>
                <td>{entry.ip}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {visibleEntries.length === 0 && <div className="empty-table">Nu există operațiuni în jurnal.</div>}
      </section>
    </>
  )
}

function SettingsPage({ user, onBrandingChange }: { user: User; onBrandingChange: (next: Branding) => void }) {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [logoFileName, setLogoFileName] = useState('')
  const [logoProcessing, setLogoProcessing] = useState(false)

  const loadSettings = useCallback(async () => {
    try {
      const response = await apiFetch(apiUrl('/api/settings'), { headers: sessionHeaders(user) })
      if (!response.ok) throw new Error((await response.json()).error || 'Setările nu au putut fi încărcate.')
      setSettings(await response.json())
      setError('')
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Eroare la încărcarea setărilor.')
    }
  }, [user])

  useEffect(() => { void loadSettings() }, [loadSettings])

  async function uploadLogo(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) {
      setError('Logo-ul trebuie să fie PNG, JPG sau WebP și să nu depășească 20 MB înainte de optimizare.')
      event.currentTarget.value = ''
      return
    }
    event.currentTarget.value = ''
    setLogoProcessing(true)
    try {
      const optimizedFile = await compressImageFile(file, { maxSizeMB: 0.5, maxWidthOrHeight: 1200 })
      const logoData = await readFileAsDataUrl(optimizedFile)
      setSettings((current) => current ? { ...current, logoUrl: logoData } : current)
      setLogoFileName(`${file.name} · ${Math.max(1, Math.round(optimizedFile.size / 1024))} KB`)
      setError('')
      setSaved(false)
    } catch (compressionError) {
      setError(compressionError instanceof Error ? compressionError.message : 'Logo-ul nu a putut fi optimizat.')
    } finally {
      setLogoProcessing(false)
    }
  }

  function updatePermission(role: EditableRole, resource: PermissionResource, action: PermissionAction, value: boolean) {
    setSettings((current) => current ? {
      ...current,
      permissions: {
        ...current.permissions,
        [role]: {
          ...current.permissions[role],
          [resource]: { ...current.permissions[role][resource], [action]: value },
        },
      },
    } : current)
    setSaved(false)
  }

  async function saveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!settings) return
    try {
      const response = await apiFetch(apiUrl('/api/settings'), {
        method: 'PUT',
        headers: sessionHeaders(user, true),
        body: JSON.stringify(settings),
      })
      if (!response.ok) {
        setError((await response.json()).error || 'Setările nu au putut fi salvate.')
        setSaved(false)
        return
      }
      const updated = await response.json() as AppSettings
      setSettings(updated)
      onBrandingChange({ appName: updated.appName, logoUrl: updated.logoUrl })
      setError('')
      setSaved(true)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Eroare la salvarea setărilor.')
      setSaved(false)
    }
  }

  const roles: { id: EditableRole; label: string }[] = [
    { id: 'SECTOR_CHIEF', label: 'Șef de sector' },
    { id: 'USER', label: 'Utilizator' },
  ]
  const actions: { id: PermissionAction; label: string }[] = [
    { id: 'read', label: 'Vizualizare' },
    { id: 'create', label: 'Adăugare' },
    { id: 'update', label: 'Modificare' },
    { id: 'delete', label: 'Ștergere' },
  ]
  const resources: { id: PermissionResource; label: string; actions: PermissionAction[] }[] = [
    { id: 'records', label: 'Înregistrări', actions: ['read', 'create', 'update', 'delete'] },
    { id: 'files', label: 'Documente', actions: ['read', 'create', 'delete'] },
    { id: 'statistics', label: 'Statistici', actions: ['read'] },
  ]

  return (
    <>
      <div className="page-heading"><div><span className="eyebrow">ADMINISTRARE</span><h1>Setări</h1><p>Configurați aspectul aplicației și accesul rolurilor.</p></div></div>
      {error && <div className="form-error" role="alert">{error}</div>}
      {settings && (
        <form className="settings-page" onSubmit={(event) => void saveSettings(event)}>
          <section className="panel settings-section">
            <div className="panel-heading"><div><span>IDENTITATE</span><h2>Aspectul aplicației</h2></div></div>
            <div className="settings-general">
              <label><span>Denumirea aplicației</span><input value={settings.appName} maxLength={80} required onChange={(event) => { setSettings({ ...settings, appName: event.target.value }); setSaved(false) }}/></label>
              <div className="settings-upload-field"><span>Logo (PNG, JPG sau WebP)</span><FilePicker id="branding-logo-file" accept="image/png,image/jpeg,image/webp" fileName={logoFileName} hint="Maximum 20 MB · optimizare automată" disabled={logoProcessing} onChange={uploadLogo}/>{logoProcessing && <span className="upload-feedback" role="status"><LoadingSpinner/>Se optimizează sigla…</span>}</div>
              <div className="settings-logo-preview"><img src={settings.logoUrl || logo} alt={`Previzualizare siglă ${settings.appName}`}/><span>Previzualizare</span>{settings.logoUrl && <button type="button" className="secondary-button" onClick={() => { setSettings({ ...settings, logoUrl: '' }); setLogoFileName(''); setSaved(false) }}>Elimină</button>}</div>
            </div>
          </section>

          <section className="panel settings-section">
            <div className="panel-heading"><div><span>STRUCTURĂ</span><h2>Sectoare</h2></div></div>
            <div className="settings-sector-list">{settings.sectors.map((sector) => <div key={sector}><span>{sector}</span><small>Activ</small></div>)}</div>
            <p className="settings-note">Lista actuală de patru sectoare este păstrată fixă.</p>
          </section>

          <section className="panel settings-section settings-permissions">
            <div className="panel-heading"><div><span>CONTROL ACCES</span><h2>Permisiuni pe roluri</h2></div></div>
            <p className="settings-note">Super administratorul păstrează acces complet. Modificările pentru celelalte roluri se aplică la salvare.</p>
            {roles.map((role) => (
              <div className="settings-role" key={role.id}>
                <h3>{role.label}</h3>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Modul</th>{actions.map((action) => <th key={action.id}>{action.label}</th>)}</tr></thead>
                    <tbody>{resources.map((resource) => (
                      <tr key={resource.id}>
                        <td><strong>{resource.label}</strong></td>
                        {actions.map((action) => (
                          <td key={action.id} className="permission-cell">
                            {resource.actions.includes(action.id)
                              ? <input type="checkbox" aria-label={`${role.label} - ${resource.label} - ${action.label}`} checked={settings.permissions[role.id][resource.id][action.id]} onChange={(event) => updatePermission(role.id, resource.id, action.id, event.target.checked)}/>
                              : <span aria-hidden="true">—</span>}
                          </td>
                        ))}
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </div>
            ))}
          </section>

          <div className="settings-save">
            {saved && <span role="status">Setările au fost salvate.</span>}
            <button type="submit" className="primary-button" disabled={logoProcessing}>{logoProcessing ? 'Se optimizează sigla…' : 'Salvează setările'}</button>
          </div>
        </form>
      )}
    </>
  )
}

function FilePicker({ id, accept, fileName, hint, onChange, multiple = false, directory = false, buttonText = 'Alege un fișier', disabled = false }: {
  id: string
  accept?: string
  fileName: string
  hint: string
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void
  multiple?: boolean
  directory?: boolean
  buttonText?: string
  disabled?: boolean
}) {
  return (
    <div className={disabled ? 'file-picker disabled' : 'file-picker'}>
      <input id={id} className="file-picker-input" type="file" accept={accept} multiple={multiple} webkitdirectory={directory ? '' : undefined} aria-describedby={`${id}-hint`} disabled={disabled} onChange={onChange}/>
      <label className="file-picker-button" htmlFor={id}><Upload size={18}/><span>{buttonText}</span></label>
      <span className="file-picker-name">{fileName || 'Niciun fișier selectat'}</span>
      <small id={`${id}-hint`}>{hint}</small>
    </div>
  )
}

function NotesPage({ user }: { user: User }) {
  const [notes, setNotes] = useState<PersonalNote[]>([])
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<'updatedAt' | 'createdAt'>('updatedAt')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [imageData, setImageData] = useState<string | null>(null)
  const [imageFileName, setImageFileName] = useState('')
  const [imageError, setImageError] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [imageProcessing, setImageProcessing] = useState(false)

  const loadNotes = useCallback(async () => {
    try {
      const response = await apiFetch(apiUrl('/api/notes'), { headers: sessionHeaders(user) })
      if (!response.ok) {
        const body = await response.json() as { error?: string }
        throw new Error(body.error || 'Notițele nu au putut fi încărcate.')
      }
      setNotes(await response.json() as PersonalNote[])
      setError('')
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Notițele nu au putut fi încărcate.')
    }
  }, [user])

  useEffect(() => { void loadNotes() }, [loadNotes])

  function openNewNote() {
    setEditingId(null)
    setTitle('')
    setContent('')
    setImageData(null)
    setImageFileName('')
    setImageError('')
    setEditorOpen(true)
  }

  function openEditNote(note: PersonalNote) {
    setEditingId(note.id)
    setTitle(note.title)
    setContent(note.content)
    setImageData(note.imageData)
    setImageFileName(note.imageData ? 'Imagine deja atașată' : '')
    setImageError('')
    setEditorOpen(true)
  }

  async function uploadNoteImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) {
      setImageError('Imaginea trebuie să fie PNG, JPG sau WebP și să nu depășească 20 MB înainte de optimizare.')
      event.currentTarget.value = ''
      return
    }
    event.currentTarget.value = ''
    setImageProcessing(true)
    try {
      const optimizedFile = await compressImageFile(file, { maxSizeMB: 1.5, maxWidthOrHeight: 1920 })
      setImageData(await readFileAsDataUrl(optimizedFile))
      setImageFileName(`${file.name} · ${Math.max(1, Math.round(optimizedFile.size / 1024))} KB`)
      setImageError('')
    } catch (compressionError) {
      setImageError(compressionError instanceof Error ? compressionError.message : 'Imaginea nu a putut fi optimizată.')
    } finally {
      setImageProcessing(false)
    }
  }

  async function saveNote(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const response = await apiFetch(
        editingId ? apiUrl(`/api/notes/${editingId}`) : apiUrl('/api/notes'),
        {
          method: editingId ? 'PUT' : 'POST',
          headers: sessionHeaders(user, true),
          body: JSON.stringify({ title, content, imageData }),
        },
      )
      if (!response.ok) {
        const body = await response.json() as { error?: string }
        throw new Error(body.error || 'Notița nu a putut fi salvată.')
      }
      setEditorOpen(false)
      await loadNotes()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Notița nu a putut fi salvată.')
    } finally {
      setSaving(false)
    }
  }

  async function togglePin(note: PersonalNote) {
    try {
      const response = await apiFetch(apiUrl(`/api/notes/${note.id}`), {
        method: 'PUT',
        headers: sessionHeaders(user, true),
        body: JSON.stringify({ pinned: !note.pinned }),
      })
      if (!response.ok) {
        const body = await response.json() as { error?: string }
        throw new Error(body.error || 'Fixarea notiței nu a reușit.')
      }
      await loadNotes()
    } catch (pinError) {
      setError(pinError instanceof Error ? pinError.message : 'Fixarea notiței nu a reușit.')
    }
  }

  async function deleteNote(note: PersonalNote) {
    if (!window.confirm(`Ștergeți notița „${note.title}”?`)) return
    try {
      const response = await apiFetch(apiUrl(`/api/notes/${note.id}`), {
        method: 'DELETE',
        headers: sessionHeaders(user),
      })
      if (!response.ok) {
        const body = await response.json() as { error?: string }
        throw new Error(body.error || 'Notița nu a putut fi ștearsă.')
      }
      await loadNotes()
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Notița nu a putut fi ștearsă.')
    }
  }

  const visibleNotes = notes
    .filter((note) => `${note.title}\n${note.content}`.toLocaleLowerCase('ro').includes(search.toLocaleLowerCase('ro')))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b[sortBy].localeCompare(a[sortBy]))

  return (
    <>
      <div className="page-heading personal-page-heading">
        <div><span className="eyebrow">SPAȚIU PERSONAL</span><h1>Notițe</h1><p>Idei, memento-uri și lucruri importante, private contului dumneavoastră.</p></div>
        <button type="button" className="primary-button" onClick={openNewNote}><Plus size={16}/> Notiță nouă</button>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <section className="panel personal-toolbar">
        <label className="search-box"><Search size={16}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Caută în titlu sau conținut"/></label>
        <label className="sort-control"><span>Sortare</span><select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)}><option value="updatedAt">Modificate recent</option><option value="createdAt">Create recent</option></select></label>
      </section>
      {visibleNotes.length === 0
        ? <section className="panel personal-empty"><FileText size={28}/><strong>{search ? 'Nu s-au găsit notițe' : 'Încă nu aveți notițe'}</strong><span>{search ? 'Încercați alt termen de căutare.' : 'Creați o notiță pentru a salva informații importante.'}</span></section>
        : <section className="personal-notes-grid">{visibleNotes.map((note) => (
          <article className={note.pinned ? 'panel personal-note-card pinned' : 'panel personal-note-card'} key={note.id}>
            <header><h2>{note.title}</h2><div className="personal-card-actions">
              <button type="button" className="icon-button" aria-label={note.pinned ? 'Anulează fixarea' : 'Fixează notița'} title={note.pinned ? 'Anulează fixarea' : 'Fixează'} onClick={() => void togglePin(note)}>{note.pinned ? <PinOff size={16}/> : <Pin size={16}/>}</button>
              <button type="button" className="icon-button" aria-label="Editează notița" onClick={() => openEditNote(note)}><Pencil size={15}/></button>
              <button type="button" className="icon-button" aria-label="Șterge notița" onClick={() => void deleteNote(note)}><Trash2 size={15}/></button>
            </div></header>
            {note.imageData && <img className="personal-note-image" src={note.imageData} alt={`Imagine atașată la notița ${note.title}`} loading="lazy"/>}
            <p className="personal-note-content">{note.content}</p>
            <footer><span>{note.pinned ? 'Fixată' : 'Notiță personală'}</span><time>Modificată {new Date(note.updatedAt).toLocaleString('ro-MD')}</time></footer>
          </article>
        ))}</section>}
      {editorOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditorOpen(false) }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="note-editor-title">
            <div className="modal-heading"><div><span className="eyebrow">{editingId ? 'MODIFICARE' : 'SPAȚIU PERSONAL'}</span><h2 id="note-editor-title">{editingId ? 'Editează notița' : 'Notiță nouă'}</h2></div><button type="button" className="icon-button" aria-label="Închide" onClick={() => setEditorOpen(false)}><X size={18}/></button></div>
            <form className="personal-editor" onSubmit={(event) => void saveNote(event)}>
              <label><span>Titlu</span><input value={title} maxLength={120} required onChange={(event) => setTitle(event.target.value)}/></label>
              <label><span>Conținut</span><textarea value={content} maxLength={20_000} rows={8} required onChange={(event) => setContent(event.target.value)}/></label>
              <div className="personal-image-field">
                <span>Imagine (opțional)</span>
                <FilePicker id="note-image-file" accept="image/png,image/jpeg,image/webp" fileName={imageFileName} hint="PNG, JPG sau WebP · maximum 20 MB · optimizare automată" disabled={saving || imageProcessing} onChange={uploadNoteImage}/>
                {imageProcessing && <span className="upload-feedback" role="status"><LoadingSpinner/>Se optimizează imaginea…</span>}
                {imageError && <span className="personal-image-error" role="alert">{imageError}</span>}
                {imageData && <div className="personal-image-preview"><img src={imageData} alt="Previzualizarea imaginii atașate"/><button type="button" className="secondary-button" onClick={() => { setImageData(null); setImageFileName(''); setImageError('') }}>Elimină imaginea</button></div>}
              </div>
              <div className="modal-actions"><button type="button" className="secondary-button" disabled={saving || imageProcessing} onClick={() => setEditorOpen(false)}>Anulează</button><button type="submit" className="primary-button" disabled={saving || imageProcessing}>{saving ? 'Se salvează…' : imageProcessing ? 'Se optimizează…' : 'Salvează notița'}</button></div>
            </form>
          </section>
        </div>
      )}
    </>
  )
}

function PasswordVaultPage({ user }: { user: User }) {
  const [entries, setEntries] = useState<VaultEntry[]>([])
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<'serviceName' | 'updatedAt'>('serviceName')
  const [locked, setLocked] = useState(false)
  const [error, setError] = useState('')
  const [copyNotice, setCopyNotice] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [serviceName, setServiceName] = useState('')
  const [websiteUrl, setWebsiteUrl] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [description, setDescription] = useState('')
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string>>({})
  const passwordTimers = useRef(new Map<string, number>())
  const copyTimer = useRef<number | null>(null)
  const isMounted = useRef(false)

  const loadEntries = useCallback(async () => {
    try {
      const response = await apiFetch(apiUrl('/api/vault'), { headers: sessionHeaders(user) })
      if (!response.ok) {
        const body = await response.json() as { error?: string }
        if (response.status === 503) setLocked(true)
        throw new Error(body.error || 'Credentialele nu au putut fi încărcate.')
      }
      setEntries(await response.json() as VaultEntry[])
      setLocked(false)
      setError('')
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Credentialele nu au putut fi încărcate.')
    }
  }, [user])

  useEffect(() => { void loadEntries() }, [loadEntries])
  useEffect(() => {
    isMounted.current = true
    return () => {
      isMounted.current = false
      passwordTimers.current.forEach((timer) => window.clearTimeout(timer))
      passwordTimers.current.clear()
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current)
    }
  }, [])

  function openNewEntry() {
    setEditingId(null)
    setServiceName('')
    setWebsiteUrl('')
    setUsername('')
    setPassword('')
    setDescription('')
    setModalOpen(true)
  }

  function openEditEntry(entry: VaultEntry) {
    setEditingId(entry.id)
    setServiceName(entry.serviceName)
    setWebsiteUrl(entry.websiteUrl)
    setUsername(entry.username)
    setPassword('')
    setDescription(entry.description)
    setModalOpen(true)
  }

  async function saveEntry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const enteredUrl = websiteUrl.trim()
    const normalizedUrl = /^[a-z][a-z\d+.-]*:/i.test(enteredUrl) ? enteredUrl : `https://${enteredUrl}`
    const payload: Record<string, string> = {
      serviceName,
      websiteUrl: normalizedUrl,
      username,
      description,
    }
    if (!editingId || password) payload.password = password
    try {
      const response = await apiFetch(
        editingId ? apiUrl(`/api/vault/${editingId}`) : apiUrl('/api/vault'),
        {
          method: editingId ? 'PUT' : 'POST',
          headers: sessionHeaders(user, true),
          body: JSON.stringify(payload),
        },
      )
      if (!response.ok) {
        const body = await response.json() as { error?: string }
        if (response.status === 503) setLocked(true)
        throw new Error(body.error || 'Credentialul nu a putut fi salvat.')
      }
      setModalOpen(false)
      setPassword('')
      await loadEntries()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Credentialul nu a putut fi salvat.')
    }
  }

  async function requestPassword(entry: VaultEntry): Promise<string> {
    const response = await apiFetch(apiUrl(`/api/vault/${entry.id}/reveal`), {
      method: 'POST',
      headers: sessionHeaders(user),
    })
    if (!response.ok) {
      const body = await response.json() as { error?: string }
      if (response.status === 503) setLocked(true)
      throw new Error(body.error || 'Parola nu a putut fi accesată.')
    }
    const body = await response.json() as { password?: string }
    if (typeof body.password !== 'string') throw new Error('Răspuns invalid de la server.')
    return body.password
  }

  async function toggleReveal(entry: VaultEntry) {
    const existing = revealedPasswords[entry.id]
    if (existing !== undefined) {
      const timer = passwordTimers.current.get(entry.id)
      if (timer !== undefined) window.clearTimeout(timer)
      passwordTimers.current.delete(entry.id)
      setRevealedPasswords((current) => {
        const next = { ...current }
        delete next[entry.id]
        return next
      })
      return
    }
    try {
      const secret = await requestPassword(entry)
      if (!isMounted.current) return
      setRevealedPasswords((current) => ({ ...current, [entry.id]: secret }))
      const timer = window.setTimeout(() => {
        setRevealedPasswords((current) => {
          const next = { ...current }
          delete next[entry.id]
          return next
        })
        passwordTimers.current.delete(entry.id)
      }, 20_000)
      passwordTimers.current.set(entry.id, timer)
      setError('')
    } catch (revealError) {
      setError(revealError instanceof Error ? revealError.message : 'Parola nu a putut fi accesată.')
    }
  }

  function showCopyNotice(message: string) {
    setCopyNotice(message)
    if (copyTimer.current !== null) window.clearTimeout(copyTimer.current)
    copyTimer.current = window.setTimeout(() => setCopyNotice(''), 2200)
  }

  async function copyValue(value: string, message: string) {
    try {
      await navigator.clipboard.writeText(value)
      showCopyNotice(message)
      setError('')
    } catch {
      setError('Clipboard-ul nu este disponibil în acest browser.')
    }
  }

  async function copyPassword(entry: VaultEntry) {
    try {
      const secret = await requestPassword(entry)
      if (!isMounted.current) return
      await navigator.clipboard.writeText(secret)
      if (!isMounted.current) return
      showCopyNotice('Parolă copiată!')
      setError('')
    } catch (copyError) {
      setError(copyError instanceof Error ? copyError.message : 'Parola nu a putut fi copiată.')
    }
  }

  async function deleteEntry(entry: VaultEntry) {
    if (!window.confirm(`Ștergeți datele salvate pentru „${entry.serviceName}”?`)) return
    try {
      const response = await apiFetch(apiUrl(`/api/vault/${entry.id}`), {
        method: 'DELETE',
        headers: sessionHeaders(user),
      })
      if (!response.ok) {
        const body = await response.json() as { error?: string }
        throw new Error(body.error || 'Credentialul nu a putut fi șters.')
      }
      const timer = passwordTimers.current.get(entry.id)
      if (timer !== undefined) window.clearTimeout(timer)
      passwordTimers.current.delete(entry.id)
      setRevealedPasswords((current) => {
        const next = { ...current }
        delete next[entry.id]
        return next
      })
      await loadEntries()
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Credentialul nu a putut fi șters.')
    }
  }

  const visibleEntries = entries
    .filter((entry) => `${entry.serviceName}\n${entry.websiteUrl}\n${entry.username}`.toLocaleLowerCase('ro').includes(search.toLocaleLowerCase('ro')))
    .sort((a, b) => sortBy === 'serviceName'
      ? a.serviceName.localeCompare(b.serviceName, 'ro')
      : b.updatedAt.localeCompare(a.updatedAt))

  return (
    <>
      <div className="page-heading personal-page-heading">
        <div><span className="eyebrow">SEIF PERSONAL</span><h1>Parole</h1><p>Credentialele sunt criptate pe server și vizibile doar contului dumneavoastră.</p></div>
        <button type="button" className="primary-button" onClick={openNewEntry} disabled={locked}><Plus size={16}/> Adaugă credential</button>
      </div>
      <div className="vault-prototype-warning" role="note">Modul de test: datele sunt păstrate doar cât timp serverul rulează. Folosiți exclusiv credentiale fictive până la conectarea stocării persistente.</div>
      {locked && <div className="vault-locked" role="status"><ShieldCheck size={20}/><span><strong>Seiful este blocat</strong> Administratorul trebuie să configureze cheia AES-256-GCM în mediul backend înainte de a salva sau accesa parole.</span></div>}
      {error && <div className="form-error" role="alert">{error}</div>}
      {copyNotice && <div className="copy-confirmation" role="status">{copyNotice}</div>}
      <section className="panel personal-toolbar">
        <label className="search-box"><Search size={16}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Caută site, URL sau login"/></label>
        <label className="sort-control"><span>Sortare</span><select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)}><option value="serviceName">Alfabetic</option><option value="updatedAt">Modificate recent</option></select></label>
      </section>
      {visibleEntries.length === 0
        ? <section className="panel personal-empty"><ShieldCheck size={28}/><strong>{locked ? 'Parolele nu sunt disponibile' : search ? 'Nu s-au găsit credentiale' : 'Seiful este gol'}</strong><span>{locked ? 'Nu introduceți parole reale până la configurarea criptării.' : search ? 'Încercați alt termen de căutare.' : 'Adăugați un credential pentru a începe.'}</span></section>
        : <section className="vault-grid">{visibleEntries.map((entry) => (
          <article className="panel vault-card" key={entry.id}>
            <header><div><span className="eyebrow">SERVICIU</span><h2>{entry.serviceName}</h2></div><div className="personal-card-actions">
              <button type="button" className="icon-button" aria-label="Editează credentialul" onClick={() => openEditEntry(entry)}><Pencil size={15}/></button>
              <button type="button" className="icon-button" aria-label="Șterge credentialul" onClick={() => void deleteEntry(entry)}><Trash2 size={15}/></button>
            </div></header>
            <div className="vault-field"><span>Adresă web</span><div className="vault-link-row"><a href={entry.websiteUrl} target="_blank" rel="noopener noreferrer">{entry.websiteUrl}</a><button type="button" className="icon-button" aria-label="Copiază linkul" title="Copiază linkul" onClick={() => void copyValue(entry.websiteUrl, 'Link copiat!')}><Copy size={15}/></button><a className="icon-button" href={entry.websiteUrl} target="_blank" rel="noopener noreferrer" aria-label="Deschide site-ul" title="Deschide site-ul"><ExternalLink size={15}/></a></div></div>
            <div className="vault-field"><span>Login</span><div className="vault-copy-row"><strong>{entry.username}</strong><button type="button" className="icon-button" aria-label="Copiază loginul" title="Copiază loginul" onClick={() => void copyValue(entry.username, 'Login copiat!')}><Copy size={15}/></button></div></div>
            <div className="vault-field"><span>Parolă</span><div className="vault-copy-row"><code>{revealedPasswords[entry.id] ?? '••••••••'}</code><button type="button" className="icon-button" aria-label={revealedPasswords[entry.id] !== undefined ? 'Ascunde parola' : 'Afișează parola'} title={revealedPasswords[entry.id] !== undefined ? 'Ascunde parola' : 'Afișează parola'} onClick={() => void toggleReveal(entry)}>{revealedPasswords[entry.id] !== undefined ? <EyeOff size={15}/> : <Eye size={15}/>}</button><button type="button" className="icon-button" aria-label="Copiază parola" title="Copiază parola" onClick={() => void copyPassword(entry)}><Copy size={15}/></button></div></div>
            {entry.description && <p className="vault-description">{entry.description}</p>}
            <footer>Modificat {new Date(entry.updatedAt).toLocaleString('ro-MD')}</footer>
          </article>
        ))}</section>}
      {modalOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) { setModalOpen(false); setPassword('') } }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="vault-editor-title">
            <div className="modal-heading"><div><span className="eyebrow">SEIF PERSONAL</span><h2 id="vault-editor-title">{editingId ? 'Editează credentialul' : 'Credential nou'}</h2></div><button type="button" className="icon-button" aria-label="Închide" onClick={() => { setModalOpen(false); setPassword('') }}><X size={18}/></button></div>
            <form className="personal-editor" onSubmit={(event) => void saveEntry(event)}>
              <label><span>Site sau serviciu</span><input value={serviceName} maxLength={120} required onChange={(event) => setServiceName(event.target.value)}/></label>
              <label><span>Adresă web (HTTP/HTTPS)</span><input value={websiteUrl} maxLength={2048} placeholder="exemplu.md sau https://exemplu.md" required onChange={(event) => setWebsiteUrl(event.target.value)}/></label>
              <label><span>Login</span><input value={username} maxLength={200} required autoComplete="off" onChange={(event) => setUsername(event.target.value)}/></label>
              <label><span>{editingId ? 'Parolă nouă (opțional)' : 'Parolă'}</span><input value={password} type="password" maxLength={2048} required={!editingId} autoComplete="new-password" onChange={(event) => setPassword(event.target.value)}/></label>
              <label><span>Descriere (opțional)</span><textarea value={description} maxLength={2000} rows={3} onChange={(event) => setDescription(event.target.value)}/></label>
              <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => { setModalOpen(false); setPassword('') }}>Anulează</button><button type="submit" className="primary-button">Salvează</button></div>
            </form>
          </section>
        </div>
      )}
    </>
  )
}

function NotificationsPage({ user, onUnreadChange }: { user: User; onUnreadChange: (count: number) => void }) {
  type NotificationItem = {
    id: string
    title: string
    message: string
    targetLabel: string
    createdAt: string
    createdBy: string
    isRead: boolean
  }
  type Recipient = { id: string; name: string; status: 'Activ' | 'Blocat' }
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [recipients, setRecipients] = useState<Recipient[]>([])
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [target, setTarget] = useState<'all' | 'sector' | 'users'>('all')
  const [sector, setSector] = useState('Sector 1')
  const [selectedUsers, setSelectedUsers] = useState<string[]>([])
  const [showUnreadOnly, setShowUnreadOnly] = useState(false)
  const [error, setError] = useState('')

  const loadNotifications = useCallback(async () => {
    try {
      const response = await apiFetch(apiUrl('/api/notifications'), {
        headers: sessionHeaders(user),
      })
      if (!response.ok) throw new Error((await response.json()).error || 'Notificările nu au putut fi încărcate.')
      const items = await response.json() as NotificationItem[]
      setNotifications(items)
      onUnreadChange(items.filter((item) => !item.isRead).length)
      setError('')
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Eroare la încărcarea notificărilor.')
    }
  }, [onUnreadChange, user])

  useEffect(() => { void loadNotifications() }, [loadNotifications])

  useEffect(() => {
    if (user.role !== 'SUPER_ADMIN') return
    let active = true
    apiFetch(apiUrl('/api/users'), { headers: sessionHeaders(user) })
      .then(async (response) => {
        if (!response.ok) throw new Error((await response.json()).error || 'Lista utilizatorilor nu a putut fi încărcată.')
        return await response.json() as Recipient[]
      })
      .then((items) => {
        if (active) setRecipients(items.filter((item) => item.status === 'Activ'))
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Eroare la încărcarea utilizatorilor.')
      })
    return () => { active = false }
  }, [user])

  async function markAsRead(item: NotificationItem) {
    try {
      const response = await apiFetch(apiUrl(`/api/notifications/${item.id}/read`), {
        method: 'PUT',
        headers: sessionHeaders(user),
      })
      if (!response.ok) throw new Error((await response.json()).error || 'Notificarea nu a putut fi marcată ca citită.')
      await loadNotifications()
    } catch (readError) {
      setError(readError instanceof Error ? readError.message : 'Eroare la actualizarea notificării.')
    }
  }

  async function deleteNotification(item: NotificationItem) {
    if (!window.confirm(`Ștergeți anunțul „${item.title}”?`)) return
    try {
      const response = await apiFetch(apiUrl(`/api/notifications/${item.id}`), {
        method: 'DELETE',
        headers: sessionHeaders(user),
      })
      if (!response.ok) throw new Error((await response.json()).error || 'Anunțul nu a putut fi șters.')
      await loadNotifications()
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Eroare la ștergerea anunțului.')
    }
  }

  async function publishNotification(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (target === 'users' && selectedUsers.length === 0) {
      setError('Selectați cel puțin un utilizator.')
      return
    }
    try {
      const response = await apiFetch(apiUrl('/api/notifications'), {
        method: 'POST',
        headers: sessionHeaders(user, true),
        body: JSON.stringify({
          title,
          message,
          target,
          sector: target === 'sector' ? sector : undefined,
          users: target === 'users' ? selectedUsers : [],
        }),
      })
      if (!response.ok) throw new Error((await response.json()).error || 'Anunțul nu a putut fi publicat.')
      setTitle('')
      setMessage('')
      setTarget('all')
      setSelectedUsers([])
      setError('')
      await loadNotifications()
    } catch (publishError) {
      setError(publishError instanceof Error ? publishError.message : 'Eroare la publicarea anunțului.')
    }
  }

  const visibleNotifications = notifications.filter((item) => !showUnreadOnly || !item.isRead)

  return (
    <>
      <div className="page-heading"><div><span className="eyebrow">CENTRU DE INFORMARE</span><h1>Notificări</h1><p>Anunțuri pentru contul dumneavoastră și sector.</p></div></div>
      {error && <div className="form-error" role="alert">{error}</div>}
      {user.role === 'SUPER_ADMIN' && (
        <section className="panel notification-compose">
          <div className="panel-heading"><div><span>ADMINISTRARE</span><h2>Publică un anunț</h2></div></div>
          <form className="notification-form" onSubmit={(event) => void publishNotification(event)}>
            <label><span>Titlu</span><input value={title} maxLength={120} required onChange={(event) => setTitle(event.target.value)}/></label>
            <label><span>Destinatari</span><select value={target} onChange={(event) => { setTarget(event.target.value as typeof target); setError('') }}><option value="all">Toți utilizatorii</option><option value="sector">Un sector</option><option value="users">Utilizatori selectați</option></select></label>
            {target === 'sector' && <label><span>Sector</span><select value={sector} onChange={(event) => setSector(event.target.value)}>{['Sector 1','Sector 2','Sector 3','Sector 4'].map((item) => <option key={item}>{item}</option>)}</select></label>}
            {target === 'users' && <div className="notification-recipient-list"><span>Selectați utilizatorii</span>{recipients.map((recipient) => <label key={recipient.id}><input type="checkbox" checked={selectedUsers.includes(recipient.name)} onChange={(event) => setSelectedUsers((current) => event.target.checked ? [...current, recipient.name] : current.filter((name) => name !== recipient.name))}/>{recipient.name}</label>)}</div>}
            <label className="notification-message"><span>Mesaj</span><textarea value={message} maxLength={3000} rows={4} required onChange={(event) => setMessage(event.target.value)}/></label>
            <button type="submit" className="primary-button">Publică anunțul</button>
          </form>
        </section>
      )}
      <section className="panel notification-list">
        <div className="notification-toolbar">
          <div><h2>Mesaje primite</h2><span>{notifications.filter((item) => !item.isRead).length} necitite</span></div>
          <button type="button" className="secondary-button" aria-pressed={showUnreadOnly} onClick={() => setShowUnreadOnly((current) => !current)}>{showUnreadOnly ? 'Arată toate' : 'Doar necitite'}</button>
        </div>
        {visibleNotifications.length === 0
          ? <div className="empty-table">{showUnreadOnly ? 'Nu aveți notificări necitite.' : 'Nu aveți notificări.'}</div>
          : <div className="notification-cards">{visibleNotifications.map((item) => (
            <article className={item.isRead ? 'notification-card' : 'notification-card unread'} key={item.id}>
              <div className="notification-card-heading"><div><span className={item.isRead ? 'notification-status read' : 'notification-status'}>{item.isRead ? 'Citită' : 'Nouă'}</span><h3>{item.title}</h3></div><time>{new Date(item.createdAt).toLocaleString('ro-MD')}</time></div>
              <p>{item.message}</p>
              <div className="notification-card-footer"><span>{item.createdBy} · {item.targetLabel}</span><div className="notification-actions">{!item.isRead && <button type="button" className="secondary-button" onClick={() => void markAsRead(item)}>Marchează ca citită</button>}{user.role === 'SUPER_ADMIN' && <button type="button" className="icon-button" aria-label={`Șterge anunțul ${item.title}`} onClick={() => void deleteNotification(item)}><Trash2 size={15}/></button>}</div></div>
            </article>
          ))}</div>}
      </section>
    </>
  )
}

function FileManager({ user }: { user: User }) {
  type ManagedFolder = {
    id: string
    name: string
    ownerId: string
    owner: string
    createdAt: string
    deleted?: boolean
    deletedAt?: string
    deletedBy?: string
    fileCount: number
  }
  type ManagedFile = {
    id: string
    name: string
    type: string
    size: number
    folderId: string
    folder: string
    ownerId: string
    sector: string
    owner: string
    sharedWith: string[]
    shareMode: 'none' | 'sector' | 'users'
    sharedUsers: string[]
    deleted: boolean
    content: string
  }
  const [folders, setFolders] = useState<ManagedFolder[]>([])
  const [files, setFiles] = useState<ManagedFile[]>([])
  const [activeView, setActiveView] = useState<'files' | 'trash'>('files')
  const [selectedFolderId, setSelectedFolderId] = useState('')
  const [folderView, setFolderView] = useState(true)
  const [search, setSearch] = useState('')
  const [uploadOpen, setUploadOpen] = useState(false)
  const [selectedFiles, setSelectedFiles] = useState<File[]>([])
  const [uploadMode, setUploadMode] = useState<'files' | 'folder'>('files')
  const [sharedWith, setSharedWith] = useState<string[]>([])
  const [shareMode, setShareMode] = useState<'none' | 'sector' | 'users'>('none')
  const [sharedUsers, setSharedUsers] = useState<string[]>([])
  const [availableUsers, setAvailableUsers] = useState<{ name: string }[]>([])
  const [folderOpen, setFolderOpen] = useState(false)
  const [folderName, setFolderName] = useState('')
  const [folderSaving, setFolderSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadError, setUploadError] = useState('')
  const [uploadStage, setUploadStage] = useState<'compressing' | 'reading' | 'uploading'>('compressing')
  const [compressionProgress, setCompressionProgress] = useState(0)

  const isAdmin = user.role === 'SUPER_ADMIN'
  const ownedFolders = folders.filter((folder) => folder.ownerId === user.id && !folder.deleted)
  const selectedFolder = folders.find((folder) => folder.id === selectedFolderId && !folder.deleted)

  const loadFiles = useCallback(async () => {
    setLoading(true)
    try {
      const [folderResponse, fileResponse] = await Promise.all([
        apiFetch(apiUrl('/api/files/folders'), { headers: sessionHeaders(user) }),
        apiFetch(apiUrl('/api/files'), { headers: sessionHeaders(user) }),
      ])
      if (!folderResponse.ok || !fileResponse.ok) throw new Error('Nu s-au putut încărca documentele.')
      const loadedFolders = await folderResponse.json() as ManagedFolder[]
      setFolders(loadedFolders)
      setSelectedFolderId((current) => loadedFolders.some((folder) => folder.id === current && !folder.deleted) ? current : '')
      setFiles(await fileResponse.json())
      setError('')
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Eroare la încărcarea documentelor.')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => { void loadFiles() }, [loadFiles])
  useEffect(() => {
    if (user.role !== 'SUPER_ADMIN') return
    let active = true
    void apiFetch(apiUrl('/api/users'), { headers: sessionHeaders(user) })
      .then(async (response) => {
        if (!response.ok) throw new Error((await response.json()).error || 'Lista utilizatorilor nu a putut fi încărcată.')
        return await response.json() as { name: string }[]
      })
      .then((items) => {
        if (active) setAvailableUsers(items.filter((item) => item.name !== user.name))
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Eroare la încărcarea utilizatorilor.')
      })
    return () => { active = false }
  }, [user])

  async function createFolder() {
    setError('')
    setFolderOpen(true)
  }

  function openUploadDialog() {
    const targetFolderId = selectedFolderId && ownedFolders.some((folder) => folder.id === selectedFolderId)
      ? selectedFolderId
      : ownedFolders[0]?.id
    if (!targetFolderId) {
      setError('Creați mai întâi un dosar personal pentru a încărca fișiere.')
      return
    }
    setSelectedFolderId(targetFolderId)
    setSelectedFiles([])
    setUploadMode('files')
    setUploadError('')
    setSuccess('')
    setUploadProgress(0)
    setUploadOpen(true)
  }

  async function submitFolder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = folderName.trim()
    if (!name) return
    setFolderSaving(true)
    try {
      const response = await apiFetch(apiUrl('/api/files/folders'), {
        method: 'POST',
        headers: sessionHeaders(user, true),
        body: JSON.stringify({ name }),
      })
      if (!response.ok) {
        setError((await response.json()).error || 'Dosarul nu a putut fi creat.')
        return
      }
      const createdFolder = await response.json() as ManagedFolder
      setError('')
      setSuccess(`Dosarul „${createdFolder.name}” a fost creat.`)
      setFolderOpen(false)
      setFolderName('')
      await loadFiles()
      setSelectedFolderId(createdFolder.id)
      setFolderView(false)
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Dosarul nu a putut fi creat.')
    } finally {
      setFolderSaving(false)
    }
  }

  async function uploadFile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedFolderId || !ownedFolders.some((folder) => folder.id === selectedFolderId)) {
      setUploadError('Selectați un dosar personal înainte de încărcare.')
      return
    }
    if (selectedFiles.length === 0) {
      setUploadError(uploadMode === 'folder' ? 'Selectați o mapă.' : 'Selectați cel puțin un fișier.')
      return
    }
    const oversized = selectedFiles.find((file) => file.size > 100 * 1024 * 1024)
    if (oversized) {
      setUploadError(`Fișierul „${oversized.name}” depășește limita de 100 MB.`)
      return
    }
    setUploading(true)
    setUploadProgress(0)
    setCompressionProgress(0)
    setUploadError('')
    setSuccess('')
    try {
      let totalBytesSaved = 0
      for (let index = 0; index < selectedFiles.length; index += 1) {
        const selectedFile = selectedFiles[index]
        setUploadStage('compressing')
        setCompressionProgress(0)
        const optimizedFile = await compressImageFile(selectedFile, {
          maxSizeMB: 2,
          maxWidthOrHeight: 2048,
          onProgress: (progress) => setCompressionProgress(Math.round(progress)),
        })
        totalBytesSaved += Math.max(0, selectedFile.size - optimizedFile.size)
        setUploadStage('reading')
        const content = await readFileAsDataUrl(optimizedFile)
        setUploadStage('uploading')
        const response = await apiFetch(apiUrl('/api/files'), {
          method: 'POST',
          headers: sessionHeaders(user, true),
          body: JSON.stringify({
            name: optimizedFile.name,
            type: optimizedFile.type || selectedFile.type,
            size: optimizedFile.size,
            folderId: selectedFolderId,
            sector: user.sector.includes('Sector') ? user.sector : 'Sector 1',
            sharedWith,
            shareMode,
            sharedUsers,
            content,
          }),
        })
        if (!response.ok) {
          const message = (await response.json()).error || `Fișierul „${selectedFile.name}” nu a putut fi încărcat.`
          if (index > 0) {
            setSelectedFiles(selectedFiles.slice(index))
            setUploadError(`S-au încărcat ${index} fișiere înainte de eroare. ${message} În listă au rămas doar fișierele neîncărcate; puteți reîncerca.`)
          } else {
            setUploadError(message)
          }
          return
        }
        setUploadProgress(index + 1)
      }
      const completedCount = selectedFiles.length
      setUploadOpen(false)
      setSelectedFiles([])
      setSharedWith([])
      const savedMessage = totalBytesSaved > 0 ? ` S-au economisit ${formatSize(totalBytesSaved)} prin optimizarea imaginilor.` : ''
      setSuccess(`${completedCount} ${completedCount === 1 ? 'fișier a fost încărcat' : 'fișiere au fost încărcate'} cu succes.${savedMessage}`)
      await loadFiles()
    } catch (uploadFailure) {
      setUploadError(uploadFailure instanceof Error ? uploadFailure.message : 'Fișierele nu au putut fi încărcate.')
    } finally {
      setUploading(false)
    }
  }

  async function restoreFile(file: ManagedFile) {
    const response = await apiFetch(apiUrl(`/api/files/${file.id}/restore`), {
      method: 'PUT',
      headers: sessionHeaders(user),
    })
    if (response.ok) await loadFiles()
    else setError((await response.json()).error || 'Fișierul nu a putut fi restaurat.')
  }

  async function moveFileToTrash(file: ManagedFile) {
    if (!window.confirm(`Mutați fișierul „${file.name}” în coșul de gunoi? Îl veți putea restaura ulterior.`)) return
    const response = await apiFetch(apiUrl(`/api/files/${file.id}/trash`), {
      method: 'PUT',
      headers: sessionHeaders(user),
    })
    if (response.ok) {
      setSuccess(`Fișierul „${file.name}” a fost mutat în coșul de gunoi.`)
      await loadFiles()
    } else setError((await response.json()).error || 'Fișierul nu a putut fi mutat în coș.')
  }

  async function deleteForever(file: ManagedFile) {
    if (!window.confirm(`Ștergeți definitiv fișierul „${file.name}” și copia din Google Drive? Acțiunea nu poate fi anulată.`)) return
    const response = await apiFetch(apiUrl(`/api/files/${file.id}`), {
      method: 'DELETE',
      headers: sessionHeaders(user),
    })
    if (response.ok) {
      setSuccess(`Fișierul „${file.name}” a fost șters definitiv din Google Drive.`)
      await loadFiles()
    }
    else setError((await response.json()).error || 'Fișierul nu a putut fi șters definitiv.')
  }

  async function deleteFolder(folder: ManagedFolder) {
    const count = folder.fileCount
    if (!window.confirm(`Mutați dosarul „${folder.name}” și cele ${count} fișiere din el în coșul de gunoi? Le veți putea restaura ulterior.`)) return
    setError('')
    setSuccess('')
    const response = await apiFetch(apiUrl(`/api/files/folders/${folder.id}/trash`), {
      method: 'PUT',
      headers: sessionHeaders(user),
    })
    if (!response.ok) {
      setError((await response.json()).error || 'Dosarul nu a putut fi mutat în coș.')
      return
    }
    setSelectedFolderId('')
    setFolderView(true)
    setSuccess(`Dosarul „${folder.name}” a fost mutat în coșul de gunoi.`)
    await loadFiles()
  }

  async function restoreFolder(folder: ManagedFolder) {
    setError('')
    setSuccess('')
    const response = await apiFetch(apiUrl(`/api/files/folders/${folder.id}/restore`), {
      method: 'PUT',
      headers: sessionHeaders(user),
    })
    if (response.ok) {
      setSuccess(`Dosarul „${folder.name}” a fost restaurat.`)
      await loadFiles()
    } else setError((await response.json()).error || 'Dosarul nu a putut fi restaurat.')
  }

  async function deleteFolderForever(folder: ManagedFolder) {
    const count = folder.fileCount
    if (!window.confirm(`Ștergeți definitiv dosarul „${folder.name}” și toate cele ${count} fișiere din el? Copiile din Google Drive vor fi șterse. Acțiunea nu poate fi anulată.`)) return
    setError('')
    setSuccess('')
    const response = await apiFetch(apiUrl(`/api/files/folders/${folder.id}`), {
      method: 'DELETE',
      headers: sessionHeaders(user),
    })
    if (!response.ok) {
      setError((await response.json()).error || 'Dosarul și fișierele sale nu au putut fi șterse definitiv.')
      return
    }
    setSuccess(`Dosarul „${folder.name}” și ${count} fișiere au fost șterse definitiv.`)
    await loadFiles()
  }

  function downloadFile(file: ManagedFile) {
    const link = document.createElement('a')
    link.href = file.content
    link.download = file.name
    link.click()
  }

  function formatSize(size: number) {
    return size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`
  }

  async function downloadFolder() {
    const folderFiles = visibleFiles.filter((file) => !file.deleted)
    if (folderFiles.length === 0) {
      setError('Dosarul nu conține fișiere.')
      return
    }
    const zip = new JSZip()
    for (const file of folderFiles) {
      const base64 = file.content.includes(',') ? file.content.split(',')[1] : file.content
      zip.file(file.name, base64, { base64: true })
    }
    const archive = await zip.generateAsync({ type: 'blob' })
    const url = URL.createObjectURL(archive)
    const link = document.createElement('a')
    link.href = url
    link.download = `${selectedFolder?.name || 'toate-fisierele'}.zip`
    link.click()
    URL.revokeObjectURL(url)
  }

  const visibleFiles = files.filter((file) =>
    (activeView === 'trash' ? file.deleted : !file.deleted) &&
    (selectedFolderId === '' || file.folderId === selectedFolderId) &&
    `${file.name} ${file.owner} ${file.sector}`.toLowerCase().includes(search.toLowerCase())
  )
  const visibleFolders = folders.filter((folder) =>
    (isAdmin || folder.ownerId === user.id) &&
    (activeView === 'trash' ? Boolean(folder.deleted) : !folder.deleted) &&
    `${folder.name} ${folder.owner}`.toLowerCase().includes(search.toLowerCase())
  )
  return (
    <>
      <div className="page-heading file-page-heading"><div><span className="eyebrow">SPAȚIU PERSONAL</span><h1>Documente</h1><p>Dosarele create de dumneavoastră și fișierele personale.</p></div><div className="heading-actions"><button className="secondary-button" onClick={() => void createFolder()}><Plus size={17}/> Dosar nou</button><button className="primary-button" disabled={ownedFolders.length === 0} onClick={openUploadDialog}><Upload size={17}/> Încarcă fișier</button></div></div>
      {error && <div className="form-error">{error}</div>}
      {success && <div className="form-success" role="status">{success}</div>}
      <section className="file-manager">
        <aside className="file-sidebar">
          <strong>SPAȚIU PERSONAL</strong>
          <button className={activeView === 'files' && (folderView || Boolean(selectedFolderId)) ? 'active' : ''} onClick={() => { setActiveView('files'); setFolderView(true); setSelectedFolderId('') }}><Folder size={17}/> Dosarele mele</button>
          <button className={activeView === 'files' && !folderView && !selectedFolderId ? 'active' : ''} onClick={() => { setActiveView('files'); setSelectedFolderId(''); setFolderView(false) }}><FileText size={17}/> Toate fișierele</button>
          <button className={activeView === 'trash' ? 'active' : ''} onClick={() => { setActiveView('trash'); setFolderView(false); setSelectedFolderId('') }}><Trash2 size={17}/> Coș de gunoi</button>
          <button onClick={() => void createFolder()}><Plus size={17}/> Dosar nou</button>
        </aside>
        <div className="file-main">
          <div className="mobile-file-actions">
            <button className={activeView === 'files' && (folderView || Boolean(selectedFolderId)) ? 'active' : ''} onClick={() => { setActiveView('files'); setFolderView(true); setSelectedFolderId('') }}><Folder size={16}/> Dosarele mele</button>
            <button className={activeView === 'files' && !folderView && !selectedFolderId ? 'active' : ''} onClick={() => { setActiveView('files'); setSelectedFolderId(''); setFolderView(false) }}><FileText size={16}/> Toate fișierele</button>
            <button className={activeView === 'trash' ? 'active' : ''} onClick={() => { setActiveView('trash'); setFolderView(false); setSelectedFolderId('') }}><Trash2 size={16}/> Coș de gunoi</button>
            <button onClick={() => void createFolder()}><Plus size={16}/> Dosar nou</button>
          </div>
          <div className="file-toolbar">
            <div className="file-location">{folderView ? <button className="new-button" onClick={() => void createFolder()}><Plus size={16}/> Dosar nou</button> : <><button className="new-button" onClick={() => { setFolderView(true); setSelectedFolderId('') }}><ChevronRight size={16}/> Dosarele mele</button><strong>{activeView === 'trash' ? 'Coș de gunoi' : selectedFolder?.name || 'Toate fișierele'}</strong></>}</div>
            <div className="file-toolbar-actions">{!folderView && activeView === 'files' && <button className="secondary-button" onClick={() => void downloadFolder()}><Download size={15}/> Descarcă ZIP</button>}<div className="search-box"><Search size={16}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Căutare fișiere sau dosare" /></div></div>
          </div>
          {folderView && activeView === 'files' ? (
            <div className="folder-grid file-folder-grid">
              {loading ? <div className="empty-table loading-message"><LoadingSpinner/>Se încarcă dosarele…</div> : visibleFolders.map((folder) => {
                const count = folder.fileCount
                return (
                  <article className="folder-card" key={folder.id}>
                    <button className="folder-card-open" onClick={() => { setSelectedFolderId(folder.id); setFolderView(false) }}>
                      <Folder size={38} fill="#dbeafe" color="#2563eb"/>
                      <strong>{folder.name}</strong>
                      <span>{count} {count === 1 ? 'fișier' : 'fișiere'}{user.role === 'SUPER_ADMIN' && folder.ownerId !== user.id ? ` · ${folder.owner}` : ''}</span>
                    </button>
                    {(folder.ownerId === user.id || user.role === 'SUPER_ADMIN') && <button className="icon-button folder-delete-button" aria-label={`Mută dosarul ${folder.name} în coș`} onClick={() => void deleteFolder(folder)}><Trash2 size={15}/></button>}
                  </article>
                )
              })}
              {!loading && visibleFolders.length === 0 && <div className="empty-table">{ownedFolders.length === 0 ? 'Nu aveți încă dosare. Creați un dosar personal ca să începeți.' : 'Nu există dosare care să corespundă căutării.'}<button type="button" className="secondary-button" onClick={() => void createFolder()}><Plus size={15}/> Creează dosar</button></div>}
            </div>
          ) : (
          <div className="file-list">
            {loading
              ? <div className="empty-table loading-message"><LoadingSpinner/>Se încarcă fișierele…</div>
              : <>
                  {activeView === 'trash' && visibleFolders.map((folder) => <article className="file-row" key={`folder-${folder.id}`}><div className="file-icon"><Folder size={20}/></div><div className="file-info"><strong>{folder.name}</strong><span>{folder.owner} • mapă cu {folder.fileCount} {folder.fileCount === 1 ? 'fișier' : 'fișiere'}</span></div><div className="row-actions">{(isAdmin || folder.ownerId === user.id) && <button className="secondary-button" onClick={() => void restoreFolder(folder)}>Restaurează</button>}{(isAdmin || folder.ownerId === user.id) && <button className="icon-button" aria-label={`Șterge definitiv mapa ${folder.name}`} onClick={() => void deleteFolderForever(folder)}><Trash2 size={15}/></button>}</div></article>)}
                  {visibleFiles.map((file) => <article className="file-row" key={file.id}><div className="file-icon"><FileText size={20}/></div><div className="file-info"><strong>{file.name}</strong><span>{file.owner} • {activeView === 'trash' ? file.folder : folders.find((folder) => folder.id === file.folderId)?.name || file.folder} • {formatSize(file.size)}</span></div><div className="row-actions">{activeView === 'trash' && (isAdmin || file.ownerId === user.id) && <button className="secondary-button" onClick={() => void restoreFile(file)}>Restaurează</button>}{activeView === 'files' && <button className="icon-button" aria-label={`Descarcă ${file.name}`} onClick={() => downloadFile(file)}><Download size={15}/></button>}{(isAdmin || file.ownerId === user.id) && (activeView === 'trash' ? <button className="icon-button" aria-label={`Șterge definitiv ${file.name}`} onClick={() => void deleteForever(file)}><Trash2 size={15}/></button> : <button className="icon-button" aria-label={`Mută ${file.name} în coș`} onClick={() => void moveFileToTrash(file)}><Trash2 size={15}/></button>)}</div></article>)}
                </>}
            {!loading && visibleFiles.length === 0 && (activeView !== 'trash' || visibleFolders.length === 0) && <div className="empty-table">{activeView === 'trash' ? 'Coșul de gunoi este gol.' : 'Nu există fișiere în acest dosar.'}</div>}
          </div>
          )}
        </div>
      </section>
      {uploadOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (!uploading && event.target === event.currentTarget) setUploadOpen(false) }}>
          <section className="modal-card" role="dialog" aria-modal="true">
            <div className="modal-heading"><div><span className="eyebrow">DOCUMENT NOU</span><h2>Încărcare fișier</h2></div><button className="icon-button" disabled={uploading} onClick={() => setUploadOpen(false)}><X size={18}/></button></div>
            <form className="record-form" onSubmit={uploadFile}>
              <label><span>Dosar personal</span><select value={selectedFolderId} disabled={uploading} onChange={(event) => setSelectedFolderId(event.target.value)}>{ownedFolders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select></label>
              <label><span>Tip încărcare</span><select value={uploadMode} disabled={uploading} onChange={(event) => { setUploadMode(event.target.value as 'files' | 'folder'); setSelectedFiles([]); setUploadError('') }}><option value="files">Fișiere individuale</option><option value="folder">Toată mapa din Windows</option></select></label>
              <div className="file-upload-field">
                <span>{uploadMode === 'folder' ? 'Mapă' : 'Fișiere'}</span>
                <FilePicker
                  key={uploadMode}
                  id={`document-upload-files-${uploadMode}`}
                  multiple
                  directory={uploadMode === 'folder'}
                  fileName={selectedFiles.length ? `${selectedFiles.length} ${selectedFiles.length === 1 ? 'fișier selectat' : 'fișiere selectate'}` : 'Niciun fișier selectat'}
                  hint={uploadMode === 'folder' ? 'Alegeți mapa; imaginile se optimizează automat, documentele rămân originale.' : 'Maximum 100 MB fiecare · imaginile se optimizează, documentele rămân originale'}
                  buttonText={uploadMode === 'folder' ? 'Alege mapa' : 'Alege fișiere'}
                  disabled={uploading}
                  onChange={(event) => {
                    setSelectedFiles(Array.from(event.currentTarget.files || []))
                    setUploadError('')
                    event.currentTarget.value = ''
                  }}
                />
              </div>
              {selectedFiles.length > 0 && <div className="selected-files-list">{selectedFiles.slice(0, 3).map((file) => <span key={`${file.name}-${file.lastModified}`}>{file.webkitRelativePath || file.name}</span>)}{selectedFiles.length > 3 && <span>și încă {selectedFiles.length - 3} fișiere</span>}</div>}
              {uploadError && <div className="form-error form-wide" role="alert">{uploadError}</div>}
              {uploading && <div className="upload-progress-wrap" role="status" aria-live="polite">
                <span><LoadingSpinner/>{uploadStage === 'compressing' ? `Se optimizează fișierul ${Math.min(uploadProgress + 1, selectedFiles.length)} din ${selectedFiles.length}… ${compressionProgress}%` : uploadStage === 'reading' ? `Se pregătește fișierul ${Math.min(uploadProgress + 1, selectedFiles.length)} din ${selectedFiles.length}…` : `Se încarcă fișierul ${Math.min(uploadProgress + 1, selectedFiles.length)} din ${selectedFiles.length}…`}</span>
                <progress className="upload-progress" value={uploadStage === 'uploading' ? uploadProgress : uploadStage === 'reading' ? 100 : compressionProgress} max={uploadStage === 'uploading' ? selectedFiles.length : 100}/>
              </div>}
              {user.role === 'SUPER_ADMIN' && <>
                <label><span>Partajare</span><select value={shareMode} disabled={uploading} onChange={(event) => setShareMode(event.target.value as 'none' | 'sector' | 'users')}><option value="none">Privat</option><option value="sector">Sector întreg</option><option value="users">Utilizatori specifici</option></select></label>
                {shareMode === 'sector' && <label><span>Sectoarele</span><div className="sector-checks">{['Sector 1','Sector 2','Sector 3','Sector 4'].map((sector) => <label key={sector}><input type="checkbox" checked={sharedWith.includes(sector)} onChange={(event) => setSharedWith((current) => event.target.checked ? [...current, sector] : current.filter((item) => item !== sector))}/>{sector}</label>)}</div></label>}
                {shareMode === 'users' && <label><span>Utilizatorii</span><div className="sector-checks">{availableUsers.map((managedUser) => <label key={managedUser.name}><input type="checkbox" checked={sharedUsers.includes(managedUser.name)} onChange={(event) => setSharedUsers((current) => event.target.checked ? [...current, managedUser.name] : current.filter((item) => item !== managedUser.name))}/>{managedUser.name}</label>)}</div></label>}
              </>}
              <div className="modal-actions"><button type="button" className="secondary-button" disabled={uploading} onClick={() => setUploadOpen(false)}>Anulează</button><button type="submit" className="primary-button" disabled={uploading || selectedFiles.length === 0 || !selectedFolderId}>{uploading ? <><LoadingSpinner/>Se procesează…</> : 'Încarcă'}</button></div>
            </form>
          </section>
        </div>
      )}
      {folderOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (!folderSaving && event.target === event.currentTarget) setFolderOpen(false) }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="folder-modal-title">
            <div className="modal-heading"><div><span className="eyebrow">DOSAR PERSONAL NOU</span><h2 id="folder-modal-title">Creează dosar</h2></div><button className="icon-button" disabled={folderSaving} onClick={() => setFolderOpen(false)}><X size={18}/></button></div>
            <form className="record-form" onSubmit={submitFolder}>
              <label><span>Nume dosar</span><input value={folderName} maxLength={120} disabled={folderSaving} onChange={(event) => setFolderName(event.target.value)} required/></label>
              <div className="modal-actions"><button type="button" className="secondary-button" disabled={folderSaving} onClick={() => setFolderOpen(false)}>Anulează</button><button type="submit" className="primary-button" disabled={folderSaving}>{folderSaving ? <><LoadingSpinner/>Se creează…</> : 'Creează'}</button></div>
            </form>
          </section>
        </div>
      )}
    </>
  )
}

function UserManagement({ user }: { user: User }) {
  type ManagedUser = { id: string; name: string; login: string; role: 'SUPER_ADMIN' | 'SECTOR_CHIEF' | 'USER'; sector: string; status: 'Activ' | 'Blocat'; phone?: string; position?: string; rank?: string }
  const [users, setUsers] = useState<ManagedUser[]>([])
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<ManagedUser | null>(null)
  const [error, setError] = useState('')

  const loadUsers = useCallback(async () => {
    const response = await apiFetch(apiUrl('/api/users'), { headers: sessionHeaders(user) })
    if (!response.ok) {
      setError((await response.json()).error || 'Utilizatorii nu au putut fi încărcați.')
      return
    }
    setUsers(await response.json())
  }, [user])

  useEffect(() => { void loadUsers() }, [loadUsers])

  async function submitUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const role = String(form.get('role') || 'USER') as ManagedUser['role']
    const payload = {
      name: String(form.get('name') || '').trim(),
      login: String(form.get('login') || '').trim(),
      password: String(form.get('password') || ''),
      role,
      sector: role === 'SUPER_ADMIN' ? 'Toate sectoarele' : String(form.get('sector') || 'Sector 1'),
      status: String(form.get('status') || 'Activ') as ManagedUser['status'],
      phone: String(form.get('phone') || '').trim(),
      position: String(form.get('position') || '').trim(),
      rank: String(form.get('rank') || '').trim(),
    }
    const response = await apiFetch(editing ? apiUrl(`/api/users/${editing.id}`) : apiUrl('/api/users'), {
      method: editing ? 'PUT' : 'POST',
      headers: sessionHeaders(user, true),
      body: JSON.stringify(payload),
    })
    if (!response.ok) {
      setError((await response.json()).error || 'Utilizatorul nu a putut fi salvat.')
      return
    }
    setDialogOpen(false)
    setEditing(null)
    setError('')
    await loadUsers()
  }

  async function deleteUser(managedUser: ManagedUser) {
    if (!window.confirm(`Ștergeți utilizatorul ${managedUser.name}?`)) return
    const response = await apiFetch(apiUrl(`/api/users/${managedUser.id}`), {
      method: 'DELETE',
      headers: sessionHeaders(user),
    })
    if (response.ok) await loadUsers()
  }

  const roleLabel = (role: ManagedUser['role']) =>
    role === 'SUPER_ADMIN' ? 'Super administrator' : role === 'SECTOR_CHIEF' ? 'Șef de sector' : 'Utilizator'
  const visibleUsers = users.filter((managedUser) =>
    `${managedUser.name} ${managedUser.login} ${managedUser.sector}`.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <>
      <div className="page-heading"><div><span className="eyebrow">ADMINISTRARE</span><h1>Utilizatori</h1><p>Gestionați conturile și atribuirea pe sectoare.</p></div><button className="primary-button" onClick={() => { setEditing(null); setDialogOpen(true) }}><Users size={17}/> Utilizator nou</button></div>
      {error && <div className="form-error">{error}</div>}
      <section className="panel users-panel">
        <div className="table-search"><div className="search-box"><Search size={16}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Căutare utilizator"/></div></div>
        <div className="table-wrap"><table><thead><tr><th>Utilizator</th><th>Login</th><th>Rol</th><th>Sector</th><th>Status</th><th/></tr></thead><tbody>
          {visibleUsers.map((managedUser) => <tr key={managedUser.id}><td><span className="avatar small">{managedUser.name.split(' ').map((part) => part[0]).join('')}</span><strong>{managedUser.name}</strong></td><td>{managedUser.login}</td><td>{roleLabel(managedUser.role)}</td><td>{managedUser.sector}</td><td><span className="status-pill">{managedUser.status}</span></td><td><div className="row-actions"><button className="icon-button" aria-label="Editare" onClick={() => { setEditing(managedUser); setDialogOpen(true) }}><Pencil size={15}/></button><button className="icon-button" aria-label="Ștergere" onClick={() => void deleteUser(managedUser)}><Trash2 size={15}/></button></div></td></tr>)}
        </tbody></table></div>
        {visibleUsers.length === 0 && <div className="empty-table">Nu există utilizatori care să corespundă căutării.</div>}
      </section>
      {dialogOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialogOpen(false) }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="user-modal-title">
            <div className="modal-heading"><div><span className="eyebrow">{editing ? 'MODIFICARE' : 'UTILIZATOR NOU'}</span><h2 id="user-modal-title">Utilizator</h2></div><button className="icon-button" onClick={() => setDialogOpen(false)}><X size={18}/></button></div>
            <form className="record-form" onSubmit={submitUser}>
              <label><span>Nume complet</span><input name="name" defaultValue={editing?.name || ''} required/></label>
              <label><span>Login</span><input name="login" defaultValue={editing?.login || ''} required/></label>
              <label><span>{editing ? 'Parolă nouă (opțional)' : 'Parolă'}</span><input name="password" type="password" minLength={editing ? 0 : 8} placeholder={editing ? 'Lasă gol pentru a păstra parola' : 'Cel puțin 8 caractere'} required={!editing}/></label>
              <label><span>Funcție (opțional)</span><input name="position" defaultValue={editing?.position || ''}/></label>
              <label><span>Grad (opțional)</span><input name="rank" defaultValue={editing?.rank || ''}/></label>
              <label><span>Telefon (opțional)</span><input name="phone" type="tel" defaultValue={editing?.phone || ''}/></label>
              <label><span>Rol</span><select name="role" defaultValue={editing?.role || 'USER'}><option value="SUPER_ADMIN">Super administrator</option><option value="SECTOR_CHIEF">Șef de sector</option><option value="USER">Utilizator</option></select></label>
              <label><span>Sector</span><select name="sector" defaultValue={editing?.sector === 'Toate sectoarele' ? 'Sector 1' : editing?.sector || 'Sector 1'}><option>Sector 1</option><option>Sector 2</option><option>Sector 3</option><option>Sector 4</option></select></label>
              <label><span>Status</span><select name="status" defaultValue={editing?.status || 'Activ'}><option value="Activ">Activ</option><option value="Blocat">Blocat</option></select></label>
              <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setDialogOpen(false)}>Anulează</button><button type="submit" className="primary-button">Salvează</button></div>
            </form>
          </section>
        </div>
      )}
    </>
  )
}

export default function App() {
  const apiRequestCount = useApiRequestCount()
  const [user, setUser] = useState<User | null>(() => {
    const savedSession = sessionStorage.getItem('authSession')
    if (!savedSession) return null
    try {
      const parsed = JSON.parse(savedSession) as User
      const expiresAt = parsed.accessToken ? getSessionExpiry(parsed.accessToken) : null
      if (parsed.id && parsed.accessToken && parsed.name && parsed.login && expiresAt && expiresAt > Date.now()) return parsed
      sessionStorage.removeItem('authSession')
      return null
    } catch {
      return null
    }
  })
  const [branding, setBranding] = useState<Branding>({ appName: 'IGP', logoUrl: '' })
  const [brandingError, setBrandingError] = useState('')

  useEffect(() => {
    let active = true
    apiFetch(apiUrl('/api/app-config'))
      .then(async (response) => {
        if (!response.ok) throw new Error('Denumirea aplicației și sigla nu au putut fi încărcate.')
        return await response.json() as Branding
      })
      .then((config) => {
        if (active) {
          setBranding(config)
          setBrandingError('')
        }
      })
      .catch((loadError: unknown) => {
        if (active) setBrandingError(loadError instanceof Error ? loadError.message : 'Eroare la încărcarea configurării aplicației.')
      })
    return () => { active = false }
  }, [])

  function login(nextUser: User) {
    if (nextUser.accessToken) sessionStorage.setItem('authSession', JSON.stringify(nextUser))
    setUser(nextUser)
  }
  function updateUser(nextUser: User) {
    if (nextUser.accessToken) sessionStorage.setItem('authSession', JSON.stringify(nextUser))
    setUser(nextUser)
  }
  const logout = useCallback(() => {
    sessionStorage.removeItem('authSession')
    setUser(null)
  }, [])
  useEffect(() => {
    if (!user?.accessToken) return
    const expiresAt = getSessionExpiry(user.accessToken)
    if (!expiresAt || expiresAt <= Date.now()) {
      logout()
      return
    }
    const timer = window.setTimeout(logout, expiresAt - Date.now())
    return () => window.clearTimeout(timer)
  }, [user, logout])
  function updateBranding(next: Branding) {
    setBranding(next)
    setBrandingError('')
  }
  return (
    <BrowserRouter>
      {apiRequestCount > 0 && <div className="global-loading" role="status" aria-live="polite"><LoadingSpinner/> Se încarcă informațiile…</div>}
      {user
        ? <Shell user={user} onLogout={logout} branding={branding} brandingError={brandingError} onBrandingChange={updateBranding} onUserChange={updateUser}/>
        : <Routes><Route path="*" element={<Login onLogin={login} branding={branding} brandingError={brandingError}/>} /></Routes>}
    </BrowserRouter>
  )
}
