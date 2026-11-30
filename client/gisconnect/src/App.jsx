

import {Credit,Repurchase,Rewards,AdminRewards,AdminCredits} from "./components/CustomerPrograms";

import './App.css'
import {BrowserRouter, Routes, Route, useLocation, useNavigate} from 'react-router-dom'
import { UserContext } from './contexts/UserContext'
import { useMemo, useState } from 'react'

import Notfound from './components/NotFound'
import Private from './components/Private'

import NewSignupData from './components/newData'
import GeneralLogin from './components/generalLogin'
import UserHome from './components/userHome'
import ExpressQuote from './components/expressQuote'
import UserProfile from './components/userProfile'
import EditAddress from './components/editAddress'
import EditInvoice from './components/editInvoice'
import EditShippingPreferences from './components/editShippingPreferences';
import OrderNow from './components/orderNow'
import NewOrder from './components/newOrder'
import NewQuotes from './components/newQuotes'
import AdminHome from './components/adminHome'
import AdminNotifications from './components/AdminNotifications'
import AdminPushMaintenance from './components/AdminPushMaintenance'
import QuoteDetails from './components/quoteDetails'
import NewOrders from './components/newOrders'
import GeneratedQuotes from './components/generatedQuotes'
import PendingPack from './components/pendingPack'
import PackDetails from './components/packDetails'
import ManageDelivery from './components/manageDelivery'
import DeliverReady from './components/deliverReady'
import DeliveryDetails from './components/deliveryDetails'
import DeliveredOrders from './components/deliveredOrders'
import CatalogueMain from './components/catalogueMain'
import ProductDetails from './components/productDetails'
import MyOrders from './components/myOrders'
import OrderTrackDetails from './components/orderTrackDetails'
import RestorePassword from './components/restorePassword'
import ResetPassword from './components/resetPassword'
import NewOrderDetails from './components/newOrderDetails'
import ManageDeliveryDetails from './components/manageDeliveryDetails'
import DeliveredSummary from './components/deliveredSummary'
import NoAccess from './components/NoAccess'
import ManageAddresses from './components/ManageAddresses'
import PackInProcess from './components/packInProcess'
import NewAdminOrder from './components/newAdminOrder'
import PendingEvidence from './components/pendingEvidence'
import PendingEvidenceAdmin from './components/pendingEvidenceAdmin'
import InvoiceDetails from './components/invoiceDetails'

function AdminRoute({ pathPrefix, Component }) {
  const location = useLocation();

  const isAdmin = (localStorage.getItem("isAdmin") || "false") === "true";
  const rawScope = localStorage.getItem("adminScope");
  const adminScope = useMemo(() => {
    try { return JSON.parse(rawScope); } catch { return rawScope; }
  }, [rawScope]);

  const canAccess = () => {
    if (!isAdmin) return false;
    if (["/adminNotifications","/adminRewards","/adminCredits"].includes(location.pathname)) {
      try { return Boolean(JSON.parse(localStorage.getItem("gis-user") || "null")?.token); } catch { return false; }
    }
    if (adminScope === "ALL") return true;
    if (!Array.isArray(adminScope)) return false;
    const current = location.pathname;
    return adminScope.some((prefix) => current.startsWith(prefix));
  };

  if (!canAccess()) {
    return <NoAccess />;   // ⬅️ here’s the new screen
  }
  return <Component />;
}

