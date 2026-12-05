

import Papa from 'papaparse';
import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { faHouse, faUser, faCartShopping } from "@fortawesome/free-solid-svg-icons"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"

import Logo from "/src/assets/images/GIS_Logo.png";
import PlantIcon from "/src/assets/images/Icon_Plant.png"

export default function ProductDetails() {
  const { state } = useLocation();
  const product = state?.product;
  const navigate = useNavigate();

  const [related, setRelated] = useState([]);
  const [relatedError, setRelatedError] = useState(false);
  useEffect(() => {
    let active = true;
    setRelated([]); setRelatedError(false);
    const base = "https://docs.google.com/spreadsheets/d/e/2PACX-1vQJ3DHshfkMqlCrOlbh8DT_KYbLopkDOt5l4pdBldFqBgzuxGj0LMkaLxPpqevV7s6sUjk1Ock7d-M8/pub?single=true&output=csv&gid=";
    const load = async gid => { const response = await fetch(base+gid); if (!response.ok) throw Error('CSV'); return Papa.parse(await response.text(), {header:true,skipEmptyLines:true,transformHeader:h=>h.trim()}).data; };
    const norm = x => String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase().replace(/\s+/g,' ');
    Promise.all([load(1828731305),load(21868348)]).then(([pairs,products])=>{
      const names = pairs.filter(r=>norm(r.PRODUCTO)===norm(product?.NOMBRE_PRODUCTO)).flatMap(r=>String(r.COMBINACION_PRODUCTOS||'').split(/[,;\n|]+/)).map(norm);
      const seen = new Set();
      const matches = products.filter(r=>{const key=norm(r.NOMBRE_PRODUCTO); if(!key||!names.includes(key)||seen.has(key)||key===norm(product?.NOMBRE_PRODUCTO)) return false; seen.add(key); return true;});
      if(active) setRelated(matches);
    }).catch(()=>{if(active)setRelatedError(true);});
    return ()=>{active=false;};
  }, [product?.NOMBRE_PRODUCTO]);

    function goHomeLogo(){
    console.log("Return home clicked")
    navigate("/userHome")
    }

    function goToHome() {
        console.log("Go to home")
        navigate("/userHome")
    }

    function goToNewOrder() {
        console.log("Go to new order")
        navigate("/newOrder")
    }

    function goToMyProfile() {
        console.log("Go to my profile")
        navigate("/userProfile")
    }


  
  console.log(product)

// here
const [prodImgActive, setProdImgActive] = useState(false);

function prodImgBtnClicked() {
    setProdImgActive(true)
}

  if (!product) return <p>No hay datos del producto.</p>;
  return (
    <body className="app-shell body-BG-Gradient">

        {/* LOGOS DIV */}
        <div className="app-header loginLogo-ParentDiv">
            <img className="secondaryPages-GISLogo" src={Logo} alt="Home Icon" width="180" height="55" onClick={goHomeLogo}/>
        </div>
        {/* LOGOS END*/}

        <div className="app-main">
        <button className="returnCat-Btn" onClick={() => navigate(-1)}>← Regresar</button>

        <div className='productDets-Div' style={{ padding: 20 }}>
            <div className="images-Details" style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
                {product.IMAGE_URL && product.IMAGE_PRODUCT ? (
                    <>
                    <img
                        src={product.IMAGE_URL}
                        alt={product.NOMBRE_PRODUCTO}
                        style={{ width: '50%', height: 150, objectFit: 'contain', borderRadius: 8, marginBottom: 10 }}
                    />
                    <img
                        src={product.IMAGE_PRODUCT}
                        alt={product.NOMBRE_PRODUCTO}
                        style={{ width: '50%', height: 150, objectFit: 'contain', borderRadius: 8, marginBottom: 10 }}
                    />
                    </>
                ) : (
                    <>
                    {(product.IMAGE_URL || product.IMAGE_PRODUCT) && (
                        <img
                        src={product.IMAGE_URL || product.IMAGE_PRODUCT}
                        alt={product.NOMBRE_PRODUCTO}
                        style={{ width: '100%', height: 150, objectFit: 'contain', borderRadius: 8, marginBottom: 10 }}
                        />
                    )}
                    </>
                )}
            </div>

            <h2 className="productName-Details">{product.NOMBRE_PRODUCTO}</h2>
            <h3 className="productDescription-Details">{String(product.DESCRIPCION || "").replace(/\^([+-]?\d+)/g, (_, exponent) => [...exponent].map(ch => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(ch)] ?? (ch === "-" ? "⁻" : "⁺")).join(""))}</h3>

            <p className="productCat-Details"> SKU: {product.SKU_PRODUCTO}</p>
            <p className="productCat-Details"> Categoría: {product.CATEGORIA}</p>
            <p className="productCat-Details"> Subcategoría: {product.SUBCATEGORIA}</p>

            <p className="productWeight-Details">{product.PESO_PRODUCTO} {product.UNIDAD_MEDICION}</p>
            <p className="productPresentation-Details">{product.PRESENTACION}</p>


            <div>
                <img className="secondaryPages-GISLogo" src={PlantIcon} alt="Home Icon" width="30" height="30"/>
                <p className='productBenefits-Details'>{product.DESCRIPCION_CIENTIFICA}</p>
            </div>

            <div>
                <img className="secondaryPages-GISLogo" src="./src/assets/images/Icon_Molecule.png" alt="Home Icon" width="30" height="30"/>
                <p className='productBenefits-Details'>{product.DESCRIPCION_HUMANA}</p>
            </div>

            {/* {product.DESCRIPCION_HUMANA && <p className="productBenefits-Details">{product.DESCRIPCION_HUMANA}</p>} */}
            {(related.length > 0 || relatedError) && <section style={{marginTop:24,borderTop:'1px solid #ddd',paddingTop:16}}>
              <h3 className="productName-Details">Productos complementarios</h3>
              {relatedError && <p>No se pudieron cargar las combinaciones.</p>}
              {related.map(r=><button type="button" key={r.NOMBRE_PRODUCTO} onClick={()=>{navigate('/product',{state:{product:r}});window.scrollTo(0,0);}} style={{display:'block',border:0,background:'transparent',color:'#0B9444',textDecoration:'underline',padding:'10px 0',textAlign:'left',cursor:'pointer'}}>{r.NOMBRE_PRODUCTO}</button>)}
            </section>}
        </div>
        </div>

        {/* FOOTER MENU */}
        <div className="app-footer footerMenuDiv">
            <div className="footerHolder">
                {/* HOME FOOTER DIV */}
                <div className="footerIcon-NameDiv" onClick={goToHome}>
                    <FontAwesomeIcon icon={faHouse} className="footerIcons"/>
                    <label className="footerIcon-Name">PRINCIPAL</label>
                </div>

                {/* USER FOOTER DIV */}
                <div className="footerIcon-NameDiv" onClick={goToMyProfile}>
                    <FontAwesomeIcon icon={faUser} className="footerIcons"/>
                    <label className="footerIcon-Name">MI PERFIL</label>
                </div>

                {/* SETTINGS FOOTER DIV */}
                <div className="footerIcon-NameDiv" onClick={goToNewOrder}>
                    <FontAwesomeIcon icon={faCartShopping} className="footerIcons"/>
                    <label className="footerIcon-Name">ORDENA</label>
                </div>
            </div>
        </div>
        {/* FOOTER MENU END */}
    </body>
  );
};






