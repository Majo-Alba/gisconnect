
import { NavLink } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faHouse, faCartShopping, faCheckToSlot, faBell } from '@fortawesome/free-solid-svg-icons';
import './adminNotifications.css';
const tabs = [['/adminHome','PRINCIPAL',faHouse],['/newOrders','ORDENES',faCartShopping],['/deliverReady','ENTREGAR',faCheckToSlot],['/adminNotifications','NOTIFICACIONES',faBell]];
export default function AdminFooter(){return <nav className="footerMenuDiv gis-admin-footer" aria-label="Menú administrativo">{tabs.map(([to,label,icon])=><NavLink key={to} to={to} end={to==='/adminHome'}><FontAwesomeIcon icon={icon}/><span>{label}</span></NavLink>)}</nav>}