function App() {
  const [loggedUser, setLoggedUser] = useState(localStorage.getItem("orion-user"))

  return (
    <>
      <UserContext.Provider value={{ loggedUser, setLoggedUser }}>
        <BrowserRouter>
          <AdminPushMaintenance />
          <Routes>
            <Route path='*' element={<Notfound/>}/>

            <Route path='/' element={<GeneralLogin/>}/>
            <Route path='/restorePassword' element={<RestorePassword/>}/>
            <Route path="/reset-password/:token" element={<ResetPassword/>} />
            <Route path='/newSignup' element={<NewSignupData/>}/>

            <Route path="/credit" element={<Private Component={Credit}/>}/>
            <Route path="/repurchase" element={<Private Component={Repurchase}/>}/>
            <Route path="/rewards" element={<Private Component={Rewards}/>}/>
            <Route path="/adminRewards" element={<AdminRoute pathPrefix="/adminRewards" Component={AdminRewards}/>}/>
            <Route path="/adminCredits" element={<AdminRoute pathPrefix="/adminCredits" Component={AdminCredits}/>}/>
            <Route path='/userHome'  element={<Private Component={UserHome}/>}/>
            <Route path='/expressQuote' element={<Private Component={ExpressQuote}/>}/>
            <Route path='/userProfile' element={<Private Component={UserProfile}/>}/>
            <Route path='/manageAddresses' element={<Private Component={ManageAddresses}/>}/>
            <Route path='/editAddress' element={<Private Component={EditAddress}/>}/>
            <Route path='/editInvoice' element={<Private Component={EditInvoice}/>}/>
            <Route path='/editShippingPreferences' element={<Private Component={EditShippingPreferences}/>}/>
            <Route path='/myOrders' element={<Private Component={MyOrders}/>}/>
            <Route path="/orderDetail/:orderId" element={<Private Component={OrderTrackDetails} />} />
            <Route path='/orderNow' element={<Private Component={OrderNow}/>}/>
            <Route path='/newOrder' element={<Private Component={NewOrder}/>}/>
            <Route path='/catalogue' element={<Private Component={CatalogueMain}/>}/>
            <Route path='/product' element={<Private Component={ProductDetails}/>}/>

            <Route path='/adminHome' element={<AdminHome/>}/>
            <Route path='/adminNotifications' element={<AdminRoute Component={AdminNotifications}/>}/>

            <Route path='/quotes' element={<AdminRoute pathPrefix="/quotes" Component={GeneratedQuotes} />}/>
            <Route path='/invoiceDetails/:orderId' element={<AdminRoute pathPrefix="/invoiceDetails" Component={InvoiceDetails} />}/>
            <Route path='/toPack' element={<AdminRoute pathPrefix="/toPack" Component={PendingPack} />}/>
            <Route path='/packDetails/:orderId' element={<AdminRoute pathPrefix="/packDetails" Component={PackDetails} />}/>
            <Route path='/packing' element={<AdminRoute pathPrefix="/packing" Component={PackInProcess} />}/>
            <Route path='/manageDelivery' element={<AdminRoute pathPrefix="/manageDelivery" Component={ManageDelivery} />}/>
            <Route path='/manageDelivery/:orderId' element={<AdminRoute pathPrefix="/manageDelivery" Component={ManageDeliveryDetails} />}/>
            <Route path='/deliverReady' element={<AdminRoute pathPrefix="/deliverReady" Component={DeliverReady} />}/>
            <Route path='/deliveryDetails/:orderId' element={<AdminRoute pathPrefix="/deliveryDetails" Component={DeliveryDetails} />}/>
            <Route path='/delivered' element={<AdminRoute pathPrefix="/delivered" Component={DeliveredOrders} />}/>
            <Route path='/deliveredSummary/:orderId' element={<AdminRoute pathPrefix="/deliveredSummary" Component={DeliveredSummary} />}/>
            <Route path='/adminOrder' element={<AdminRoute pathPrefix="/adminOrder" Component={NewAdminOrder} />}/>
            <Route path='/pendingEvidence' element={<AdminRoute pathPrefix="/pendingEvidence" Component={PendingEvidence} />}/>
            <Route path='/pendingEvidence/:orderId' element={<AdminRoute pathPrefix="/pendingEvidence" Component={PendingEvidenceAdmin} />}/>

            <Route path='/newQuotes' element={<AdminRoute pathPrefix="/newQuotes" Component={NewQuotes} />}/>
            <Route path='/quoteDetails/:id' element={<AdminRoute pathPrefix="/quoteDetails/:id" Component={QuoteDetails} />}/>
            <Route path='/newOrders' element={<AdminRoute pathPrefix="/newOrders" Component={NewOrders} />}/>
            <Route path='/newOrders/:orderId' element={<AdminRoute pathPrefix="/newOrders/:orderId" Component={NewOrderDetails} />}/>

          </Routes>
        </BrowserRouter>
      </UserContext.Provider>
    </>
  )
}

