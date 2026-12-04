
// client/gisconnect/src/components/AdminPushMaintenance.jsx
// Keeps every admin device's push subscription alive in the background and — unlike
// before — tells the user when something needs their action instead of failing silently.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { syncPush, pushSupported, isIOS } from '../lib/pushClient';

const HIDDEN_ON = ['/', '/adminNotifications', '/restorePassword', '/newSignup'];
const DISMISS_KEY = 'gis-push-banner-dismissed';

function isAdminSession() {
  if (localStorage.getItem('isAdmin') !== 'true') return false;
  try { return Boolean(JSON.parse(localStorage.getItem('gis-user') || 'null')?.token); } catch { return false; }
}

export default function AdminPushMaintenance() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [problem, setProblem] = useState(null); // { code, message }
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const check = useCallback(async () => {
    if (document.hidden || !isAdminSession() || busyRef.current) return;
    if (!pushSupported()) {
      setProblem(isIOS()
        ? { code: 'UNSUPPORTED', message: 'Para recibir notificaciones en iPhone abre GISConnect desde el ícono de tu pantalla de inicio (Compartir → Agregar a inicio).' }
        : null);
      return;
    }
    if (Notification.permission === 'default') {
      setProblem({ code: 'PERMISSION', message: 'Activa las notificaciones para enterarte de cada cambio en los pedidos.' });
      return;
    }
    if (Notification.permission === 'denied') {
      setProblem({ code: 'DENIED', message: 'Las notificaciones están bloqueadas para GISConnect. Habilítalas en los ajustes del teléfono o navegador.' });
      return;
    }
    try {
      await syncPush(false);
      setProblem(null);
    } catch (e) {
      // Network hiccups are retried automatically; only surface actionable problems.
      if (['SESSION', 'FORBIDDEN', 'GESTURE', 'DENIED', 'PERMISSION'].includes(e.code)) setProblem({ code: e.code, message: e.message });
      else console.warn('[push] background sync failed:', e.message);
    }
  }, []);

  useEffect(() => {
    void check();
    const onVisible = () => { if (!document.hidden) void check(); };
    window.addEventListener('online', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(onVisible, 5 * 60 * 1000);
    const onMessage = (e) => { if (e.data?.kind === 'GIS_NAVIGATE' && e.data.url) navigate(new URL(e.data.url).pathname); };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
  }, [pathname, check, navigate]);

  async function activate() {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true);
    try {
      await syncPush(true, problem?.code === 'GESTURE');
      setProblem(null);
    } catch (e) {
      setProblem({ code: e.code, message: e.message });
    } finally {
      busyRef.current = false; setBusy(false);
    }
  }

  function dismiss() {
    sessionStorage.setItem(DISMISS_KEY, problem?.code || '1');
    setProblem(null);
  }

  if (!problem || HIDDEN_ON.includes(pathname) || !isAdminSession()) return null;
  if (sessionStorage.getItem(DISMISS_KEY) === problem.code) return null;

  const canActivate = ['PERMISSION', 'GESTURE'].includes(problem.code);
  const needsLogin = problem.code === 'SESSION';

  return (
    <div role="alert" style={styles.wrap}>
      <span style={styles.text}>🔔 {problem.message}</span>
      <div style={styles.actions}>
        {canActivate && (
          <button type="button" style={styles.primary} disabled={busy} onClick={activate}>
            {busy ? 'Activando…' : 'Activar notificaciones'}
          </button>
        )}
        {needsLogin && (
          <button type="button" style={styles.primary} onClick={() => navigate('/')}>Iniciar sesión</button>
        )}
        <button type="button" style={styles.secondary} onClick={dismiss} aria-label="Cerrar aviso">✕</button>
      </div>
    </div>
  );
}

const styles = {
  wrap: {
    position: 'fixed', left: 12, right: 12, top: 'calc(env(safe-area-inset-top, 0px) + 10px)', zIndex: 9999,
    background: '#1f3d2b', color: '#fff', borderRadius: 12, padding: '10px 12px',
    boxShadow: '0 6px 20px rgba(0,0,0,.25)', display: 'flex', flexWrap: 'wrap', gap: 8,
    alignItems: 'center', justifyContent: 'space-between', fontSize: 14, lineHeight: 1.35,
  },
  text: { flex: '1 1 220px' },
  actions: { display: 'flex', gap: 8, alignItems: 'center' },
  primary: { background: '#fff', color: '#1f3d2b', border: 0, borderRadius: 8, padding: '6px 10px', fontWeight: 600, cursor: 'pointer' },
  secondary: { background: 'transparent', color: '#fff', border: '1px solid rgba(255,255,255,.5)', borderRadius: 8, padding: '4px 8px', cursor: 'pointer' },
};



// ----> LAST FUNCTIONAL DEC03/26 @ 18:31 <----




// import { useEffect } from 'react';
// import { useLocation } from 'react-router-dom';
// import { syncPush } from '../lib/pushClient';
// export default function AdminPushMaintenance(){
//  const {pathname}=useLocation();
//  useEffect(()=>{
//   const refresh=()=>{if(document.hidden||localStorage.getItem('isAdmin')!=='true'||window.Notification?.permission!=='granted')return;try{if(!JSON.parse(localStorage.getItem('gis-user')||'null')?.token)return;}catch{return;}void syncPush().catch(()=>{});};
//   refresh();window.addEventListener('online',refresh);document.addEventListener('visibilitychange',refresh);const timer=setInterval(refresh,300000);
//   return()=>{clearInterval(timer);window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',refresh);};
//  },[pathname]);return null;
// }