// ----> LAST FUNCTIONAL DEC04/26 @ 16:51 <----




// import React, { useState } from 'react';
// import { useLocation, useNavigate } from 'react-router-dom';

// import { faHouse, faUser, faCartShopping } from "@fortawesome/free-solid-svg-icons"
// import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"

// import Logo from "/src/assets/images/GIS_Logo.png";
// import PlantIcon from "/src/assets/images/Icon_Plant.png"

// export default function ProductDetails() {
//   const { state } = useLocation();
//   const product = state?.product;
//   const navigate = useNavigate();

//     function goHomeLogo(){
//     console.log("Return home clicked")
//     navigate("/userHome")
//     }

//     function goToHome() {
//         console.log("Go to home")
//         navigate("/userHome")
//     }

//     function goToNewOrder() {
//         console.log("Go to new order")
//         navigate("/newOrder")
//     }

//     function goToMyProfile() {
//         console.log("Go to my profile")
//         navigate("/userProfile")
//     }

//   if (!product) return <p>No hay datos del producto.</p>;
  
//   console.log(product)

// // here
// const [prodImgActive, setProdImgActive] = useState(false);

// function prodImgBtnClicked() {
//     setProdImgActive(true)
// }

//   return (
//     <body className="app-shell body-BG-Gradient">

//         {/* LOGOS DIV */}
//         <div className="app-header loginLogo-ParentDiv">
//             <img className="secondaryPages-GISLogo" src={Logo} alt="Home Icon" width="180" height="55" onClick={goHomeLogo}/>
//         </div>
//         {/* LOGOS END*/}

//         <div className="app-main">
//         <button className="returnCat-Btn" onClick={() => navigate(-1)}>← Regresar</button>