export default App








// ----> LAST FUNCTIONAL NOV29/26 @ 17:44 <----





// import './App.css'
// import {BrowserRouter, Routes, Route, useLocation, useNavigate} from 'react-router-dom'
// import { UserContext } from './contexts/UserContext'
// import { useMemo, useState } from 'react'

// import Notfound from './components/NotFound'
// import Private from './components/Private'

// import NewSignupData from './components/newData'
// import GeneralLogin from './components/generalLogin'
// import UserHome from './components/userHome'
// import ExpressQuote from './components/expressQuote'
// import UserProfile from './components/userProfile'
// import EditAddress from './components/editAddress'
// import EditInvoice from './components/editInvoice'
// import EditShippingPreferences from './components/editShippingPreferences';
// import OrderNow from './components/orderNow'
// import NewOrder from './components/newOrder'
// import NewQuotes from './components/newQuotes'
// import AdminHome from './components/adminHome'
// import AdminNotifications from './components/AdminNotifications'
// import AdminPushMaintenance from './components/AdminPushMaintenance'
// import QuoteDetails from './components/quoteDetails'
// import NewOrders from './components/newOrders'
// import GeneratedQuotes from './components/generatedQuotes'
// import PendingPack from './components/pendingPack'
// import PackDetails from './components/packDetails'
// import ManageDelivery from './components/manageDelivery'
// import DeliverReady from './components/deliverReady'
// import DeliveryDetails from './components/deliveryDetails'
// import DeliveredOrders from './components/deliveredOrders'
// import CatalogueMain from './components/catalogueMain'
// import ProductDetails from './components/productDetails'
// import MyOrders from './components/myOrders'
// import OrderTrackDetails from './components/orderTrackDetails'
// import RestorePassword from './components/restorePassword'
// import ResetPassword from './components/resetPassword'
// import NewOrderDetails from './components/newOrderDetails'
// import ManageDeliveryDetails from './components/manageDeliveryDetails'
// import DeliveredSummary from './components/deliveredSummary'
// import NoAccess from './components/NoAccess'
// import ManageAddresses from './components/ManageAddresses'
// import PackInProcess from './components/packInProcess'
// import NewAdminOrder from './components/newAdminOrder'
// import PendingEvidence from './components/pendingEvidence'
// import PendingEvidenceAdmin from './components/pendingEvidenceAdmin'
// import InvoiceDetails from './components/invoiceDetails'

// function AdminRoute({ pathPrefix, Component }) {
//   const location = useLocation();

//   const isAdmin = (localStorage.getItem("isAdmin") || "false") === "true";
//   const rawScope = localStorage.getItem("adminScope");
//   const adminScope = useMemo(() => {
//     try { return JSON.parse(rawScope); } catch { return rawScope; }
//   }, [rawScope]);

//   const canAccess = () => {
//     if (!isAdmin) return false;
//     if (location.pathname === "/adminNotifications") {
//       try { return Boolean(JSON.parse(localStorage.getItem("gis-user") || "null")?.token); } catch { return false; }
//     }
//     if (adminScope === "ALL") return true;
//     if (!Array.isArray(adminScope)) return false;
//     const current = location.pathname;
//     return adminScope.some((prefix) => current.startsWith(prefix));
//   };

//   if (!canAccess()) {
//     return <NoAccess />;   // ⬅️ here’s the new screen
//   }
//   return <Component />;
// }

// function App() {
//   const [loggedUser, setLoggedUser] = useState(localStorage.getItem("orion-user"))

//   return (
//     <>
//       <UserContext.Provider value={{ loggedUser, setLoggedUser }}>
//         <BrowserRouter>
//           <AdminPushMaintenance />
//           <Routes>
//             <Route path='*' element={<Notfound/>}/>

//             <Route path='/' element={<GeneralLogin/>}/>
//             <Route path='/restorePassword' element={<RestorePassword/>}/>
//             <Route path="/reset-password/:token" element={<ResetPassword/>} />
//             <Route path='/newSignup' element={<NewSignupData/>}/>

