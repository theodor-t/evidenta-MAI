import { useEffect, useState } from 'react'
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
  ClipboardList,
  Scale,
  Plus,
  Pencil,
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
import './App.css'

type Role = 'SUPER_ADMIN' | 'SECTOR_CHIEF' | 'USER'
type User = {
  name: string
  login: string
  role: Role
  sector: string
  position: string
  rank: string
  phone: string
}

const mockUsers: Record<string, User> = {
  admin: { name: 'Ana Rusu', login: 'ana.rusu', role: 'SUPER_ADMIN', sector: 'Toate sectoarele', position: 'Administrator aplicație', rank: 'Căpitan', phone: '+373 000 000 01' },
  chief: { name: 'Victor Moraru', login: 'victor.moraru', role: 'SECTOR_CHIEF', sector: 'Sector 1 • Sector 3', position: 'Șef de sector', rank: 'Maior', phone: '+373 000 000 02' },
  user: { name: 'Ilie Munteanu', login: 'ilie.munteanu', role: 'USER', sector: 'Sector 2', position: 'Inspector operativ', rank: 'Locotenent', phone: '+373 000 000 03' },
}

const navItems = [
  { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF', 'USER'] as Role[] },
  { label: 'Aduceri silite', to: '/aduceri-silite', icon: BriefcaseBusiness, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF', 'USER'] as Role[] },
  { label: 'Procese verbale', to: '/procese-verbale', icon: ClipboardList, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF', 'USER'] as Role[] },
  { label: 'RAP', to: '/rap', icon: Scale, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF', 'USER'] as Role[] },
  { label: 'Documente', to: '/documente', icon: Folder, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF', 'USER'] as Role[] },
  { label: 'Profilul meu', to: '/profil', icon: CircleUserRound, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF', 'USER'] as Role[] },
  { label: 'Notificări', to: '/notificari', icon: Bell, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF', 'USER'] as Role[] },
]

const adminItems = [
  { label: 'Administrare utilizatori', to: '/utilizatori', icon: Users, roles: ['SUPER_ADMIN'] as Role[] },
  { label: 'Jurnal de activitate', to: '/jurnal', icon: Activity, roles: ['SUPER_ADMIN'] as Role[] },
  { label: 'Statistici', to: '/statistici', icon: BarChart3, roles: ['SUPER_ADMIN', 'SECTOR_CHIEF'] as Role[] },
  { label: 'Coș de gunoi', to: '/cos-gunoi', icon: Trash2, roles: ['SUPER_ADMIN'] as Role[] },
  { label: 'Setări', to: '/setari', icon: Settings, roles: ['SUPER_ADMIN'] as Role[] },
]

function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const [showPassword, setShowPassword] = useState(false)
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const account = login.trim().toLowerCase()
    if (!account || !password) {
      setError('Completați numele de utilizator și parola.')
      return
    }
    try {
      const response = await fetch('http://127.0.0.1:3001/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: account, password }),
      })
      if (response.ok) {
        const managedUser = await response.json() as { name: string; login: string; role: Role; sector: string }
        onLogin({
          name: managedUser.name,
          login: managedUser.login,
          role: managedUser.role,
          sector: managedUser.sector,
          position: managedUser.role === 'SUPER_ADMIN' ? 'Administrator aplicație' : managedUser.role === 'SECTOR_CHIEF' ? 'Șef de sector' : 'Utilizator',
          rank: '',
          phone: '',
        })
        return
      }
      setError((await response.json()).error || 'Utilizator sau parolă incorectă.')
    } catch {
      setError('Serviciul de autentificare nu este disponibil.')
    }
  }

  return (
    <main className="login-page">
      <div className="login-brand">
        <img src={logo} alt="Sigla Inspectoratului" />
      </div>
      <section className="login-card">
        <div className="login-heading">
          <span className="eyebrow">ACCES INTERIOR</span>
          <h1>Autentificare</h1>
          <p>Introduceți datele contului autorizat.</p>
        </div>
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
          <button className="login-button" type="submit">Autentificare <ChevronRight size={18} /></button>
        </form>
        <p className="login-hint">Conturile sunt create exclusiv de administratorul sistemului.</p>
      </section>
    </main>
  )
}

function Shell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const navigate = useNavigate()
  return (
    <div className="app-shell">
      {sidebarOpen && <button className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} aria-label="Închidere navigare" />}
      <aside className={sidebarOpen ? 'sidebar open' : 'sidebar'}>
        <div className="sidebar-brand">
          <img src={logo} alt="Sigla oficială" />
          <div>
            <strong>IGP</strong>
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
          <span className="avatar">{user.name.split(' ').map((p) => p[0]).join('')}</span>
          <span><strong>{user.name}</strong><small>{user.role === 'SUPER_ADMIN' ? 'Super administrator' : user.role === 'SECTOR_CHIEF' ? 'Șef de sector' : 'Utilizator'}</small></span>
          <ChevronRight size={16} />
        </button>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <button className="menu-button" onClick={() => setSidebarOpen(true)}><Menu size={21} /></button>
          <div className="search-box"><Search size={17} /><input placeholder="Căutare globală" /><kbd>⌘ K</kbd></div>
          <div className="topbar-actions">
            <button className="icon-button" aria-label="Notificări" onClick={() => navigate('/notificari')}><Bell size={19} /><span className="notification-dot" /></button>
            <button className="profile-button" onClick={() => navigate('/profil')}><span className="avatar small">{user.name.split(' ').map((p) => p[0]).join('')}</span><span className="profile-name">{user.name}</span><ChevronDown size={15} /></button>
            <button className="icon-button logout-button" aria-label="Deconectare" onClick={onLogout}><LogOut size={18} /></button>
          </div>
        </header>
        <main className="content">
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<Dashboard user={user} />} />
            <Route path="/profil" element={<Profile user={user} />} />
            <Route path="/aduceri-silite" element={<RecordsModule user={user} type="aduceri" title="Aduceri silite" icon={BriefcaseBusiness} />} />
            <Route path="/procese-verbale" element={<RecordsModule user={user} type="procese" title="Procese verbale" icon={ClipboardList} />} />
            <Route path="/rap" element={<RecordsModule user={user} type="rap" title="RAP" icon={Scale} />} />
            <Route path="/documente" element={<FileManager user={user} />} />
            <Route path="/notificari" element={<Placeholder title="Notificări" icon={Bell} description="Anunțuri și notificări legate de activitatea contului și a sectorului." />} />
            <Route path="/utilizatori" element={<UserManagement />} />
            <Route path="/jurnal" element={<AuditJournal />} />
            <Route path="/statistici" element={<StatisticsPage user={user} />} />
            <Route path="/cos-gunoi" element={<Placeholder title="Coș de gunoi" icon={Trash2} description="Elemente șterse, restaurare și reguli de retenție." />} />
            <Route path="/setari" element={<Placeholder title="Setări" icon={Settings} description="Configurarea aplicației, sectoarelor și permisunilor." />} />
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

const chartData = [
  { name: 'Ian', value: 18 }, { name: 'Feb', value: 29 }, { name: 'Mar', value: 24 },
  { name: 'Apr', value: 38 }, { name: 'Mai', value: 35 }, { name: 'Iun', value: 48 },
  { name: 'Iul', value: 43 }, { name: 'Aug', value: 57 }, { name: 'Sep', value: 52 },
]

function Dashboard({ user }: { user: User }) {
  const cards = [
    { label: 'Toate înregistrările', value: '248', change: '+12%', icon: FileText, tone: 'blue' },
    { label: 'Aduceri silite', value: '86', change: '+8%', icon: BriefcaseBusiness, tone: 'navy' },
    { label: 'Procese verbale', value: '112', change: '+15%', icon: ClipboardList, tone: 'green' },
    { label: 'RAP', value: '50', change: '+5%', icon: Scale, tone: 'gold' },
  ]
  return (
    <>
      <div className="page-heading">
        <div><span className="eyebrow">PANOU CENTRAL</span><h1>Bun venit, {user.name.split(' ')[0]}</h1><p>Rezumatul activității pentru {user.sector}</p></div>
        <div className="heading-actions"><button className="secondary-button"><Download size={17} /> Exportă</button><button className="primary-button"><Upload size={17} /> Adaugă document</button></div>
      </div>
      <div className="stat-grid">
        {cards.map((card) => <article className="stat-card" key={card.label}><div className={`stat-icon ${card.tone}`}><card.icon size={20} /></div><div><span>{card.label}</span><strong>{card.value}</strong></div><em>{card.change}</em></article>)}
      </div>
      <div className="dashboard-grid">
        <section className="panel chart-panel">
          <div className="panel-heading"><div><span>RAPORT ACTIVITATE</span><h2>Evoluția înregistrărilor</h2></div><button className="filter-button">Ultimele 9 luni <ChevronDown size={14} /></button></div>
          <div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData}><defs><linearGradient id="areaBlue" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#2563eb" stopOpacity={0.28}/><stop offset="95%" stopColor="#2563eb" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e9edf5" /><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill:'#7b8496',fontSize:12}} /><YAxis axisLine={false} tickLine={false} tick={{fill:'#7b8496',fontSize:12}} /><Tooltip /><Area type="monotone" dataKey="value" stroke="#2563eb" strokeWidth={3} fill="url(#areaBlue)" /></AreaChart></ResponsiveContainer></div>
        </section>
        <section className="panel activity-panel">
          <div className="panel-heading"><div><span>ACTIVITATE RECENTĂ</span><h2>Ultimele operațiuni</h2></div><button className="text-button">Vezi tot</button></div>
          <div className="activity-list">
            {[['AD','Andrei Dinu','a creat un proces verbal','Acum 12 minute'],['IM','Irina Munteanu','a încărcat un document','Acum 38 minute'],['VM','Vlad Marin','a modificat o înregistrare','Acum 1 oră']].map((row) => <div className="activity-row" key={row[0]}><span className="avatar small">{row[0]}</span><div><strong>{row[1]}</strong><p>{row[2]}</p></div><time>{row[3]}</time></div>)}
          </div>
        </section>
      </div>
      <section className="panel quick-panel">
        <div className="panel-heading"><div><span>ACȚIUNI RAPIDE</span><h2>Operațiuni frecvente</h2></div></div>
        <div className="quick-grid">
          <button><BriefcaseBusiness size={21}/><span><strong>Aducere silită</strong><small>Adaugă o înregistrare nouă</small></span><ChevronRight size={16}/></button>
          <button><ClipboardList size={21}/><span><strong>Proces verbal</strong><small>Creează document nou</small></span><ChevronRight size={16}/></button>
          <button><Folder size={21}/><span><strong>Încarcă fișier</strong><small>Adaugă în dosarul privat</small></span><ChevronRight size={16}/></button>
        </div>
      </section>
    </>
  )
}

function Profile({ user }: { user: User }) {
  return (
    <>
      <div className="page-heading"><div><span className="eyebrow">CONT PERSONAL</span><h1>Profilul meu</h1><p>Informații despre cont și atribuiri.</p></div></div>
      <section className="profile-layout">
        <article className="profile-card"><div className="profile-cover"/><span className="profile-avatar">{user.name.split(' ').map((p) => p[0]).join('')}</span><h2>{user.name}</h2><p>{user.position}</p><span className="status"><i/>Cont activ</span></article>
        <article className="panel profile-details"><div className="panel-heading"><div><span>DATE CONT</span><h2>Informații personale</h2></div><button className="secondary-button">Editează</button></div><div className="detail-grid">{[['Utilizator',user.login],['Prenume',user.name.split(' ')[0]],['Nume',user.name.split(' ').slice(1).join(' ')],['Telefon',user.phone],['Funcție',user.position],['Grad',user.rank],['Sector / Sectoare',user.sector],['Rol',user.role],['Creat la','26.11.2026']].map(([label,value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div></article>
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

  async function loadRecords() {
    try {
      const response = await fetch(`http://127.0.0.1:3001/api/records/${type}`, {
        headers: { 'x-mock-role': user.role },
      })
      if (!response.ok) throw new Error('Nu s-au putut încărca înregistrările.')
      setRecords(await response.json())
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Eroare la încărcare.')
    }
  }

  useEffect(() => { void loadRecords() }, [type])

  async function submitRecord(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const payload = {
      title: type === 'procese' ? 'Proces verbal' : type === 'rap' ? 'Raport operativ' : String(form.get('title') || '').trim(),
      number: String(form.get('number') || '').trim(),
      materialNumber: type === 'rap' ? String(form.get('materialNumber') || '').trim() : undefined,
      category: String(form.get('category') || '') as ModuleRecord['category'],
      documentType: String(form.get('documentType') || '') as ModuleRecord['documentType'],
      date: String(form.get('date') || ''),
      registrationDate: type === 'aduceri' ? String(form.get('registrationDate') || '') : undefined,
      location: String(form.get('location') || '').trim(),
      sector: user.role === 'SUPER_ADMIN'
        ? String(form.get('sector') || 'Sector 1')
        : editing?.sector || (user.role === 'SECTOR_CHIEF' ? 'Sector 1' : 'Sector 2'),
      status: type === 'aduceri' ? String(form.get('status') || 'ACTIV') as ModuleRecord['status'] : 'ACTIV',
    }
    const url = editing
      ? `http://127.0.0.1:3001/api/records/${type}/${editing.id}`
      : `http://127.0.0.1:3001/api/records/${type}`
    const response = await fetch(url, {
      method: editing ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json', 'x-mock-role': user.role },
      body: JSON.stringify(payload),
    })
    if (!response.ok) {
      setError((await response.json()).error || 'Operațiunea nu a putut fi finalizată.')
      return
    }
    setDialogOpen(false)
    setEditing(null)
    setError('')
    await loadRecords()
  }

  async function deleteRecord(record: ModuleRecord) {
    if (!window.confirm(`Ștergeți înregistrarea ${record.id}?`)) return
    const response = await fetch(`http://127.0.0.1:3001/api/records/${type}/${record.id}`, {
      method: 'DELETE',
      headers: { 'x-mock-role': user.role },
    })
    if (response.ok) await loadRecords()
  }

  const visibleRecords = records.filter((record) => `${record.id} ${record.title} ${record.number || ''} ${record.location || ''} ${record.sector}`.toLowerCase().includes(search.toLowerCase()))

  return (
    <>
      <div className="page-heading">
        <div><span className="eyebrow">MODUL DE GESTIUNE</span><h1>{title}</h1><p>Înregistrări accesibile în {user.sector}</p></div>
        {user.role !== 'SECTOR_CHIEF' && <button className="primary-button" onClick={() => { setEditing(null); setDialogOpen(true) }}><Plus size={17}/> Adaugă înregistrare</button>}
      </div>
      {error && <div className="form-error">{error}</div>}
      <section className="panel records-panel">
        <div className="table-search"><div className="search-box"><Search size={16}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Căutare în ${title.toLowerCase()}`}/></div></div>
        <div className="table-wrap">
          <table>
            <thead><tr>{type === 'aduceri' ? <><th>Număr</th><th>Persoană / obiect</th><th>Locul aducerii silite</th><th>Data înregistrării</th><th>Data aducerii</th><th>Tip</th></> : type === 'procese' ? <><th>Cod</th><th>Număr proces verbal</th><th>Categorie</th><th>Tip</th><th>Sector</th><th>Data</th><th>Adăugat de</th></> : <><th>Cod</th><th>Număr RAP</th><th>Număr material R-2</th><th>Sector</th><th>Data</th><th>Adăugat de</th></>}<th/></tr></thead>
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
                      {type === 'procese' && <><td>{record.category || '—'}</td><td>{record.documentType || '—'}</td></>}
                      {type === 'procese' ? (
                        <><td>{record.sector}</td><td>{record.date.split('-').reverse().join('.')}</td><td>{record.owner}</td></>
                      ) : (
                        <><td>{record.materialNumber || '—'}</td><td>{record.sector}</td><td>{record.date.split('-').reverse().join('.')}</td><td>{record.owner}</td></>
                      )}
                    </>
                  )}
                  <td><div className="row-actions"><button className="icon-button" aria-label="Editare" onClick={() => { setEditing(record); setDialogOpen(true) }}><Pencil size={15}/></button><button className="icon-button" aria-label="Ștergere" onClick={() => void deleteRecord(record)}><Trash2 size={15}/></button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
          {visibleRecords.length === 0 && <div className="empty-table">Nu există înregistrări care să corespundă căutării.</div>}
        </div>
      </section>

      {dialogOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialogOpen(false) }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="record-modal-title">
            <div className="modal-heading"><div><span className="eyebrow">{editing ? 'MODIFICARE' : 'ÎNREGISTRARE NOUĂ'}</span><h2 id="record-modal-title">{title}</h2></div><button className="icon-button" onClick={() => setDialogOpen(false)}><X size={18}/></button></div>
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
              {type === 'aduceri' ? (
                <>
                  <label><span>Data înregistrării aducerii silite</span><input type="date" name="registrationDate" defaultValue={editing?.registrationDate || editing?.date || new Date().toISOString().slice(0, 10)} required/></label>
                  <label><span>Data aducerii silite</span><input type="date" name="date" defaultValue={editing?.date || new Date().toISOString().slice(0, 10)} required/></label>
                </>
              ) : (
                <label><span>Data</span><input type="date" name="date" defaultValue={editing?.date || new Date().toISOString().slice(0, 10)} required/></label>
              )}
              {type !== 'aduceri' && user.role === 'SUPER_ADMIN' && <label><span>Sector</span><select name="sector" defaultValue={editing?.sector || 'Sector 1'}><option>Sector 1</option><option>Sector 2</option><option>Sector 3</option><option>Sector 4</option></select></label>}
              <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setDialogOpen(false)}>Anulează</button><button type="submit" className="primary-button">Salvează</button></div>
            </form>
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
    void fetch(`http://127.0.0.1:3001/api/statistics?${query}`, { headers: { 'x-mock-role': user.role } })
      .then(async (response) => {
        if (!response.ok) throw new Error((await response.json()).error || 'Statisticile nu au putut fi încărcate.')
        setData(await response.json())
        setError('')
      })
      .catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : 'Eroare la încărcarea statisticilor.'))
  }, [user.role, sector, from, to])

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

function AuditJournal() {
  type AuditEntry = { id: string; date: string; user: string; role: string; action: string; module: string; details: string; ip: string }
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [search, setSearch] = useState('')
  const [moduleFilter, setModuleFilter] = useState('Toate modulele')
  const [actionFilter, setActionFilter] = useState('Toate acțiunile')
  const [error, setError] = useState('')

  async function loadAudit() {
    try {
      const response = await fetch('http://127.0.0.1:3001/api/audit', { headers: { 'x-mock-role': 'SUPER_ADMIN' } })
      if (!response.ok) throw new Error((await response.json()).error || 'Jurnalul nu a putut fi încărcat.')
      setEntries(await response.json())
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Eroare la încărcarea jurnalului.')
    }
  }

  useEffect(() => { void loadAudit() }, [])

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

function Placeholder({ title, icon: Icon, description }: { title: string; icon: typeof Folder; description: string }) {
  return (
    <>
      <div className="page-heading"><div><span className="eyebrow">MODUL DE GESTIUNE</span><h1>{title}</h1><p>{description}</p></div></div>
      <section className="placeholder-panel"><div className="placeholder-icon"><Icon size={30}/></div><h2>Funcționalitate în pregătire</h2><p>Structura acestui modul este configurată pentru etapa următoare de implementare.</p><button className="secondary-button"><ChevronRight size={16}/> Înapoi la dashboard</button></section>
    </>
  )
}

function FileManager({ user }: { user: User }) {
  type ManagedFile = {
    id: string
    name: string
    type: string
    size: number
    folder: string
    sector: string
    owner: string
    sharedWith: string[]
    shareMode: 'none' | 'sector' | 'users'
    sharedUsers: string[]
    deleted: boolean
    content: string
  }
  const [folders, setFolders] = useState<string[]>([])
  const [files, setFiles] = useState<ManagedFile[]>([])
  const [activeView, setActiveView] = useState<'files' | 'trash'>('files')
  const [selectedFolder, setSelectedFolder] = useState('Dosare 2026')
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
  const [error, setError] = useState('')

  async function loadFiles() {
    try {
      const [folderResponse, fileResponse] = await Promise.all([
        fetch('http://127.0.0.1:3001/api/files/folders', { headers: { 'x-mock-role': user.role } }),
        fetch('http://127.0.0.1:3001/api/files', { headers: { 'x-mock-role': user.role } }),
      ])
      if (!folderResponse.ok || !fileResponse.ok) throw new Error('Nu s-au putut încărca documentele.')
      setFolders(await folderResponse.json())
      setFiles(await fileResponse.json())
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Eroare la încărcarea documentelor.')
    }
  }

  useEffect(() => { void loadFiles() }, [user.role])
  useEffect(() => {
    if (user.role !== 'SUPER_ADMIN') return
    void fetch('http://127.0.0.1:3001/api/users', { headers: { 'x-mock-role': 'SUPER_ADMIN' } })
      .then((response) => response.ok ? response.json() : [])
      .then((items: { name: string }[]) => setAvailableUsers(items.filter((item) => item.name !== user.name)))
      .catch(() => setAvailableUsers([]))
  }, [user.role, user.name])

  async function createFolder() {
    if (user.role !== 'SUPER_ADMIN') return
    setFolderOpen(true)
  }

  async function submitFolder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = folderName.trim()
    if (!name) return
    const response = await fetch('http://127.0.0.1:3001/api/files/folders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-mock-role': user.role },
      body: JSON.stringify({ name: name.trim() }),
    })
    if (!response.ok) {
      setError((await response.json()).error || 'Dosarul nu a putut fi creat.')
      return
    }
    setError('')
    setFolderOpen(false)
    setFolderName('')
    await loadFiles()
  }

  async function uploadFile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (selectedFiles.length === 0) {
      setError(uploadMode === 'folder' ? 'Selectați o mapă.' : 'Selectați cel puțin un fișier.')
      return
    }
    const oversized = selectedFiles.find((file) => file.size > 100 * 1024 * 1024)
    if (oversized) {
      setError(`Fișierul „${oversized.name}” depășește limita de 100 MB.`)
      return
    }
    for (const selectedFile of selectedFiles) {
      const content = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(new Error('Fișierul nu a putut fi citit.'))
        reader.readAsDataURL(selectedFile)
      })
      const response = await fetch('http://127.0.0.1:3001/api/files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-mock-role': user.role },
        body: JSON.stringify({
          name: selectedFile.name,
          type: selectedFile.type,
          size: selectedFile.size,
          folder: selectedFolder,
          sector: user.sector.includes('Sector') ? user.sector : 'Sector 1',
          sharedWith,
          shareMode,
          sharedUsers,
          content,
        }),
      })
      if (!response.ok) {
        setError((await response.json()).error || 'Fișierul nu a putut fi încărcat.')
        return
      }
    }
    setUploadOpen(false)
    setSelectedFiles([])
    setSharedWith([])
    setError('')
    await loadFiles()
  }

  async function moveToTrash(file: ManagedFile) {
    const response = await fetch(`http://127.0.0.1:3001/api/files/${file.id}/trash`, {
      method: 'PUT',
      headers: { 'x-mock-role': user.role },
    })
    if (response.ok) await loadFiles()
  }

  async function restoreFile(file: ManagedFile) {
    const response = await fetch(`http://127.0.0.1:3001/api/files/${file.id}/restore`, {
      method: 'PUT',
      headers: { 'x-mock-role': user.role },
    })
    if (response.ok) await loadFiles()
  }

  async function deleteForever(file: ManagedFile) {
    if (!window.confirm(`Ștergeți definitiv fișierul ${file.name}?`)) return
    const response = await fetch(`http://127.0.0.1:3001/api/files/${file.id}`, {
      method: 'DELETE',
      headers: { 'x-mock-role': user.role },
    })
    if (response.ok) await loadFiles()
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
    link.download = `${selectedFolder}.zip`
    link.click()
    URL.revokeObjectURL(url)
  }

  const visibleFiles = files.filter((file) =>
    (activeView === 'trash' ? file.deleted : !file.deleted) &&
    (selectedFolder === '' || file.folder === selectedFolder) &&
    `${file.name} ${file.owner} ${file.sector}`.toLowerCase().includes(search.toLowerCase())
  )
  return (
    <>
      <div className="page-heading file-page-heading"><div><span className="eyebrow">SPAȚIU PRIVAT</span><h1>Documente</h1><p>Fișierele din {user.sector}</p></div><div className="heading-actions"><button className="primary-button" onClick={() => setUploadOpen(true)}><Upload size={17}/> Încarcă fișier</button></div></div>
      {error && <div className="form-error">{error}</div>}
      <section className="file-manager">
        <aside className="file-sidebar">
          <strong>Acasă</strong>
          <button className={activeView === 'files' ? 'active' : ''} onClick={() => { setActiveView('files'); setFolderView(true) }}><Folder size={17}/> Dosarul meu</button>
          <button onClick={() => { setActiveView('files'); setSelectedFolder(''); setFolderView(false) }}><Folder size={17}/> Recent</button>
          <button className={activeView === 'trash' ? 'active' : ''} onClick={() => { setActiveView('trash'); setFolderView(false) }}><Trash2 size={17}/> Coș de gunoi</button>
          {user.role === 'SUPER_ADMIN' && <button onClick={() => void createFolder()}><Plus size={17}/> Dosar nou</button>}
        </aside>
        <div className="file-main">
          <div className="mobile-file-actions">
            <button className={activeView === 'files' ? 'active' : ''} onClick={() => { setActiveView('files'); setFolderView(true) }}><Folder size={16}/> Dosarul meu</button>
            <button onClick={() => { setActiveView('files'); setSelectedFolder(''); setFolderView(false) }}><Folder size={16}/> Recent</button>
            <button className={activeView === 'trash' ? 'active' : ''} onClick={() => { setActiveView('trash'); setFolderView(false) }}><Trash2 size={16}/> Coș de gunoi</button>
            {user.role === 'SUPER_ADMIN' && <button onClick={() => void createFolder()}><Plus size={16}/> Dosar nou</button>}
          </div>
          <div className="file-toolbar">
            <div>{folderView ? <button className="new-button" onClick={() => setUploadOpen(true)}><Plus size={16}/> Nou</button> : <button className="new-button" onClick={() => setFolderView(true)}><ChevronRight size={16}/> Înapoi</button>}</div>
            <div className="file-toolbar-actions">{!folderView && <button className="secondary-button" onClick={() => void downloadFolder()}><Download size={15}/> Descarcă mapa</button>}<div className="search-box"><Search size={16}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Căutare fișiere" /></div></div>
          </div>
          {folderView && activeView === 'files' ? (
            <div className="folder-grid file-folder-grid">
              {folders.map((folder) => {
                const count = files.filter((file) => !file.deleted && file.folder === folder).length
                return (
                  <button className="folder-card" key={folder} onClick={() => { setSelectedFolder(folder); setFolderView(false) }}>
                    <Folder size={38} fill="#dbeafe" color="#2563eb"/>
                    <strong>{folder}</strong>
                    <span>{count} {count === 1 ? 'fișier' : 'fișiere'}</span>
                  </button>
                )
              })}
            </div>
          ) : (
          <div className="file-list">
            {visibleFiles.map((file) => <article className="file-row" key={file.id}><div className="file-icon"><FileText size={20}/></div><div className="file-info"><strong>{file.name}</strong><span>{file.owner} • {file.sector} • {formatSize(file.size)}</span></div><div className="row-actions">{activeView === 'trash' ? <><button className="secondary-button" onClick={() => void restoreFile(file)}>Restaurează</button>{user.role === 'SUPER_ADMIN' && <button className="icon-button" aria-label="Ștergere definitivă" onClick={() => void deleteForever(file)}><Trash2 size={15}/></button>}</> : <><button className="icon-button" aria-label="Vizualizare și descărcare" onClick={() => downloadFile(file)}><Download size={15}/></button><button className="icon-button" aria-label="Ștergere" onClick={() => void moveToTrash(file)}><Trash2 size={15}/></button></>}</div></article>)}
            {visibleFiles.length === 0 && <div className="empty-table">{activeView === 'trash' ? 'Coșul de gunoi este gol.' : 'Nu există fișiere în acest dosar.'}</div>}
          </div>
          )}
        </div>
      </section>
      {uploadOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setUploadOpen(false) }}>
          <section className="modal-card" role="dialog" aria-modal="true">
            <div className="modal-heading"><div><span className="eyebrow">DOCUMENT NOU</span><h2>Încărcare fișier</h2></div><button className="icon-button" onClick={() => setUploadOpen(false)}><X size={18}/></button></div>
            <form className="record-form" onSubmit={uploadFile}>
              <label><span>Dosar</span><select value={selectedFolder} onChange={(event) => setSelectedFolder(event.target.value)}>{folders.map((folder) => <option key={folder}>{folder}</option>)}</select></label>
              <label><span>Tip încărcare</span><select value={uploadMode} onChange={(event) => { setUploadMode(event.target.value as 'files' | 'folder'); setSelectedFiles([]) }}><option value="files">Fișiere individuale</option><option value="folder">Toată mapa din Windows</option></select></label>
              {uploadMode === 'files' ? (
                <label><span>Fișiere</span><input type="file" multiple onChange={(event) => setSelectedFiles(Array.from(event.target.files || []))} required/></label>
              ) : (
                <label><span>Mapă</span><input type="file" multiple webkitdirectory="" onChange={(event) => setSelectedFiles(Array.from(event.target.files || []))} required/></label>
              )}
              {user.role === 'SUPER_ADMIN' && <>
                <label><span>Partajare</span><select value={shareMode} onChange={(event) => setShareMode(event.target.value as 'none' | 'sector' | 'users')}><option value="none">Privat</option><option value="sector">Sector întreg</option><option value="users">Utilizatori specifici</option></select></label>
                {shareMode === 'sector' && <label><span>Sectoarele</span><div className="sector-checks">{['Sector 1','Sector 2','Sector 3','Sector 4'].map((sector) => <label key={sector}><input type="checkbox" checked={sharedWith.includes(sector)} onChange={(event) => setSharedWith((current) => event.target.checked ? [...current, sector] : current.filter((item) => item !== sector))}/>{sector}</label>)}</div></label>}
                {shareMode === 'users' && <label><span>Utilizatorii</span><div className="sector-checks">{availableUsers.map((managedUser) => <label key={managedUser.name}><input type="checkbox" checked={sharedUsers.includes(managedUser.name)} onChange={(event) => setSharedUsers((current) => event.target.checked ? [...current, managedUser.name] : current.filter((item) => item !== managedUser.name))}/>{managedUser.name}</label>)}</div></label>}
              </>}
              <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setUploadOpen(false)}>Anulează</button><button type="submit" className="primary-button">Încarcă</button></div>
            </form>
          </section>
        </div>
      )}
      {folderOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFolderOpen(false) }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="folder-modal-title">
            <div className="modal-heading"><div><span className="eyebrow">DOSAR NOU</span><h2 id="folder-modal-title">Creează dosar</h2></div><button className="icon-button" onClick={() => setFolderOpen(false)}><X size={18}/></button></div>
            <form className="record-form" onSubmit={submitFolder}>
              <label><span>Nume dosar</span><input value={folderName} onChange={(event) => setFolderName(event.target.value)} required/></label>
              <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setFolderOpen(false)}>Anulează</button><button type="submit" className="primary-button">Creează</button></div>
            </form>
          </section>
        </div>
      )}
    </>
  )
}

