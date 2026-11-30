
import { Link } from 'react-router-dom';
import Logo from '/src/assets/images/GIS_Logo.png';
import NotificationCenter from './NotificationCenter';
import AdminFooter from './AdminFooter';
import './adminNotifications.css';
export default function AdminNotifications(){return <main className="body-BG-Gradient gis-notification-page"><div className="loginLogo-ParentDiv"><Link to="/adminHome"><img className="secondaryPages-GISLogo" src={Logo} alt="GISConnect · Principal" width="180" height="55"/></Link></div><header><h1 className="sectionHeader-Label">Notificaciones</h1><p>Consulta tus avisos y administra este dispositivo.</p></header><NotificationCenter/><AdminFooter/></main>}