//             <Route path='/userHome' element={<Private Component={UserHome}/>}/>
//             <Route path='/expressQuote' element={<Private Component={ExpressQuote}/>}/>
//             <Route path='/userProfile' element={<Private Component={UserProfile}/>}/>
//             <Route path='/manageAddresses' element={<Private Component={ManageAddresses}/>}/>
//             <Route path='/editAddress' element={<Private Component={EditAddress}/>}/>
//             <Route path='/editInvoice' element={<Private Component={EditInvoice}/>}/>
//             <Route path='/editShippingPreferences' element={<Private Component={EditShippingPreferences}/>}/>
//             <Route path='/myOrders' element={<Private Component={MyOrders}/>}/>
//             <Route path="/orderDetail/:orderId" element={<Private Component={OrderTrackDetails} />} />
//             <Route path='/orderNow' element={<Private Component={OrderNow}/>}/>
//             <Route path='/newOrder' element={<Private Component={NewOrder}/>}/>
//             <Route path='/catalogue' element={<Private Component={CatalogueMain}/>}/>
//             <Route path='/product' element={<Private Component={ProductDetails}/>}/>

//             <Route path='/adminHome' element={<AdminHome/>}/>
//             <Route path='/adminNotifications' element={<AdminRoute Component={AdminNotifications}/>}/>

//             <Route path='/quotes' element={<AdminRoute pathPrefix="/quotes" Component={GeneratedQuotes} />}/>
//             <Route path='/invoiceDetails/:orderId' element={<AdminRoute pathPrefix="/invoiceDetails" Component={InvoiceDetails} />}/>
//             <Route path='/toPack' element={<AdminRoute pathPrefix="/toPack" Component={PendingPack} />}/>
//             <Route path='/packDetails/:orderId' element={<AdminRoute pathPrefix="/packDetails" Component={PackDetails} />}/>
//             <Route path='/packing' element={<AdminRoute pathPrefix="/packing" Component={PackInProcess} />}/>
//             <Route path='/manageDelivery' element={<AdminRoute pathPrefix="/manageDelivery" Component={ManageDelivery} />}/>
//             <Route path='/manageDelivery/:orderId' element={<AdminRoute pathPrefix="/manageDelivery" Component={ManageDeliveryDetails} />}/>
//             <Route path='/deliverReady' element={<AdminRoute pathPrefix="/deliverReady" Component={DeliverReady} />}/>
//             <Route path='/deliveryDetails/:orderId' element={<AdminRoute pathPrefix="/deliveryDetails" Component={DeliveryDetails} />}/>
//             <Route path='/delivered' element={<AdminRoute pathPrefix="/delivered" Component={DeliveredOrders} />}/>
//             <Route path='/deliveredSummary/:orderId' element={<AdminRoute pathPrefix="/deliveredSummary" Component={DeliveredSummary} />}/>
//             <Route path='/adminOrder' element={<AdminRoute pathPrefix="/adminOrder" Component={NewAdminOrder} />}/>
//             <Route path='/pendingEvidence' element={<AdminRoute pathPrefix="/pendingEvidence" Component={PendingEvidence} />}/>
//             <Route path='/pendingEvidence/:orderId' element={<AdminRoute pathPrefix="/pendingEvidence" Component={PendingEvidenceAdmin} />}/>

//             <Route path='/newQuotes' element={<AdminRoute pathPrefix="/newQuotes" Component={NewQuotes} />}/>
//             <Route path='/quoteDetails/:id' element={<AdminRoute pathPrefix="/quoteDetails/:id" Component={QuoteDetails} />}/>
//             <Route path='/newOrders' element={<AdminRoute pathPrefix="/newOrders" Component={NewOrders} />}/>
//             <Route path='/newOrders/:orderId' element={<AdminRoute pathPrefix="/newOrders/:orderId" Component={NewOrderDetails} />}/>

//           </Routes>
//         </BrowserRouter>
//       </UserContext.Provider>
//     </>
//   )
// }

// export default App







// ---> LAST FUNCTIONAL NOV28/26 @ 17:41 <---