function UserManagement() {
  type ManagedUser = { id: string; name: string; login: string; role: 'SUPER_ADMIN' | 'SECTOR_CHIEF' | 'USER'; sector: string; status: 'Activ' | 'Blocat' }
  const [users, setUsers] = useState<ManagedUser[]>([])
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<ManagedUser | null>(null)
  const [error, setError] = useState('')

  async function loadUsers() {
    const response = await fetch('http://127.0.0.1:3001/api/users', { headers: { 'x-mock-role': 'SUPER_ADMIN' } })
    if (!response.ok) {
      setError((await response.json()).error || 'Utilizatorii nu au putut fi încărcați.')
      return
    }
    setUsers(await response.json())
  }

  useEffect(() => { void loadUsers() }, [])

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
    }
    const response = await fetch(editing ? `http://127.0.0.1:3001/api/users/${editing.id}` : 'http://127.0.0.1:3001/api/users', {
      method: editing ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json', 'x-mock-role': 'SUPER_ADMIN' },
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
    const response = await fetch(`http://127.0.0.1:3001/api/users/${managedUser.id}`, {
      method: 'DELETE',
      headers: { 'x-mock-role': 'SUPER_ADMIN' },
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
  const [user, setUser] = useState<User | null>(() => sessionStorage.getItem('mockUser') ? mockUsers[sessionStorage.getItem('mockUser')!] : null)
  function login(nextUser: User) {
    const key = nextUser.login.split('.')[0] === 'ana' ? 'admin' : nextUser.login === 'victor.moraru' ? 'chief' : 'user'
    sessionStorage.setItem('mockUser', key)
    setUser(nextUser)
  }
  function logout() {
    sessionStorage.removeItem('mockUser')
    setUser(null)
  }
  return <BrowserRouter>{user ? <Shell user={user} onLogout={logout}/> : <Routes><Route path="*" element={<Login onLogin={login}/>} /></Routes>}</BrowserRouter>
}