//         <div className='productDets-Div' style={{ padding: 20 }}>
//             <div className="images-Details" style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
//                 {product.IMAGE_URL && product.IMAGE_PRODUCT ? (
//                     <>
//                     <img
//                         src={product.IMAGE_URL}
//                         alt={product.NOMBRE_PRODUCTO}
//                         style={{ width: '50%', height: 150, objectFit: 'contain', borderRadius: 8, marginBottom: 10 }}
//                     />
//                     <img
//                         src={product.IMAGE_PRODUCT}
//                         alt={product.NOMBRE_PRODUCTO}
//                         style={{ width: '50%', height: 150, objectFit: 'contain', borderRadius: 8, marginBottom: 10 }}
//                     />
//                     </>
//                 ) : (
//                     <>
//                     {(product.IMAGE_URL || product.IMAGE_PRODUCT) && (
//                         <img
//                         src={product.IMAGE_URL || product.IMAGE_PRODUCT}
//                         alt={product.NOMBRE_PRODUCTO}
//                         style={{ width: '100%', height: 150, objectFit: 'contain', borderRadius: 8, marginBottom: 10 }}
//                         />
//                     )}
//                     </>
//                 )}
//             </div>

//             <h2 className="productName-Details">{product.NOMBRE_PRODUCTO}</h2>
//             <h3 className="productDescription-Details">{String(product.DESCRIPCION || "").replace(/\^([+-]?\d+)/g, (_, exponent) => [...exponent].map(ch => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(ch)] ?? (ch === "-" ? "⁻" : "⁺")).join(""))}</h3>

//             <p className="productCat-Details"> SKU: {product.SKU_PRODUCTO}</p>
//             <p className="productCat-Details"> Categoría: {product.CATEGORIA}</p>
//             <p className="productCat-Details"> Subcategoría: {product.SUBCATEGORIA}</p>

//             <p className="productWeight-Details">{product.PESO_PRODUCTO} {product.UNIDAD_MEDICION}</p>
//             <p className="productPresentation-Details">{product.PRESENTACION}</p>


//             <div>
//                 <img className="secondaryPages-GISLogo" src={PlantIcon} alt="Home Icon" width="30" height="30"/>
//                 <p className='productBenefits-Details'>{product.DESCRIPCION_CIENTIFICA}</p>
//             </div>

//             {/* AUG12: CURRENTLY IN STANDBY! */}
//             <div>
//                 <img className="secondaryPages-GISLogo" src="./src/assets/images/Icon_Molecule.png" alt="Home Icon" width="30" height="30"/>
//                 <p className='productBenefits-Details'>{product.DESCRIPCION_HUMANA}</p>
//             </div>
//             {/* AUG12: CURRENTLY IN STANDBY! */}
//         </div>
//         </div>

//         {/* FOOTER MENU */}
//         <div className="app-footer footerMenuDiv">
//             <div className="footerHolder">
//                 {/* HOME FOOTER DIV */}
//                 <div className="footerIcon-NameDiv" onClick={goToHome}>
//                     <FontAwesomeIcon icon={faHouse} className="footerIcons"/>
//                     <label className="footerIcon-Name">PRINCIPAL</label>
//                 </div>

//                 {/* USER FOOTER DIV */}
//                 <div className="footerIcon-NameDiv" onClick={goToMyProfile}>
//                     <FontAwesomeIcon icon={faUser} className="footerIcons"/>
//                     <label className="footerIcon-Name">MI PERFIL</label>
//                 </div>

//                 {/* SETTINGS FOOTER DIV */}
//                 <div className="footerIcon-NameDiv" onClick={goToNewOrder}>
//                     <FontAwesomeIcon icon={faCartShopping} className="footerIcons"/>
//                     <label className="footerIcon-Name">ORDENA</label>
//                 </div>
//             </div>
//         </div>
//         {/* FOOTER MENU END */}
//     </body>
//   );
// };





// ----> LAST FUNCTIONAL NOV29/26 @ 18:01 <----





// import React, { useState } from 'react';
// import { useLocation, useNavigate } from 'react-router-dom';

// import { faHouse, faUser, faCartShopping } from "@fortawesome/free-solid-svg-icons"
// import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"

// import Logo from "/src/assets/images/GIS_Logo.png";
// import PlantIcon from "/src/assets/images/Icon_Plant.png"

// export default function ProductDetails() {
//   const { state } = useLocation();
//   const product = state?.product;
//   const navigate = useNavigate();

//     function goHomeLogo(){
//     console.log("Return home clicked")
//     navigate("/userHome")
//     }

//     function goToHome() {
//         console.log("Go to home")
//         navigate("/userHome")
//     }