// import './App.css'
// import {BrowserRouter, Routes, Route, useLocation, useNavigate} from 'react-router-dom'
// import { UserContext } from './contexts/UserContext'
// import { useMemo, useState } from 'react'

// import Notfound from './components/NotFound'
// import Private from './components/Private'

// // GISCONNECT - START
// import NewSignupData from './components/newData'
// import GeneralLogin from './components/generalLogin'
// import UserHome from './components/userHome'
// import ExpressQuote from './components/expressQuote'
// import UserProfile from './components/userProfile'
// import EditAddress from './components/editAddress'
// import EditInvoice from './components/editInvoice'
// import EditShippingPreferences from './components/editShippingPreferences';
// import OrderNow from './components/orderNow'
// import NewOrder from './components/newOrder'
// import NewQuotes from './components/newQuotes'
// import AdminHome from './components/adminHome'
// import QuoteDetails from './components/quoteDetails'
// import NewOrders from './components/newOrders'
// import GeneratedQuotes from './components/generatedQuotes'
// import PendingPack from './components/pendingPack'
// import PackDetails from './components/packDetails'
// import ManageDelivery from './components/manageDelivery'
// import DeliverReady from './components/deliverReady'
// import DeliveryDetails from './components/deliveryDetails'
// import DeliveredOrders from './components/deliveredOrders'
// import CatalogueMain from './components/catalogueMain'
// import ProductDetails from './components/productDetails'
// import MyOrders from './components/myOrders'
// import OrderTrackDetails from './components/orderTrackDetails'
// import RestorePassword from './components/restorePassword'
// import ResetPassword from './components/resetPassword'
// import NewOrderDetails from './components/newOrderDetails'
// import ManageDeliveryDetails from './components/manageDeliveryDetails'
// import DeliveredSummary from './components/deliveredSummary'
// import NoAccess from './components/NoAccess'
// import ManageAddresses from './components/ManageAddresses'
// import PackInProcess from './components/packInProcess'
// import NewAdminOrder from './components/newAdminOrder'
// import PendingEvidence from './components/pendingEvidence'
// import PendingEvidenceAdmin from './components/pendingEvidenceAdmin'
// import InvoiceDetails from './components/invoiceDetails'
// // GISCONNECT - END

// function AdminRoute({ pathPrefix, Component }) {
//   const location = useLocation();

//   const isAdmin = (localStorage.getItem("isAdmin") || "false") === "true";
//   const rawScope = localStorage.getItem("adminScope");
//   const adminScope = useMemo(() => {
//     try { return JSON.parse(rawScope); } catch { return rawScope; }
//   }, [rawScope]);

//   const canAccess = () => {
//     if (!isAdmin) return false;
//     if (adminScope === "ALL") return true;
//     if (!Array.isArray(adminScope)) return false;
//     const current = location.pathname;
//     return adminScope.some((prefix) => current.startsWith(prefix));
//   };

//   if (!canAccess()) {
//     return <NoAccess />;   // ⬅️ here’s the new screen
//   }
//   return <Component />;
// }

// function App() {
//   const [loggedUser, setLoggedUser] = useState(localStorage.getItem("orion-user"))

//   return (
//     <>
//       <UserContext.Provider value={{ loggedUser, setLoggedUser }}>
//         <BrowserRouter>
//           <Routes>
//             <Route path='*' element={<Notfound/>}/>

//             {/* GISCONNECT START */}
//             <Route path='/' element={<GeneralLogin/>}/>
//             <Route path='/restorePassword' element={<RestorePassword/>}/>
//             <Route path="/reset-password/:token" element={<ResetPassword/>} />
//             <Route path='/newSignup' element={<NewSignupData/>}/>

