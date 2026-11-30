
import { disconnectPush } from "../lib/pushClient";
import { useState, useContext, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";

import { UserContext } from "../contexts/UserContext";

import { faEye } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

import Logo from "/src/assets/images/GIS_Logo.png";
import Basket from "/src/assets/images/BG-veggieBasket.png";
import { API } from "/src/lib/api";

export default function GeneralLogin() {
  const loggedData = useContext(UserContext);
  const navigate = useNavigate();

  const [userCreds, setUserCreds] = useState({ correo: "", contrasena: "" });
  const [message, setMessage] = useState({ type: "invisible-msg", text: "Exit" });

  // ---------- ADMIN EMAIL GROUPS & SCOPES ----------
  const FULL_ACCESS = new Set([
    "majo_test@gmail.com",
    "ventas@greenimportsol.com",
    "info@greenimportsol.com",
    "administracion@greenimportsol.com",
    "administracion2@greenimportsol.com",
    "almacen@greenimportsol.com",
    "almacen2@greenimportsol.com",
  ]);

  const ADMIN_FACTURAS_Y_LOGISTICA = new Set([
    "majo_test@gmail.com",
    "administracion@greenimportsol.com",
    "administracion2@greenimportsol.com",
  ]);

  const LOGISTICA_Y_ALMACEN = new Set([
    "logistica@greenimportsol.com",
    "almacen3@greenimportsol.com",
    "almacen4@greenimportsol.com",
  ]);

  const ALMACEN_LIMITADO = new Set([
    // "almacen3@greenimportsol.com",
  ]);

  // Build scopes as route prefixes (use base path for dynamic routes)
  const SCOPES = {
    FULL: "ALL", // special flag meaning all admin routes
    ADMIN_FACTURAS_Y_LOGISTICA: [
      "/quotes",
      "/toPack",
      "/packDetails",           // prefix matches /packDetails/:id
      "/manageDelivery",
      "/deliverReady",
      "/deliveryDetails",
      "/delivered",
      "/deliveredSummary",      // prefix matches /deliveredSummary/:orderId
    ],
    LOGISTICA_Y_ALMACEN: [
      "/toPack",
      "/packDetails",
      "/manageDelivery",
      "/deliverReady",
      "/deliveryDetails",
      "/delivered",
      "/deliveredSummary",
    ],
    ALMACEN_LIMITADO: [
      "/toPack",
      "/packDetails",
    ],
  };
  // -------------------------------------------------

  // PASSWORD EYE (ref-based)
  const passwordRef = useRef(null);
  function toggleEye() {
    const el = passwordRef.current;
    if (!el) return;
    el.type = el.type === "password" ? "text" : "password";
  }

  function handleInput(e) {
    setUserCreds((p) => ({ ...p, [e.target.name]: e.target.value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();

    try {
      localStorage.setItem("userLoginCreds", JSON.stringify(userCreds));

      const resp = await fetch(`${API}/login`, {
        method: "POST",
        body: JSON.stringify(userCreds),
        headers: { "Content-Type": "application/json" },
      });

      if (resp.status === 404) {
        setMessage({ type: "error", text: "El usuario no se encontró" });
      } else if (resp.status === 403) {
        setMessage({ type: "error", text: "Contraseña incorrecta" });
      }
      setTimeout(() => setMessage({ type: "invisible-msg", text: "Exit" }), 5000);

      const data = await resp.json();

      if (data?.token !== undefined) {
        // persist auth + email
        if (localStorage.getItem("gis-push-device") && JSON.parse(localStorage.getItem("gis-user") || "null")?.correo !== data.correo) {
          try { await disconnectPush(); } catch { /* old session may have expired */ }
        }
        localStorage.setItem("gis-user", JSON.stringify(data));
        localStorage.setItem("userEmail", userCreds.correo);
        loggedData.setLoggedUser?.(data);

        // Derive admin + scope
        const email = String(userCreds.correo || "").trim().toLowerCase();
        const apiSaysAdmin =
          data?.isAdmin === true ||
          data?.role === "admin" ||
          data?.user?.role === "admin";

        let isAdmin = false;
        let adminScope = [];

        if (apiSaysAdmin || FULL_ACCESS.has(email) || ADMIN_FACTURAS_Y_LOGISTICA.has(email) || LOGISTICA_Y_ALMACEN.has(email) || ALMACEN_LIMITADO.has(email)) {
          isAdmin = true;

          if (FULL_ACCESS.has(email)) {
            adminScope = SCOPES.FULL; // "ALL"
          } else if (ADMIN_FACTURAS_Y_LOGISTICA.has(email)) {
            adminScope = SCOPES.ADMIN_FACTURAS_Y_LOGISTICA;
          } else if (LOGISTICA_Y_ALMACEN.has(email)) {
            adminScope = SCOPES.LOGISTICA_Y_ALMACEN;
          } else if (ALMACEN_LIMITADO.has(email)) {
            adminScope = SCOPES.ALMACEN_LIMITADO;
          } else if (apiSaysAdmin) {
            // If API says admin but not in any list, default to FULL
            adminScope = SCOPES.FULL;
          }
        }

        localStorage.setItem("isAdmin", isAdmin ? "true" : "false");
        localStorage.setItem("adminScope", JSON.stringify(adminScope));

        // Redirect
        if (isAdmin) {
          navigate("/adminHome");
        } else {
          navigate("/userHome");
        }
      }
    } catch (err) {
      console.error(err);
      setMessage({ type: "error", text: "Ocurrió un error de red. Intenta de nuevo." });
      setTimeout(() => setMessage({ type: "invisible-msg", text: "Exit" }), 5000);
    }
  }

  return (
    <body className="app-shell body-BG-Gradient">
      <form onSubmit={handleSubmit}>
        <div className="app-header loginLogo-ParentDiv">
          <img className="signup-GISLogo" src={Logo} alt="Home Icon" width="230" height="70" />
          <label className="welcome-Label">Where passion<br/>meets nature</label>
        </div>

        <div>
          <input
            className="returningUser-Input"
            required
            type="email"
            onChange={handleInput}
            placeholder="Correo electrónico"
            name="correo"
            value={userCreds.correo}
          />
        </div>

        <div>
          <div>
            <input
              className="returningUser-Input"
              minLength={5}
              type="password"
              id="password"
              ref={passwordRef}
              required
              onChange={handleInput}
              placeholder="Contraseña"
              name="contrasena"
              value={userCreds.contrasena}
            />
            <FontAwesomeIcon className="icon" onClick={toggleEye} icon={faEye} />
          </div>
        </div>


        <p className="forgotPassword-Subnote">
          ¿Olvidaste tu contraseña?{" "}
          <Link to="/restorePassword" className="login-SubLink">Da click aquí</Link>
        </p>
        <p className="login-Subnote">
          ¿Aún no te registras?{" "}
          <Link to="/newSignup" className="login-SubLink">Crea una cuenta</Link>
        </p>

        <button className="returningUser-GeneralLoginButton" type="submit">
          Ingresar
        </button>

        <label className="login-Slogan">Bienvenido<br/> a casa</label>

        <div className="popUp-Message">
          <p className={message.type}>{message.text}</p>
        </div>

        <img className="og-signup-VeggieBasket" src={Basket} alt="Home Icon" width="400" height="250" />
      </form>
              <div className="app-footer footerMenuDiv">
                <div className="footerHolder">
                </div>
            </div>
    </body>
  );
}




// ----> LAST FUNCTIONAL NOV28/26 @ 07:17 <----



// import { useState, useContext, useRef } from "react";
// import { Link, useNavigate } from "react-router-dom";

// import { UserContext } from "../contexts/UserContext";

// import { faEye } from "@fortawesome/free-solid-svg-icons";
// import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

// import Logo from "/src/assets/images/GIS_Logo.png";
// import Basket from "/src/assets/images/BG-veggieBasket.png";
// import { API } from "/src/lib/api";

// export default function GeneralLogin() {
//   const loggedData = useContext(UserContext);
//   const navigate = useNavigate();

//   const [userCreds, setUserCreds] = useState({ correo: "", contrasena: "" });
//   const [message, setMessage] = useState({ type: "invisible-msg", text: "Exit" });

//   // ---------- ADMIN EMAIL GROUPS & SCOPES ----------
//   const FULL_ACCESS = new Set([
//     "majo_test@gmail.com",
//     "ventas@greenimportsol.com",
//     "info@greenimportsol.com",
//     "administracion@greenimportsol.com",
//     "administracion2@greenimportsol.com",
//     "almacen@greenimportsol.com",
//     "almacen2@greenimportsol.com",
//   ]);

//   const ADMIN_FACTURAS_Y_LOGISTICA = new Set([
//     "majo_test@gmail.com",
//     "administracion@greenimportsol.com",
//     "administracion2@greenimportsol.com",
//   ]);

//   const LOGISTICA_Y_ALMACEN = new Set([
//     "logistica@greenimportsol.com",
//     "almacen3@greenimportsol.com",
//     "almacen4@greenimportsol.com",
//   ]);

//   const ALMACEN_LIMITADO = new Set([
//     // "almacen3@greenimportsol.com",
//   ]);

//   // Build scopes as route prefixes (use base path for dynamic routes)
//   const SCOPES = {
//     FULL: "ALL", // special flag meaning all admin routes
//     ADMIN_FACTURAS_Y_LOGISTICA: [
//       "/quotes",
//       "/toPack",
//       "/packDetails",           // prefix matches /packDetails/:id
//       "/manageDelivery",
//       "/deliverReady",
//       "/deliveryDetails",
//       "/delivered",
//       "/deliveredSummary",      // prefix matches /deliveredSummary/:orderId
//     ],
//     LOGISTICA_Y_ALMACEN: [
//       "/toPack",
//       "/packDetails",
//       "/manageDelivery",
//       "/deliverReady",
//       "/deliveryDetails",
//       "/delivered",
//       "/deliveredSummary",
//     ],
//     ALMACEN_LIMITADO: [
//       "/toPack",
//       "/packDetails",
//     ],
//   };
//   // -------------------------------------------------

//   // PASSWORD EYE (ref-based)
//   const passwordRef = useRef(null);
//   function toggleEye() {
//     const el = passwordRef.current;
//     if (!el) return;
//     el.type = el.type === "password" ? "text" : "password";
//   }

//   function handleInput(e) {
//     setUserCreds((p) => ({ ...p, [e.target.name]: e.target.value }));
//   }

//   async function handleSubmit(e) {
//     e.preventDefault();

//     try {
//       localStorage.setItem("userLoginCreds", JSON.stringify(userCreds));

//       const resp = await fetch(`${API}/login`, {
//         method: "POST",
//         body: JSON.stringify(userCreds),
//         headers: { "Content-Type": "application/json" },
//       });

//       if (resp.status === 404) {
//         setMessage({ type: "error", text: "El usuario no se encontró" });
//       } else if (resp.status === 403) {
//         setMessage({ type: "error", text: "Contraseña incorrecta" });
//       }
//       setTimeout(() => setMessage({ type: "invisible-msg", text: "Exit" }), 5000);

//       const data = await resp.json();

//       if (data?.token !== undefined) {
//         // persist auth + email
//         localStorage.setItem("gis-user", JSON.stringify(data));
//         localStorage.setItem("userEmail", userCreds.correo);
//         loggedData.setLoggedUser?.(data);

//         // Derive admin + scope
//         const email = String(userCreds.correo || "").trim().toLowerCase();
//         const apiSaysAdmin =
//           data?.isAdmin === true ||
//           data?.role === "admin" ||
//           data?.user?.role === "admin";

//         let isAdmin = false;
//         let adminScope = [];

//         if (apiSaysAdmin || FULL_ACCESS.has(email) || ADMIN_FACTURAS_Y_LOGISTICA.has(email) || LOGISTICA_Y_ALMACEN.has(email) || ALMACEN_LIMITADO.has(email)) {
//           isAdmin = true;

//           if (FULL_ACCESS.has(email)) {
//             adminScope = SCOPES.FULL; // "ALL"
//           } else if (ADMIN_FACTURAS_Y_LOGISTICA.has(email)) {
//             adminScope = SCOPES.ADMIN_FACTURAS_Y_LOGISTICA;
//           } else if (LOGISTICA_Y_ALMACEN.has(email)) {
//             adminScope = SCOPES.LOGISTICA_Y_ALMACEN;
//           } else if (ALMACEN_LIMITADO.has(email)) {
//             adminScope = SCOPES.ALMACEN_LIMITADO;
//           } else if (apiSaysAdmin) {
//             // If API says admin but not in any list, default to FULL
//             adminScope = SCOPES.FULL;
//           }
//         }

//         localStorage.setItem("isAdmin", isAdmin ? "true" : "false");
//         localStorage.setItem("adminScope", JSON.stringify(adminScope));

//         // Redirect
//         if (isAdmin) {
//           navigate("/adminHome");
//         } else {
//           navigate("/userHome");
//         }
//       }
//     } catch (err) {
//       console.error(err);
//       setMessage({ type: "error", text: "Ocurrió un error de red. Intenta de nuevo." });
//       setTimeout(() => setMessage({ type: "invisible-msg", text: "Exit" }), 5000);
//     }
//   }

//   return (
//     <body className="app-shell body-BG-Gradient">
//       <form onSubmit={handleSubmit}>
//         <div className="app-header loginLogo-ParentDiv">
//           <img className="signup-GISLogo" src={Logo} alt="Home Icon" width="230" height="70" />
//           <label className="welcome-Label">Where passion<br/>meets nature</label>
//         </div>

//         <div>
//           <input
//             className="returningUser-Input"
//             required
//             type="email"
//             onChange={handleInput}
//             placeholder="Correo electrónico"
//             name="correo"
//             value={userCreds.correo}
//           />
//         </div>

//         <div>
//           <div>
//             <input
//               className="returningUser-Input"
//               minLength={5}
//               type="password"
//               id="password"
//               ref={passwordRef}
//               required
//               onChange={handleInput}
//               placeholder="Contraseña"
//               name="contrasena"
//               value={userCreds.contrasena}
//             />
//             <FontAwesomeIcon className="icon" onClick={toggleEye} icon={faEye} />
//           </div>
//         </div>


//         <p className="forgotPassword-Subnote">
//           ¿Olvidaste tu contraseña?{" "}
//           <Link to="/restorePassword" className="login-SubLink">Da click aquí</Link>
//         </p>
//         <p className="login-Subnote">
//           ¿Aún no te registras?{" "}
//           <Link to="/newSignup" className="login-SubLink">Crea una cuenta</Link>
//         </p>

//         <button className="returningUser-GeneralLoginButton" type="submit">
//           Ingresar
//         </button>

//         {/* <p className="login-Subnote">
//           ¿Aún no te registras?{" "}
//           <Link to="/newSignup" className="login-SubLink">Crea una cuenta</Link>
//         </p> */}

//         <label className="login-Slogan">Bienvenido<br/> a casa</label>

//         <div className="popUp-Message">
//           <p className={message.type}>{message.text}</p>
//         </div>

//         <img className="og-signup-VeggieBasket" src={Basket} alt="Home Icon" width="400" height="250" />
//       </form>
//               {/* FOOTER MENU */}
//               <div className="app-footer footerMenuDiv">
//                 <div className="footerHolder">
//                 </div>
//             </div>
//             {/* FOOTER MENU END */}
//     </body>
//   );
// }

