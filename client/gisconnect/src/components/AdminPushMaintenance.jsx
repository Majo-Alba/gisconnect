
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { syncPush } from '../lib/pushClient';
export default function AdminPushMaintenance(){
 const {pathname}=useLocation();
 useEffect(()=>{
  const refresh=()=>{if(document.hidden||localStorage.getItem('isAdmin')!=='true'||window.Notification?.permission!=='granted')return;try{if(!JSON.parse(localStorage.getItem('gis-user')||'null')?.token)return;}catch{return;}void syncPush().catch(()=>{});};
  refresh();window.addEventListener('online',refresh);document.addEventListener('visibilitychange',refresh);const timer=setInterval(refresh,300000);
  return()=>{clearInterval(timer);window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[pathname]);return null;
}