//             {/* USER SIDE (protected by your Private wrapper) */}
//             <Route path='/userHome' element={<Private Component={UserHome}/>}/>
//             <Route path='/expressQuote' element={<Private Component={ExpressQuote}/>}/>
//             <Route path='/userProfile' element={<Private Component={UserProfile}/>}/>
//             <Route path='/manageAddresses' element={<Private Component={ManageAddresses}/>}/>
//             <Route path='/editAddress' element={<Private Component={EditAddress}/>}/>
//             <Route path='/editInvoice' element={<Private Component={EditInvoice}/>}/>
//             <Route path='/editShippingPreferences' element={<Private Component={EditShippingPreferences}/>}/>
//             <Route path='/myOrders' element={<Private Component={MyOrders}/>}/>
//             <Route path="/orderDetail/:orderId" element={<Private Component={OrderTrackDetails} />} />
//             <Route path='/orderNow' element={<Private Component={OrderNow}/>}/>
//             <Route path='/newOrder' element={<Private Component={NewOrder}/>}/>
//             <Route path='/catalogue' element={<Private Component={CatalogueMain}/>}/>
//             <Route path='/product' element={<Private Component={ProductDetails}/>}/>

//             {/* ADMIN ENTRY */}
//             <Route path='/adminHome' element={<AdminHome/>}/>

//             {/* ADMIN ROUTES — now guarded by AdminRoute */}
//             <Route path='/quotes' element={<AdminRoute pathPrefix="/quotes" Component={GeneratedQuotes} />}/>
//             <Route path='/invoiceDetails/:orderId' element={<AdminRoute pathPrefix="/invoiceDetails" Component={InvoiceDetails} />}/>
//             <Route path='/toPack' element={<AdminRoute pathPrefix="/toPack" Component={PendingPack} />}/>
//             <Route path='/packDetails/:orderId' element={<AdminRoute pathPrefix="/packDetails" Component={PackDetails} />}/>
//             <Route path='/packing' element={<AdminRoute pathPrefix="/packing" Component={PackInProcess} />}/>
//             <Route path='/manageDelivery' element={<AdminRoute pathPrefix="/manageDelivery" Component={ManageDelivery} />}/>
//             <Route path='/manageDelivery/:orderId' element={<AdminRoute pathPrefix="/manageDelivery" Component={ManageDeliveryDetails} />}/>
//             <Route path='/deliverReady' element={<AdminRoute pathPrefix="/deliverReady" Component={DeliverReady} />}/>
//             <Route path='/deliveryDetails/:orderId' element={<AdminRoute pathPrefix="/deliveryDetails" Component={DeliveryDetails} />}/>
//             <Route path='/delivered' element={<AdminRoute pathPrefix="/delivered" Component={DeliveredOrders} />}/>
//             <Route path='/deliveredSummary/:orderId' element={<AdminRoute pathPrefix="/deliveredSummary" Component={DeliveredSummary} />}/>
//             <Route path='/adminOrder' element={<AdminRoute pathPrefix="/adminOrder" Component={NewAdminOrder} />}/>
//             <Route path='/pendingEvidence' element={<AdminRoute pathPrefix="/pendingEvidence" Component={PendingEvidence} />}/>
//             <Route path='/pendingEvidence/:orderId' element={<AdminRoute pathPrefix="/pendingEvidence" Component={PendingEvidenceAdmin} />}/>

//             {/* If you still need these non-guarded admin pages, keep them; otherwise remove */}
//             <Route path='/newQuotes' element={<AdminRoute pathPrefix="/newQuotes" Component={NewQuotes} />}/>
//             <Route path='/quoteDetails/:id' element={<AdminRoute pathPrefix="/quoteDetails/:id" Component={QuoteDetails} />}/>
//             <Route path='/newOrders' element={<AdminRoute pathPrefix="/newOrders" Component={NewOrders} />}/>
//             <Route path='/newOrders/:orderId' element={<AdminRoute pathPrefix="/newOrders/:orderId" Component={NewOrderDetails} />}/>

//             {/* <Route path='/newQuotes' element={<NewQuotes/>}/> */}
//             {/* <Route path="/quoteDetails/:id" element={<QuoteDetails/>} /> */}
//             {/* <Route path='/newOrders' element={<NewOrders/>}/> */}
//             {/* <Route path="/newOrders/:orderId" element={<NewOrderDetails/>} /> */}

//             {/* GISCONNECT END */}
//           </Routes>
//         </BrowserRouter>
//       </UserContext.Provider>
//     </>
//   )
// }

// export default App