//     function goToNewOrder() {
//         console.log("Go to new order")
//         navigate("/newOrder")
//     }

//     function goToMyProfile() {
//         console.log("Go to my profile")
//         navigate("/userProfile")
//     }

//   if (!product) return <p>No hay datos del producto.</p>;
  
//   console.log(product)

// // here
// const [prodImgActive, setProdImgActive] = useState(false);

// function prodImgBtnClicked() {
//     setProdImgActive(true)
// }

//   return (
//     <body className="app-shell body-BG-Gradient">

//         {/* LOGOS DIV */}
//         <div className="app-header loginLogo-ParentDiv">
//             <img className="secondaryPages-GISLogo" src={Logo} alt="Home Icon" width="180" height="55" onClick={goHomeLogo}/>
//         </div>
//         {/* LOGOS END*/}

//         <div className="app-main">
//         <button className="returnCat-Btn" onClick={() => navigate(-1)}>← Regresar</button>

//         <div className='productDets-Div' style={{ padding: 20 }}>
//             <div className="images-Details" style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
//                 {product.IMAGE_URL && product.IMAGE_PRODUCT ? (
//                     <>
//                     <img
//                         src={product.IMAGE_URL}
//                         alt={product.NOMBRE_PRODUCTO}
//                         style={{ width: '50%', height: 150, objectFit: 'contain', borderRadius: 8, marginBottom: 10 }}
//                     />
//                     <img
//                         src={product.IMAGE_PRODUCT}
//                         alt={product.NOMBRE_PRODUCTO}
//                         style={{ width: '50%', height: 150, objectFit: 'contain', borderRadius: 8, marginBottom: 10 }}
//                     />
//                     </>
//                 ) : (
//                     <>
//                     {(product.IMAGE_URL || product.IMAGE_PRODUCT) && (
//                         <img
//                         src={product.IMAGE_URL || product.IMAGE_PRODUCT}
//                         alt={product.NOMBRE_PRODUCTO}
//                         style={{ width: '100%', height: 150, objectFit: 'contain', borderRadius: 8, marginBottom: 10 }}
//                         />
//                     )}
//                     </>
//                 )}
//             </div>

//             <h2 className="productName-Details">{product.NOMBRE_PRODUCTO}</h2>
//             <h3 className="productDescription-Details">{product.DESCRIPCION}</h3>

//             <p className="productCat-Details"> SKU: {product.SKU_PRODUCTO}</p>
//             <p className="productCat-Details"> Categoría: {product.CATEGORIA}</p>
//             <p className="productCat-Details"> Subcategoría: {product.SUBCATEGORIA}</p>

//             <p className="productWeight-Details">{product.PESO_PRODUCTO} {product.UNIDAD_MEDICION}</p>
//             <p className="productPresentation-Details">{product.PRESENTACION}</p>


//             <div>
//                 <img className="secondaryPages-GISLogo" src={PlantIcon} alt="Home Icon" width="30" height="30"/>
//                 <p className='productBenefits-Details'>{product.DESCRIPCION_CIENTIFICA}</p>
//             </div>

//             {/* AUG12: CURRENTLY IN STANDBY! */}
//             {/* <div>
//                 <img className="secondaryPages-GISLogo" src="./src/assets/images/Icon_Molecule.png" alt="Home Icon" width="30" height="30"/>
//                 <p className='productBenefits-Details'>{product.DESCRIPCION_HUMANA}</p>
//             </div> */}
//             {/* AUG12: CURRENTLY IN STANDBY! */}
//         </div>
//         </div>

//         {/* FOOTER MENU */}
//         <div className="app-footer footerMenuDiv">
//             <div className="footerHolder">
//                 {/* HOME FOOTER DIV */}
//                 <div className="footerIcon-NameDiv" onClick={goToHome}>
//                     <FontAwesomeIcon icon={faHouse} className="footerIcons"/>
//                     <label className="footerIcon-Name">PRINCIPAL</label>
//                 </div>

//                 {/* USER FOOTER DIV */}
//                 <div className="footerIcon-NameDiv" onClick={goToMyProfile}>
//                     <FontAwesomeIcon icon={faUser} className="footerIcons"/>
//                     <label className="footerIcon-Name">MI PERFIL</label>
//                 </div>

//                 {/* SETTINGS FOOTER DIV */}
//                 <div className="footerIcon-NameDiv" onClick={goToNewOrder}>
//                     <FontAwesomeIcon icon={faCartShopping} className="footerIcons"/>
//                     <label className="footerIcon-Name">ORDENA</label>
//                 </div>
//             </div>
//         </div>
//         {/* FOOTER MENU END */}
//     </body>
//   );
// };
