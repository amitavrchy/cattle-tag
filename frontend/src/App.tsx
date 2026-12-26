import { lazy, Suspense } from 'react';
import { Link, NavLink, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { Billing, TestPayment } from './kit/billing';
import { AuthProvider, RequireAuth, useAuth } from './kit/auth';
import { DemoProvider } from './kit/demo';
import { Forgot, Login, Register, Reset, Team } from './kit/pages';
import { Button, Empty, Loading, ToastProvider } from './kit/ui';
import Landing from './pages/Landing';
import { APP } from './types';

const About = lazy(() => import('./pages/About'));
const Dashboard = lazy(() => import('./pages/Dashboard')), Records = lazy(() => import('./pages/Records')), Chute = lazy(() => import('./pages/Chute')), RecordPage = lazy(() => import('./pages/RecordPage')), Requests = lazy(() => import('./pages/Requests')), PremisesPage = lazy(() => import('./pages/PremisesPage')), Movements = lazy(() => import('./pages/Movements')), Import = lazy(() => import('./pages/Import')), Account = lazy(() => import('./pages/Account')), Audit = lazy(() => import('./pages/Audit'));
const Wait = () => <div className="page-wait"><Loading /></div>;
const NAV: [string, string][] = [['/today', 'Overview'], ['/tag', 'Tag cattle'], ['/records', 'Records'], ['/requests', 'Records requests'], ['/movements', 'Movements'], ['/premises', 'Premises']];

function Public() {
  const { user } = useAuth();
  return <><a className="skip" href="#main">Skip to content</a><header className="pub"><div><Link className="brand" to="/"><img src="/icon.svg" alt="" />{APP}</Link><nav aria-label="Main">{user ? <Link to="/home">Open my clinic</Link> : <><Link to="/login">Sign in</Link><Link to="/register">Set up a clinic</Link></>}</nav></div></header><Outlet /></>;
}
function Shell() {
  const { user, signOut } = useAuth(), admin = user!.role === 'CLINIC_ADMIN', clinic = user!.role !== 'SYSTEM_ADMIN';
  const links = clinic ? [...NAV, ...(admin ? [['/team', 'Team'], ['/billing', 'Billing'], ['/audit', 'Activity log']] : []), ['/account', 'Account']] : [['/account', 'Account']];
  return <div className="shell"><a className="skip" href="#main">Skip to content</a><header className="side"><Link className="brand" to="/home"><img src="/icon.svg" alt="" /><span>{APP}{user!.org && <small>{user!.org.name}</small>}</span></Link><nav aria-label="Main">{links.map(([to, l]) => <NavLink key={to} to={to}>{l}</NavLink>)}</nav><Button kind="quiet" onClick={() => void signOut()}>Sign out</Button></header>
    <main className="page" id="main"><Suspense fallback={<Wait />}><Outlet /></Suspense></main></div>;
}
const Home = () => <Navigate to={useAuth().user!.role === 'SYSTEM_ADMIN' ? '/account' : '/today'} replace />;
export default function App() {
  return <ToastProvider><AuthProvider><DemoProvider><Routes>
    <Route element={<Public />}><Route index element={<Landing />} /><Route path="about" element={<Suspense fallback={<Wait />}><About /></Suspense>} /><Route path="login" element={<Login app={APP} more={<p>New clinic? <Link to="/register">Set it up</Link></p>} />} /><Route path="register" element={<Register app={APP} title="Set up your clinic" roles={[{ role: 'CLINIC_ADMIN', label: 'A clinic', org: 'Clinic name' }]} />} /><Route path="forgot" element={<Forgot app={APP} />} /><Route path="reset" element={<Reset app={APP} />} /></Route>
    <Route element={<RequireAuth />}><Route element={<Shell />}><Route path="home" element={<Home />} /><Route path="account" element={<Account />} />
      <Route element={<RequireAuth roles={['CLINIC_ADMIN', 'VET', 'STAFF']} home="/home" />}><Route path="today" element={<Dashboard />} /><Route path="tag" element={<Chute />} /><Route path="records" element={<Records />} /><Route path="records/import" element={<Import />} /><Route path="records/:id" element={<RecordPage />} /><Route path="requests" element={<Requests />} /><Route path="movements" element={<Movements />} /><Route path="premises" element={<PremisesPage />} /></Route>
      <Route element={<RequireAuth roles={['CLINIC_ADMIN']} home="/home" />}><Route path="team" element={<Team app={APP} roles={[['VET', 'Veterinarian'], ['STAFF', 'Staff'], ['CLINIC_ADMIN', 'Clinic admin']]} />} /><Route path="audit" element={<Audit />} /><Route path="billing" element={<Billing app={APP} />} /><Route path="billing/test/:id" element={<TestPayment app={APP} />} /></Route>
      <Route path="*" element={<Empty title="This page does not exist" action={<Link className="btn" to="/home">Go to the overview</Link>} />} /></Route></Route>
  </Routes></DemoProvider></AuthProvider></ToastProvider>;
}
