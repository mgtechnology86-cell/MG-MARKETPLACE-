"use strict";
/* ================= CONFIG ================= */
var LOGO="logo.png";
var BRAND={name:"MG MARKETPLACE",slogan:"BUY • SELL • FIND JOBS • GROW TOGETHER",phone:"0539512387",email:"Mgcowbell@gmail.com",owner:"Mgcowbell",tech:"MGTECH"};
/* Public Supabase connection (the anon key is public by design; security is enforced by Row Level Security in the database) */
var SB={url:"https://atkcwrpahocdnofuueyw.supabase.co",key:"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF0a2N3cnBhaG9jZG5vZnV1ZXl3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwOTcwNzAsImV4cCI6MjExMjY3MzA3MH0.ss0UeX3NSvIzWGGuqi1gUUILDMssnHr_0i0vCrAHhdA"};
var GH=["Accra","Tema","Kumasi","Takoradi","Cape Coast","Tamale","Sunyani","Ho","Koforidua","Bolgatanga","Wa","Techiman","Obuasi","Kasoa","Madina","Spintex"];
var JOBTYPES=["Full Time","Part Time","Remote","Contract","Internship","Freelance"];
var DEFCATS={product:["Electronics","Fashion","Home","Phones & Tablets","Vehicles","Property","Beauty","Services","Other"],job:["Sales","Office & Admin","IT & Tech","Driver & Delivery","Hospitality","Education","Health","Other"]};
var APK={url:"MG-MARKETPLACE.apk",size:"8 MB"};

/* ================= STORAGE / SESSION ================= */
var mem={};
var store={
  get:function(k,d){try{var v=localStorage.getItem(k);return v===null?(k in mem?mem[k]:d):JSON.parse(v)}catch(e){return k in mem?mem[k]:d}},
  set:function(k,v){mem[k]=v;try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){return false}},
  del:function(k){delete mem[k];try{localStorage.removeItem(k)}catch(e){}},
  sget:function(k){try{return sessionStorage.getItem(k)}catch(e){return mem["s_"+k]||null}},
  sset:function(k,v){try{sessionStorage.setItem(k,v)}catch(e){mem["s_"+k]=v}}
};
var sess=function(){return store.get("mgm_sess",null)};
var clearSess=function(){store.del("mgm_sess")};
var isAdmin=function(){var s=sess();return!!(s&&s.admin)};
function saveSess(j,admin){var s={token:j.access_token,refresh:j.refresh_token,exp:Date.now()+(j.expires_in||3600)*1000,uid:j.user&&j.user.id,email:j.user&&j.user.email,admin:!!admin};store.set("mgm_sess",s);return s}

/* ================= SUPABASE (plain REST, no libraries, works offline-packaged and in Android WebView) ================= */
var refreshing=null;
function doRefresh(){
  var s=sess();if(!s||!s.refresh)return Promise.reject(new Error("no session"));if(refreshing)return refreshing;
  refreshing=fetch(SB.url+"/auth/v1/token?grant_type=refresh_token",{method:"POST",headers:{apikey:SB.key,"Content-Type":"application/json"},body:JSON.stringify({refresh_token:s.refresh})})
    .then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error("expired");if(!j.user)j.user={id:s.uid,email:s.email};saveSess(j,s.admin)})})
    .catch(function(e){clearSess();throw e})
    .then(function(v){refreshing=null;return v},function(e){refreshing=null;throw e});
  return refreshing;
}
async function api(path,o,retried){
  o=o||{};var s=sess();
  if(s&&s.exp-Date.now()<60000){try{await doRefresh();s=sess()}catch(e){s=null}}
  var h=Object.assign({apikey:SB.key,Authorization:"Bearer "+(s?s.token:SB.key)},o.headers||{});
  var r;try{r=await fetch(SB.url+path,{method:o.method||"GET",headers:h,body:o.body})}catch(e){throw new Error("NETWORK")}
  if(r.status===401&&s&&!retried){try{await doRefresh();return api(path,o,true)}catch(e){}}
  var txt=await r.text(),j=null;try{j=txt?JSON.parse(txt):null}catch(e){}
  if(!r.ok){var er=new Error((j&&(j.message||j.msg||j.error_description||j.error))||("Request failed ("+r.status+")"));er.status=r.status;er.code=j&&j.code;throw er}
  return j;
}
var errMsg=function(e){return e&&e.message==="NETWORK"?"No internet connection. Check your network and try again.":(e&&e.message)||"Something went wrong."};
var JSONH={"Content-Type":"application/json"};
async function signIn(email,pw){
  var r;try{r=await fetch(SB.url+"/auth/v1/token?grant_type=password",{method:"POST",headers:{apikey:SB.key,"Content-Type":"application/json"},body:JSON.stringify({email:email,password:pw})})}catch(e){throw new Error("No internet connection. Try again.")}
  var j=await r.json().catch(function(){return{}});
  if(!r.ok||!j.access_token)throw new Error("Invalid email or password.");
  saveSess(j,false);
  var rows=[];try{rows=await api("/rest/v1/admin_roles?select=user_id&user_id=eq."+j.user.id)}catch(e){}
  if(!rows||!rows.length){await signOut();throw new Error("ACCESS DENIED. You are not authorised to access this dashboard.")}
  saveSess(j,true);
}
async function signOut(){var s=sess();clearSess();CACHE.adm=null;if(s){try{await fetch(SB.url+"/auth/v1/logout",{method:"POST",headers:{apikey:SB.key,Authorization:"Bearer "+s.token}})}catch(e){}}}

/* ================= DATA ================= */
var CACHE={pub:null,adm:null,cats:null,catsRaw:[]};
function norm(r){return{id:r.id,kind:r.kind,title:r.title,company:r.company||"",description:r.description,price:r.price===null||r.price===undefined?null:Number(r.price),location:r.location,category:r.category,type:r.type||"",phone:r.phone,images:r.images||[],status:r.status,featured:!!r.featured,rejectionReason:r.rejection_reason||"",createdAt:r.created_at}}
async function loadPub(){var rows=await api("/rest/v1/listings?select=*&status=eq.approved&order=featured.desc,created_at.desc&limit=1000");CACHE.pub=rows.map(norm);return CACHE.pub}
async function loadAdm(){var rows=await api("/rest/v1/listings?select=*&order=created_at.desc&limit=1000");CACHE.adm=rows.map(norm);return CACHE.adm}
async function loadCats(force){
  if(CACHE.cats&&!force)return CACHE.cats;
  try{var rows=await api("/rest/v1/categories?select=id,kind,name&order=sort_order.asc,name.asc"),c={product:[],job:[]};rows.forEach(function(x){if(c[x.kind])c[x.kind].push(x.name)});CACHE.catsRaw=rows;CACHE.cats=c;return c}
  catch(e){return CACHE.cats||DEFCATS}
}
async function fetchOne(id){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return null;
  var rows=await api("/rest/v1/listings?select=*&id=eq."+id);return rows&&rows[0]?norm(rows[0]):null;
}
function uuid(){
  if(window.crypto&&crypto.randomUUID)return crypto.randomUUID();
  var b=new Uint8Array(16);if(window.crypto&&crypto.getRandomValues)crypto.getRandomValues(b);else for(var i=0;i<16;i++)b[i]=Math.random()*256|0;
  b[6]=b[6]&15|64;b[8]=b[8]&63|128;var h=Array.prototype.map.call(b,function(x){return("0"+x.toString(16)).slice(-2)}).join("");
  return h.slice(0,8)+"-"+h.slice(8,12)+"-"+h.slice(12,16)+"-"+h.slice(16,20)+"-"+h.slice(20);
}
async function uploadImage(blob){
  var id=uuid();
  await api("/storage/v1/object/listing-images/uploads/"+id+".jpg",{method:"POST",headers:{"Content-Type":"image/jpeg","x-upsert":"false","cache-control":"max-age=31536000"},body:blob});
  return SB.url+"/storage/v1/object/public/listing-images/uploads/"+id+".jpg";
}


/* ================= HELPERS ================= */
var $=function(s,r){return(r||document).querySelector(s)};
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function money(n){return n===null||n===undefined||n===""?"Contact for price":"GH₵ "+Number(n).toLocaleString("en-GH",{maximumFractionDigits:2})}
function intl(p){var d=String(p||"").replace(/\D/g,"");if(d.indexOf("00")===0)d=d.slice(2);if(d.indexOf("233")===0)return d;if(d[0]==="0")return"233"+d.slice(1);return d}
var wa=function(p,t){return"https://wa.me/"+intl(p)+"?text="+encodeURIComponent(t||"")};
var tel=function(p){return"tel:+"+intl(p)};
function ago(iso){var s=Math.max(1,Math.floor((Date.now()-new Date(iso).getTime())/1000));var t=[[31536000,"year"],[2592000,"month"],[86400,"day"],[3600,"hour"],[60,"minute"]];for(var i=0;i<t.length;i++){if(s>=t[i][0]){var v=Math.floor(s/t[i][0]);return v+" "+t[i][1]+(v>1?"s":"")+" ago"}}return"just now"}
function toast(m){var t=document.createElement("div");t.className="toast";t.textContent=m;document.body.appendChild(t);setTimeout(function(){t.remove()},2800)}

/* ================= BANNERS (visible to everyone, managed ONLY by the admin) ================= */
async function loadBanners(){try{var rows=await api("/rest/v1/banners?select=*&is_active=eq.true&order=sort_order.asc,created_at.asc");CACHE.bn=rows;return rows}catch(e){return[]}}
async function loadBannersAdm(){var rows=await api("/rest/v1/banners?select=*&order=sort_order.asc,created_at.asc");CACHE.bnAdm=rows;return rows}
var LINKS=[["","No link"],["#/products","Products page"],["#/jobs","Jobs page"],["#/post","Post an ad page"],["#/about","About page"],["#/contact","Contact page"]];

/* ================= ICONS (Lucide, inline so they work offline and inside an Android WebView) ================= */
var IC={
search:'<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
menu:'<line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>',
x:'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
phone:'<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
chat:'<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
pin:'<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
brief:'<rect width="20" height="14" x="2" y="7" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
bag:'<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
plus:'<path d="M5 12h14"/><path d="M12 5v14"/>',
check:'<path d="M20 6 9 17l-5-5"/>',
shield:'<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
chevR:'<path d="m9 18 6-6-6-6"/>',chevL:'<path d="m15 18-6-6 6-6"/>',chevD:'<path d="m6 9 6 6 6-6"/>',
arrowR:'<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
camera:'<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
star:'<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
clock:'<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
building:'<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>',
image:'<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
smartphone:'<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
laptop:'<path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/>',
tv:'<rect width="20" height="15" x="2" y="7" rx="2" ry="2"/><polyline points="17 2 12 7 7 2"/>',
shirt:'<path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/>',
sofa:'<path d="M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3"/><path d="M2 16a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z"/><path d="M4 18v2"/><path d="M20 18v2"/><path d="M12 4v9"/>',
car:'<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>',
house:'<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
sparkles:'<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
wrench:'<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
pkg:'<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
tag:'<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
code:'<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
clip:'<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
truck:'<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
utensils:'<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
cap:'<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>',
steth:'<path d="M11 2v2"/><path d="M5 2v2"/><path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/>',
trend:'<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
mail:'<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
share:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/>',
pencil:'<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
trash:'<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
eye:'<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
dash:'<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
okc:'<path d="M21.801 10A10 10 0 1 1 17 3.335"/><path d="m9 11 3 3L22 4"/>',
xc:'<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
layers:'<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
cog:'<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
download:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
filter:'<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
gift:'<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>',
alert:'<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
inbox:'<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
up:'<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',down:'<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
ext:'<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
cash:'<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
lock:'<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'
};
function ic(n,s,c){return'<svg class="ic'+(c?" "+c:"")+'" width="'+(s||18)+'" height="'+(s||18)+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(IC[n]||IC.tag)+'</svg>'}
var CATMAP=[[/phone|tablet|mobile/i,"smartphone"],[/laptop|computer|\bpc\b/i,"laptop"],[/electronic|appliance|\btv\b/i,"tv"],[/fashion|cloth|shoe|wear|apparel/i,"shirt"],[/property|real estate|house|land|rent/i,"house"],[/home|furniture|garden|kitchen/i,"sofa"],[/vehicle|\bcar|auto|motor|bike/i,"car"],[/beauty|cosmetic|salon/i,"sparkles"],[/service/i,"wrench"],[/sales|marketing/i,"trend"],[/office|admin|secretar/i,"clip"],[/\bit\b|tech|software|develop/i,"code"],[/driver|delivery|transport|logistic/i,"truck"],[/hospitality|restaurant|hotel|food|cater/i,"utensils"],[/educat|teach|school|tutor/i,"cap"],[/health|medical|nurs|pharm/i,"steth"],[/other/i,"pkg"]];
function catIcon(n){for(var i=0;i<CATMAP.length;i++)if(CATMAP[i][0].test(n||""))return CATMAP[i][1];return"tag"}

/* ================= HELPERS (UI) ================= */
var CONDS=["New","Used - Like New","Used - Good","Used - Fair"];
function condOf(l){if(!l||l.kind!=="product")return"";if(CONDS.indexOf(l.type)>-1)return l.type;var m=/^Condition:\s*(.+)\n?/.exec(l.description||"");return m&&CONDS.indexOf(m[1].trim())>-1?m[1].trim():""}
function descOf(l){var d=l.description||"";var m=/^Condition:\s*(.+)\n?/.exec(d);return m&&CONDS.indexOf(m[1].trim())>-1?d.replace(/^Condition:\s*.+\n?/,""):d}
function img(u,alt){return u?'<img src="'+esc(u)+'" alt="'+esc(alt||"")+'" loading="lazy" onerror="this.remove()">':""}
function salary(l){return l.price?"GH₵ "+Number(l.price).toLocaleString("en-GH")+" / month":"Salary negotiable"}
function waMsg(l){return l.kind==="job"?'Hello, I would like to apply for "'+l.title+'" that I saw on MG MARKETPLACE.':'Hello, I saw your ad "'+l.title+'" on MG MARKETPLACE.'}
function emptyBox(i,t,p,cta){return'<div class="empty"><div class="ei">'+ic(i,24)+'</div><h3>'+t+'</h3><p>'+p+'</p>'+(cta||"")+'</div>'}
var loading=function(){return'<div class="loading"><div class="spin"></div>Loading…</div>'};
function failBox(e){return emptyBox("alert","We could not load this page",esc(errMsg(e)),'<button class="btn" id="retry">Try again</button>')}
function secHead(t,href,lbl){return'<div class="sec-h"><h2>'+t+'</h2>'+(href?'<a href="'+href+'">'+(lbl||"View all")+ic("chevR",15)+'</a>':"")+'</div>'}

/* ================= BANNERS (managed ONLY by the admin) ================= */
var IMGONLY="Image banner";
var DEFBN=[
 {pic:"banner-buy.jpg",title:"Buy and Sell Anything, Anywhere",link:"#/products"},
 {pic:"banner-post.jpg",title:"Post your ad for free",link:"#/post"},
 {pic:"banner-jobs.jpg",title:"Find your dream job today",link:"#/jobs"}
];
function bannerHTML(bs,isDef){
  return'<div class="bn" id="bn"><div class="bn-track" id="bnt">'+bs.map(function(b){
    var pic=isDef?b.pic:((b.title===IMGONLY&&b.image_url)?b.image_url:"");
    if(pic){var pin='<div class="bn-blur" style="background-image:url(\''+esc(pic)+'\')"></div><img class="bn-img" src="'+esc(pic)+'" alt="'+esc(isDef||b.title!==IMGONLY?b.title:"Promotion")+'">';
      return b.link?'<a class="bn-s pic" href="'+esc(b.link)+'">'+pin+'</a>':'<div class="bn-s pic">'+pin+'</div>'}
    var hasImg=!isDef&&b.image_url,st=hasImg?' style="background-image:url(\''+esc(b.image_url)+'\')"':"";
    var inner=(isDef?'<div class="bn-bg">'+ic(b.bg,230)+'</div>':"")+'<div class="bn-t">'+(isDef?'<span class="bn-ey">'+esc(b.ey)+'</span>':"")+'<h2>'+esc(b.title)+'</h2>'+(b.subtitle?'<p>'+esc(b.subtitle)+'</p>':"")+(b.link&&b.button_text?'<span class="btn gold">'+esc(b.button_text)+ic("arrowR",16)+'</span>':"")+'</div>';
    var cls="bn-s "+(isDef?b.c:"c1")+(hasImg?" img":"");
    return b.link?'<a class="'+cls+'" href="'+esc(b.link)+'"'+st+'>'+inner+'</a>':'<div class="'+cls+'"'+st+'>'+inner+'</div>';
  }).join("")+'</div>'+(bs.length>1?'<button class="bn-arrow prev" id="bnp" aria-label="Previous slide">'+ic("chevL",22)+'</button><button class="bn-arrow next" id="bnn" aria-label="Next slide">'+ic("chevR",22)+'</button><div class="bn-dots" id="bnd">'+bs.map(function(_,i){return'<i class="'+(i?"":"on")+'"></i>'}).join("")+'</div>':"")+'</div>';
}
var bnTimer=null;
function bindBanner(){
  clearInterval(bnTimer);var t=$("#bnt");if(!t)return;
  var n=t.children.length,i=0,paused=false,dots=$("#bnd"),reduce=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;
  function go(k){i=(k+n)%n;t.scrollTo({left:i*t.clientWidth,behavior:"smooth"})}
  t.addEventListener("scroll",function(){i=Math.round(t.scrollLeft/t.clientWidth);if(dots)Array.prototype.forEach.call(dots.children,function(d,j){d.classList.toggle("on",j===i)})},{passive:true});
  if(dots)dots.onclick=function(e){var k=Array.prototype.indexOf.call(dots.children,e.target);if(k>-1)go(k)};
  var p=$("#bnp"),nx=$("#bnn");if(p)p.onclick=function(){go(i-1)};if(nx)nx.onclick=function(){go(i+1)};
  ["touchstart","mouseenter"].forEach(function(ev){t.addEventListener(ev,function(){paused=true},{passive:true})});
  ["touchend","mouseleave"].forEach(function(ev){t.addEventListener(ev,function(){setTimeout(function(){paused=false},2500)},{passive:true})});
  if(n>1&&!reduce)bnTimer=setInterval(function(){if(!document.body.contains(t)){clearInterval(bnTimer);return}if(paused)return;go(i+1)},5000);
}

/* ================= CARDS ================= */
function contactBtns(l){
  var isJ=l.kind==="job";
  return'<div class="cta"><a href="'+esc(wa(l.phone,waMsg(l)))+'" target="_blank" rel="noopener">'+ic("chat",15)+(isJ?"Apply":"WhatsApp")+'</a><a class="call" href="'+esc(tel(l.phone))+'">'+ic("phone",15)+'Call</a></div>';
}
function productCard(l){
  var c=condOf(l);
  return'<article class="pc"><a class="pc-l" href="#/item/'+l.id+'"><div class="pc-img">'+ic("image",34)+img(l.images&&l.images[0],l.title)+(l.featured?'<span class="tag">Featured</span>':"")+'</div><div class="pc-b"><h3>'+esc(l.title)+'</h3><div class="price">'+money(l.price)+'</div><div class="pc-m"><span>'+ic("pin",12)+esc(l.location)+'</span>'+(c?'<span class="cond">'+esc(c)+'</span>':"")+'</div></div></a>'+contactBtns(l)+'</article>';
}
function jobCard(l){
  var d=(l.description||"");
  return'<article class="jc"><div class="jc-logo">'+ic("building",26)+img(l.images&&l.images[0],(l.company||"Company")+" logo")+'</div><div class="jc-main"><h3><a href="#/item/'+l.id+'">'+esc(l.title)+'</a></h3><div class="jc-co">'+esc(l.company||"Company not stated")+'</div><div class="jc-meta"><span>'+ic("pin",14)+esc(l.location)+'</span>'+(l.type?'<span>'+ic("brief",14)+esc(l.type)+'</span>':"")+'<span class="sal">'+ic("cash",14)+salary(l)+'</span><span>'+ic("clock",14)+ago(l.createdAt)+'</span></div><p class="jc-d">'+esc(d.slice(0,110))+(d.length>110?"…":"")+'</p>'+
  '<div class="jc-ft"><span class="ct">'+ic("phone",14)+esc(l.phone)+'</span><a class="btn wa sm" href="'+esc(wa(l.phone,waMsg(l)))+'" target="_blank" rel="noopener">'+ic("chat",14)+'Apply</a><a class="btn out sm" href="'+esc(tel(l.phone))+'">'+ic("phone",14)+'Call</a></div></div></article>';
}
function recentRow(l){
  var isJ=l.kind==="job";
  return'<a class="rrow" href="#/item/'+l.id+'"><div class="th">'+ic(isJ?"building":"image",22)+img(l.images&&l.images[0],l.title)+'</div><div class="mn"><b>'+esc(l.title)+'</b><span>'+(isJ?"Job":"Product")+' · '+esc(l.category)+' · '+esc(l.location)+'</span></div><div class="pr"><span class="price">'+(isJ?(l.price?"GH₵ "+Number(l.price).toLocaleString("en-GH"):"Negotiable"):money(l.price))+'</span><span>'+ago(l.createdAt)+'</span></div></a>';
}

/* ================= PAGES ================= */
async function pHome(){
  var res=await Promise.all([loadPub(),loadBanners(),loadCats()]),all=res[0],bns=res[1],cats=res[2];
  var prods=all.filter(function(l){return l.kind==="product"}),feat=prods.filter(function(l){return l.featured}).slice(0,10),
    latest=prods.slice().sort(function(a,b){return new Date(b.createdAt)-new Date(a.createdAt)}).slice(0,10),
    jobs=all.filter(function(l){return l.kind==="job"}).sort(function(a,b){return new Date(b.createdAt)-new Date(a.createdAt)}).slice(0,6),
    recent=all.slice().sort(function(a,b){return new Date(b.createdAt)-new Date(a.createdAt)}).slice(0,8);
  var slider=bns.length?bannerHTML(bns,false):bannerHTML(DEFBN,true);
  return'<div class="hero">'+slider+'<div class="promo"><div class="pcard"><div class="pi">'+ic("bag",22)+'</div><h3>Sell your product</h3><p>List an item for free and reach buyers across Ghana.</p><a class="btn gold sm" href="#/post/product">Post a product</a></div><div class="pcard"><div class="pi">'+ic("brief",22)+'</div><h3>Hiring staff?</h3><p>Advertise your vacancy and receive applications directly.</p><a class="btn out sm" href="#/post/job">Post a job</a></div></div></div>'+
  '<div class="trust"><div>'+ic("gift",26)+'<p style="margin:0"><b>Free to use</b><span>Browse and post at no cost</span></p></div><div>'+ic("users",26)+'<p style="margin:0"><b>No account needed</b><span>Post an ad in minutes</span></p></div><div>'+ic("shield",26)+'<p style="margin:0"><b>Reviewed ads</b><span>Every ad is approved first</span></p></div><div>'+ic("chat",26)+'<p style="margin:0"><b>Direct contact</b><span>WhatsApp or phone call</span></p></div></div>'+
  '<section class="sec">'+secHead("Browse by category","#/products")+'<div class="cats" id="catrow">'+(cats.product||[]).map(function(c){return'<button class="cat" data-cat="'+esc(c)+'">'+ic(catIcon(c),28)+esc(c)+'</button>'}).join("")+'</div></section>'+
  (feat.length?'<section class="sec">'+secHead("Featured products","#/products")+'<div class="grid">'+feat.map(productCard).join("")+'</div></section>':"")+
  '<section class="sec">'+secHead("Latest products","#/products")+(latest.length?'<div class="grid">'+latest.map(productCard).join("")+'</div>':emptyBox("bag","No products listed yet","Be the first to sell on MG MARKETPLACE. Posting is free, needs no account and takes about two minutes.",'<a class="btn gold" href="#/post/product">Post a product</a>'))+'</section>'+
  '<section class="sec">'+secHead("Latest jobs","#/jobs")+(jobs.length?'<div class="jobs">'+jobs.map(jobCard).join("")+'</div>':emptyBox("brief","No job vacancies yet","Employers can advertise vacancies here for free. Job seekers apply directly by phone or WhatsApp.",'<a class="btn gold" href="#/post/job">Post a job</a>'))+'</section>'+
  '<section class="sec">'+secHead("Recently posted advertisements")+(recent.length?'<div class="rlist">'+recent.map(recentRow).join("")+'</div>':emptyBox("inbox","No advertisements yet","New advertisements appear here as soon as they are approved.",'<a class="btn" href="#/post">Post an advertisement</a>'))+'</section>'+
  '<div class="app-band"><div class="ab-i">'+ic("smartphone",30)+'</div><div class="ab-t"><h2>Get the MG MARKETPLACE app</h2><p>Install the Android app to browse products and jobs, post ads and contact sellers faster. Free, about '+APK.size+'.</p></div><a class="btn gold lg" href="'+APK.url+'" download>'+ic("download",18)+'Download App</a></div>'+
  '<div class="cta-band"><div><h2>Have something to sell or a vacancy to fill?</h2><p>Post your advertisement for free. No account required.</p></div><a class="btn gold lg" href="#/post">'+ic("plus",18)+'Post an ad</a></div>';
}
function bindHome(){
  bindBanner();
  var cr=$("#catrow");if(cr)cr.onclick=function(e){var b=e.target.closest("[data-cat]");if(!b)return;F.product.cat=b.getAttribute("data-cat");F.product.q="";location.hash="#/products"};
}
var F={product:{q:"",cat:"",loc:"",cond:"",min:"",max:"",sort:"new",n:24},job:{q:"",cat:"",loc:"",type:"",sort:"new",n:24}};
function clearF(kind){var f=F[kind];f.q="";f.cat="";f.loc="";f.cond="";f.min="";f.max="";f.type="";f.sort="new";f.n=24}
function sideHTML(kind,cats){
  var f=F[kind],isJ=kind==="job";
  return'<aside class="side" id="side"><h4>Search</h4><input id="fq" placeholder="'+(isJ?"Job title or company":"What are you looking for?")+'" value="'+esc(f.q)+'"><h4>Category</h4><div class="fl" id="fcat"><button data-v=""'+(!f.cat?' class="on"':"")+'>All categories</button>'+cats.map(function(c){return'<button data-v="'+esc(c)+'"'+(f.cat===c?' class="on"':"")+'>'+ic(catIcon(c),15)+esc(c)+'</button>'}).join("")+'</div><h4>Location</h4><select id="floc"><option value="">All locations</option>'+GH.map(function(g){return'<option'+(f.loc===g?" selected":"")+'>'+g+'</option>'}).join("")+'</select>'+
  (isJ?'<h4>Employment type</h4><div class="fl" id="ftype"><button data-v=""'+(!f.type?' class="on"':"")+'>All types</button>'+JOBTYPES.map(function(t){return'<button data-v="'+t+'"'+(f.type===t?' class="on"':"")+'>'+t+'</button>'}).join("")+'</div>'
  :'<h4>Condition</h4><select id="fcond"><option value="">Any condition</option><option value="New"'+(f.cond==="New"?" selected":"")+'>New</option><option value="Used"'+(f.cond==="Used"?" selected":"")+'>Used</option></select><h4>Price (GH₵)</h4><div class="rng"><input id="fmin" type="number" min="0" inputmode="numeric" placeholder="Min" value="'+esc(f.min)+'"><span>–</span><input id="fmax" type="number" min="0" inputmode="numeric" placeholder="Max" value="'+esc(f.max)+'"></div>')+
  '<button class="btn out block" style="margin-top:18px" id="fclear">Clear all filters</button></aside>';
}
async function pBrowse(kind){
  var res=await Promise.all([loadPub(),loadCats()]),cats=res[1][kind]||[],isJ=kind==="job";
  return'<div class="crumbs"><a href="#/">Home</a>'+ic("chevR",12)+'<span>'+(isJ?"Jobs":"Products")+'</span></div><div class="pg-h"><h1>'+(isJ?"Jobs":"Products")+'</h1></div><div class="browse">'+sideHTML(kind,cats)+
  '<section><div class="bar"><button class="btn out sm only-m" id="ftog">'+ic("filter",15)+'Filters</button><span class="rc" id="rcount"></span><select id="fsort" aria-label="Sort"><option value="new">Newest first</option>'+(isJ?"":'<option value="pa"'+(F.product.sort==="pa"?" selected":"")+'>Price: low to high</option><option value="pd"'+(F.product.sort==="pd"?" selected":"")+'>Price: high to low</option>')+'</select></div><div id="list"></div></section></div>';
}
function fillList(kind){
  var f=F[kind],q=f.q.toLowerCase().trim(),min=f.min===""||f.min==null?null:+f.min,max=f.max===""||f.max==null?null:+f.max,isJ=kind==="job";
  var r=(CACHE.pub||[]).filter(function(l){
    if(l.kind!==kind)return false;
    if(f.cat&&l.category!==f.cat)return false;
    if(f.loc&&l.location!==f.loc)return false;
    if(f.type&&l.type!==f.type)return false;
    if(f.cond){var c=condOf(l);if(f.cond==="New"?c!=="New":c.indexOf("Used")!==0)return false}
    if(min!==null&&(l.price==null||l.price<min))return false;
    if(max!==null&&(l.price==null||l.price>max))return false;
    if(q&&(l.title+" "+descOf(l)+" "+(l.company||"")+" "+l.location+" "+l.category).toLowerCase().indexOf(q)<0)return false;
    return true;
  });
  r.sort(function(a,b){if(f.sort==="pa")return(a.price==null)-(b.price==null)||a.price-b.price;if(f.sort==="pd")return(a.price==null)-(b.price==null)||b.price-a.price;return(b.featured-a.featured)||(new Date(b.createdAt)-new Date(a.createdAt))});
  var shown=r.slice(0,f.n||24),total=(CACHE.pub||[]).filter(function(l){return l.kind===kind}).length;
  var h;
  if(!r.length){
    h=total?emptyBox("search","No results match your search","Try different keywords or remove some filters.",'<button class="btn" id="fclear2">Clear all filters</button>'):emptyBox(isJ?"brief":"bag",isJ?"No job vacancies yet":"No products listed yet",isJ?"Employers can advertise vacancies for free. Be the first to post one.":"Be the first to sell on MG MARKETPLACE. Posting is free and needs no account.",'<a class="btn gold" href="#/post/'+kind+'">'+(isJ?"Post a job":"Post a product")+'</a>');
  }else{
    h=(isJ?'<div class="jobs" style="grid-template-columns:1fr">'+shown.map(jobCard).join("")+'</div>':'<div class="grid">'+shown.map(productCard).join("")+'</div>')+(r.length>shown.length?'<div class="center" style="margin-top:20px"><button class="btn out" id="more">Show more ('+(r.length-shown.length)+' remaining)</button></div>':"");
  }
  $("#list").innerHTML=h;$("#rcount").textContent=r.length+(r.length===1?" ad found":" ads found");
  var m=$("#more");if(m)m.onclick=function(){f.n=(f.n||24)+24;fillList(kind)};
  var c2=$("#fclear2");if(c2)c2.onclick=function(){clearF(kind);render()};
}
function bindBrowse(kind){
  var f=F[kind];
  $("#fq").oninput=function(){f.q=this.value;f.n=24;fillList(kind)};
  $("#floc").onchange=function(){f.loc=this.value;f.n=24;fillList(kind)};
  $("#fsort").onchange=function(){f.sort=this.value;fillList(kind)};
  var fc=$("#fcond");if(fc)fc.onchange=function(){f.cond=this.value;f.n=24;fillList(kind)};
  var mn=$("#fmin"),mx=$("#fmax");if(mn)mn.oninput=function(){f.min=this.value;f.n=24;fillList(kind)};if(mx)mx.oninput=function(){f.max=this.value;f.n=24;fillList(kind)};
  [["#fcat","cat"],["#ftype","type"]].forEach(function(p){var el=$(p[0]);if(!el)return;el.onclick=function(e){var b=e.target.closest("button");if(!b)return;f[p[1]]=b.getAttribute("data-v");f.n=24;Array.prototype.forEach.call(el.children,function(c){c.classList.toggle("on",c===b)});fillList(kind)}});
  $("#fclear").onclick=function(){clearF(kind);render()};
  $("#ftog").onclick=function(){$("#side").classList.toggle("open")};
  fillList(kind);
}
async function pDetail(id){
  var l=await fetchOne(id);
  if(!l)return emptyBox("search","Advertisement not found","It may have been removed, or it is still waiting for approval.",'<a class="btn" href="#/">Back to home</a>');
  var imgs=l.images||[],isJ=l.kind==="job",c=condOf(l),d=descOf(l),similar=[];
  try{var pub=CACHE.pub||await loadPub();similar=pub.filter(function(x){return x.id!==l.id&&x.kind===l.kind&&x.category===l.category}).slice(0,5)}catch(e){}
  var contact='<div class="contact"><div class="nm">'+ic("phone",18)+esc(l.phone)+'</div><div class="two"><a class="btn wa" href="'+esc(wa(l.phone,waMsg(l)))+'" target="_blank" rel="noopener">'+ic("chat",17)+(isJ?"Apply on WhatsApp":"WhatsApp")+'</a><a class="btn" href="'+esc(tel(l.phone))+'">'+ic("phone",17)+'Call'+(isJ?" employer":" seller")+'</a></div></div>';
  var facts='<div class="facts"><div><span class="k">Category</span><b>'+esc(l.category)+'</b></div>'+(isJ&&l.type?'<div><span class="k">Employment type</span><b>'+esc(l.type)+'</b></div>':"")+(c?'<div><span class="k">Condition</span><b>'+esc(c)+'</b></div>':"")+'<div><span class="k">Location</span><b>'+esc(l.location)+'</b></div><div><span class="k">Posted</span><b>'+ago(l.createdAt)+'</b></div></div>';
  return'<div class="crumbs"><a href="#/">Home</a>'+ic("chevR",12)+'<a href="#/'+(isJ?"jobs":"products")+'">'+(isJ?"Jobs":"Products")+'</a>'+ic("chevR",12)+'<span>'+esc(l.category)+'</span></div>'+
  '<div class="dt"><div><div class="gal"><div class="main" id="gmain">'+(imgs[0]?'<img src="'+esc(imgs[0])+'" alt="'+esc(l.title)+'">':(isJ?ic("building",70):ic("image",70)))+'</div>'+(imgs.length>1?'<div class="ths" id="gths">'+imgs.map(function(u,i){return'<button type="button" class="'+(i?"":"on")+'" data-u="'+esc(u)+'" aria-label="Photo '+(i+1)+'"><img src="'+esc(u)+'" alt=""></button>'}).join("")+'</div>':"")+'</div>'+
  '<div class="box" style="margin-top:14px"><h3>'+(isJ?"Job description":"Description")+'</h3><p class="desc" style="margin:0">'+esc(d)+'</p></div></div>'+
  '<div><div class="box">'+(l.status!=="approved"?'<span class="badge '+l.status+'">'+l.status.toUpperCase()+'</span> ':"")+(l.featured?'<span class="badge" style="background:#fdeedd;color:var(--orange)">FEATURED</span> ':"")+'<h1 style="margin:8px 0 4px;font-size:1.4rem">'+esc(l.title)+'</h1>'+(isJ&&l.company?'<div class="jc-logo" style="display:inline-flex;width:34px;height:34px;vertical-align:middle;margin-right:8px">'+ic("building",18)+img(imgs[0],l.company)+'</div><b style="color:var(--blue)">'+esc(l.company)+'</b>':"")+'<div class="price big">'+(isJ?salary(l):money(l.price))+'</div>'+facts+(isJ?'<h4 style="margin:16px 0 0">How to apply</h4><p class="small muted" style="margin:2px 0 0">Contact the employer directly using the details below.</p>':"")+contact+
  '<div style="margin-top:12px"><button class="btn out block" data-a="share">'+ic("share",16)+'Share this ad</button></div><div class="safe">'+ic("alert",18)+'<div>Stay safe: meet in a public place and never pay before you see the item'+(isJ?" or confirm the job. Genuine employers never ask you to pay to get a job":"")+'.</div></div></div></div></div>'+
  (similar.length?'<section class="sec">'+secHead(isJ?"Similar jobs":"Similar products")+(isJ?'<div class="jobs">'+similar.slice(0,4).map(jobCard).join("")+'</div>':'<div class="grid">'+similar.map(productCard).join("")+'</div>')+'</section>':"")+
  '<div class="dbar"><a class="btn wa lg" href="'+esc(wa(l.phone,waMsg(l)))+'" target="_blank" rel="noopener">'+ic("chat",18)+(isJ?"Apply":"WhatsApp")+'</a><a class="btn lg" href="'+esc(tel(l.phone))+'">'+ic("phone",18)+'Call</a></div>';
}
function bindDetail(){
  var ths=$("#gths");if(ths)ths.onclick=function(e){var d=e.target.closest("[data-u]");if(!d)return;$("#gmain").innerHTML='<img src="'+d.getAttribute("data-u")+'" alt="">';Array.prototype.forEach.call(ths.children,function(c){c.classList.toggle("on",c===d)})};
}

/* ================= POST AN ADVERTISEMENT ================= */
var postState={kind:"product",imgs:[]};
var maxImgs=function(){return postState.kind==="job"?1:5};
async function pPost(){
  var k=postState.kind,isJ=k==="job",cats=(await loadCats())[k]||[],adm=isAdmin();
  return'<div class="crumbs"><a href="#/">Home</a>'+ic("chevR",12)+'<span>Post an advertisement</span></div><div class="pg-h"><h1>Post an advertisement</h1></div>'+
  '<div class="post"><div><div class="seg"><a href="#/post/product" class="'+(!isJ?"on":"")+'">'+ic("bag",18)+'I am selling a product</a><a href="#/post/job" class="'+(isJ?"on":"")+'">'+ic("brief",18)+'I am hiring</a></div>'+
  '<form class="box" id="pform" novalidate><input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">'+
  '<div class="fs">'+(isJ?"Job details":"Product details")+'</div><div class="fg">'+
  '<div class="full"><label>'+(isJ?"Job title":"Product name")+' <span class="req">*</span></label><input name="title" maxlength="80" placeholder="'+(isJ?"e.g. Sales Executive":"e.g. iPhone 13 Pro 128GB")+'"></div>'+
  (isJ?'<div class="full"><label>Company / employer <span class="req">*</span></label><input name="company" maxlength="60" placeholder="Company name"></div>':"")+
  '<div><label>Category <span class="req">*</span></label><select name="category">'+cats.map(function(c){return"<option>"+esc(c)+"</option>"}).join("")+'</select></div>'+
  (isJ?'<div><label>Employment type <span class="req">*</span></label><select name="type">'+JOBTYPES.map(function(t){return"<option>"+t+"</option>"}).join("")+'</select></div>':'<div><label>Condition <span class="req">*</span></label><select name="cond">'+CONDS.map(function(c){return"<option>"+c+"</option>"}).join("")+'</select></div>')+
  '<div><label>'+(isJ?"Monthly salary (GH₵) – optional":'Price (GH₵) <span class="req">*</span>')+'</label><input name="price" type="number" min="0" step="any" inputmode="decimal" placeholder="'+(isJ?"Leave empty if negotiable":"e.g. 2500")+'"></div>'+
  '<div><label>Location <span class="req">*</span></label><select name="location"><option value="">Select location</option>'+GH.map(function(g){return"<option>"+g+"</option>"}).join("")+'</select></div>'+
  '<div class="full"><label>Description <span class="req">*</span></label><textarea name="description" maxlength="2000" placeholder="'+(isJ?"Describe the role, requirements and how to apply":"Describe the item: brand, model, features, reason for selling")+'"></textarea></div></div>'+
  '<div class="fs" style="margin-top:22px">'+(isJ?"Application contact":"Seller contact")+'</div><div class="fg"><div class="full"><label>Phone / WhatsApp number <span class="req">*</span></label><input name="phone" type="tel" inputmode="tel" placeholder="e.g. 0539512387"><div class="hint">This number is shown on your advertisement so '+(isJ?"applicants":"buyers")+' can contact you.</div></div></div>'+
  '<div class="fs" style="margin-top:22px">'+(isJ?"Company logo (optional)":'Photos <span class="req">*</span>')+'</div><div class="up" id="upbtn" role="button" tabindex="0">'+ic("camera",26)+(isJ?"Upload company logo":"Upload photos")+'<small>JPG, PNG or WebP'+(isJ?"":" · up to 5 photos · the first photo is the cover")+'</small></div><input type="file" id="upfile" accept="image/jpeg,image/png,image/webp"'+(isJ?"":" multiple")+' style="display:none"><div class="previews" id="prev"></div>'+
  '<div id="perr"></div><button class="btn gold lg block" style="margin-top:22px" id="psub">'+(adm?"Publish advertisement":"Submit for approval")+'</button><p class="hint center" style="margin-top:10px">'+(adm?"You are signed in as admin, so this ad is published immediately.":"No account needed. Your ad goes live after it is reviewed.")+'</p></form></div>'+
  '<aside class="tips-box"><div class="box tips"><h3>'+ic("shield",18)+'How it works</h3><ul><li>Fill in the form and submit. No registration is needed.</li><li>Our team reviews every advertisement before it is published.</li><li>Buyers and applicants contact you directly by WhatsApp or phone.</li></ul></div><div class="box tips"><h3>'+ic("camera",18)+'Tips for a good ad</h3><ul>'+(isJ?'<li>State the role, location and salary clearly.</li><li>Use a working phone or WhatsApp number.</li><li>Never ask applicants to pay money.</li>':'<li>Use clear, well-lit photos of the actual item.</li><li>Give an honest condition and a fair price.</li><li>Use a working phone or WhatsApp number.</li>')+'</ul></div></aside></div>';
}
function drawPrev(){
  $("#prev").innerHTML=postState.imgs.map(function(m,i){return'<div><img src="'+esc(m.url)+'" alt="Photo '+(i+1)+'"><button type="button" data-i="'+i+'" aria-label="Remove photo">'+ic("x",13)+'</button></div>'}).join("");
  var u=$("#upbtn");if(u)u.style.display=postState.imgs.length>=maxImgs()?"none":"flex";
}
function compress(file,max,q,limit){
  max=max||1100;q=q||.78;limit=limit||3*1024*1024;
  return new Promise(function(res,rej){
    if(["image/jpeg","image/png","image/webp"].indexOf(file.type)<0)return rej(new Error("Only JPG, PNG or WebP images are allowed."));
    if(file.size>20*1024*1024)return rej(new Error("Each image must be smaller than 20 MB."));
    var u=URL.createObjectURL(file),im=new Image();
    im.onerror=function(){URL.revokeObjectURL(u);rej(new Error("That file is not a valid image."))};
    im.onload=function(){
      var r=Math.min(1,max/Math.max(im.width,im.height)),c=document.createElement("canvas");
      c.width=Math.max(1,Math.round(im.width*r));c.height=Math.max(1,Math.round(im.height*r));
      var x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);
      c.toBlob(function(b){if(!b)return rej(new Error("Could not process that image."));if(b.size>limit)return rej(new Error("Image is too large even after compression."));res({blob:b,url:URL.createObjectURL(b)})},"image/jpeg",q);
    };
    im.src=u;
  });
}

async function insertListing(body){await api("/rest/v1/listings",{method:"POST",headers:{"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify(body)})}
function bindPost(){
  var d=$("#pform");drawPrev();
  var up=$("#upbtn");up.onclick=function(){$("#upfile").click()};up.onkeydown=function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();$("#upfile").click()}};
  $("#upfile").onchange=function(){
    var fs=Array.prototype.slice.call(this.files),inp=this,err=$("#perr");err.innerHTML="";
    var room=maxImgs()-postState.imgs.length;if(fs.length>room){err.innerHTML='<div class="msg err">You can add up to '+maxImgs()+(maxImgs()===1?" image":" photos")+'.</div>';fs=fs.slice(0,room)}
    fs.reduce(function(p,f){return p.then(function(){return compress(f).then(function(m){postState.imgs.push(m)})})},Promise.resolve()).then(drawPrev).catch(function(e){err.innerHTML='<div class="msg err">'+esc(e.message)+'</div>';drawPrev()}).then(function(){inp.value=""});
  };
  $("#prev").onclick=function(e){var b=e.target.closest("button");if(!b)return;postState.imgs.splice(+b.getAttribute("data-i"),1);drawPrev()};
  d.onsubmit=async function(e){
    e.preventDefault();var err=$("#perr"),btn=$("#psub"),v=function(n){var el=d.elements[n];return el?el.value.trim():""},k=postState.kind,adm=isAdmin();
    if(v("website")){toast("Submitted");location.hash="#/";return}
    var last=+store.get("mgm_lastpost",0);if(!adm&&Date.now()-last<20000){err.innerHTML='<div class="msg err">Please wait a few seconds before posting again.</div>';return}
    var bad=null;
    if(v("title").length<3)bad="Please enter a title (at least 3 characters).";
    else if(k==="job"&&v("company").length<2)bad="Please enter the company name.";
    else if(k==="product"&&(v("price")===""||isNaN(+v("price"))||+v("price")<0))bad="Please enter a valid price.";
    else if(k==="job"&&v("price")!==""&&(isNaN(+v("price"))||+v("price")<0))bad="Salary must be a valid number.";
    else if(!v("location"))bad="Please select a location.";
    else if(v("description").length<10)bad="Please add a description (at least 10 characters).";
    else if(!/^\+?[0-9 ]{9,15}$/.test(v("phone")))bad="Please enter a valid phone number, e.g. 0539512387.";
    else if(k==="product"&&!postState.imgs.length)bad="Please upload at least one photo of your product.";
    if(bad){err.innerHTML='<div class="msg err">'+esc(bad)+'</div>';return}
    btn.disabled=true;btn.textContent="Submitting…";err.innerHTML="";
    try{
      var urls=[];for(var i=0;i<postState.imgs.length;i++)urls.push(await uploadImage(postState.imgs[i].blob));
      var cond=k==="product"?v("cond"):"";
      var body={kind:k,title:v("title"),company:k==="job"?v("company"):"",description:v("description"),price:v("price")===""?null:+v("price"),location:v("location"),category:v("category"),type:k==="job"?v("type"):cond,phone:v("phone"),images:urls,status:adm?"approved":"pending"};
      try{await insertListing(body)}
      catch(e1){
        /* if the database restricts the "type" column, keep the condition inside the description instead */
        if(k==="product"&&cond&&e1.code==="23514"){body.type="";body.description="Condition: "+cond+"\n"+body.description;await insertListing(body)}else throw e1;
      }
    }catch(ex){
      btn.disabled=false;btn.textContent=adm?"Publish advertisement":"Submit for approval";
      err.innerHTML='<div class="msg err">'+esc(ex.code==="P0001"||ex.message==="NETWORK"?errMsg(ex):"We couldn't submit your ad. Please check the details and try again.")+'</div>';return;
    }
    store.set("mgm_lastpost",Date.now());postState.imgs=[];CACHE.pub=null;CACHE.adm=null;
    $("#pg").innerHTML='<div class="box done"><div class="ei">'+ic("check",30)+'</div><h2>'+(adm?"Advertisement published":"Advertisement submitted")+'</h2><p class="muted">'+(adm?"Your advertisement is now live.":"Thank you. Your advertisement is <b>pending approval</b> and will appear on the site once it has been reviewed.")+'</p><p><a class="btn" href="#/">Back to home</a> <a class="btn gold" href="#/post">Post another</a></p></div>';
    window.scrollTo(0,0);
  };
}

/* ================= INFORMATION PAGES ================= */
function pStatic(t){
  var ph=BRAND.phone,em=BRAND.email;
  var P={
   about:["About MG MARKETPLACE",'<p><b>MG MARKETPLACE</b> is an online marketplace for Ghana where people <b>buy, sell and find jobs</b> in one place.</p><p>Anyone can browse and post without creating an account. Every advertisement is reviewed by our team before it goes live, which keeps the marketplace clean and trustworthy. Buyers and job applicants contact sellers and employers directly by WhatsApp or phone call.</p><p>MG MARKETPLACE is owned by <b>'+BRAND.owner+'</b> and powered by <b>'+BRAND.tech+'</b>.</p>'],
   privacy:["Privacy Policy","<p>We collect only what you type into an advertisement: title, description, price, location, phone number and photos. Advertisements become public once approved, including the phone number you provide. Please do not post information you want to keep private.</p><p>We do not sell your data. To have an advertisement removed, contact us with its title.</p>"],
   terms:["Terms of Use","<p>Post only genuine items and real jobs that you are allowed to offer. Illegal, fake, misleading or offensive advertisements are not allowed and will be rejected or removed.</p><p>MG MARKETPLACE connects buyers and sellers but is not a party to any transaction. Always meet in a public place, check the item before paying, and never pay money to get a job.</p>"]
  };
  if(t==="contact")return'<div class="crumbs"><a href="#/">Home</a>'+ic("chevR",12)+'<span>Contact us</span></div><h1>Contact us</h1><p class="muted">We are happy to help with questions about advertisements, approvals or partnerships.</p><div class="cgrid"><div class="box"><div class="ei">'+ic("phone",20)+'</div><h3>Call us</h3><p class="muted small">'+ph+'</p><a class="btn out sm" href="tel:+233539512387">Call now</a></div><div class="box"><div class="ei">'+ic("chat",20)+'</div><h3>WhatsApp</h3><p class="muted small">Chat with our team</p><a class="btn wa sm" href="'+esc(wa(ph,"Hello MG MARKETPLACE"))+'" target="_blank" rel="noopener">Open WhatsApp</a></div><div class="box"><div class="ei">'+ic("mail",20)+'</div><h3>Email</h3><p class="muted small" style="word-break:break-all">'+em+'</p><a class="btn out sm" href="mailto:'+em+'">Send email</a></div></div><p class="muted small" style="margin-top:18px">MG MARKETPLACE · owned by '+BRAND.owner+' · powered by '+BRAND.tech+'</p>';
  var x=P[t];
  return'<div class="st"><div class="crumbs"><a href="#/">Home</a>'+ic("chevR",12)+'<span>'+x[0]+'</span></div><h1>'+x[0]+'</h1><div class="box">'+x[1]+'</div></div>';
}

/* ================= ADMIN ================= */
function pAdminLogin(){
  return'<div class="alogin"><div class="box"><div class="center" style="margin-bottom:14px"><img src="'+LOGO+'" alt="MG MARKETPLACE"><h1 style="margin:6px 0 2px;font-size:1.3rem">Administrator sign in</h1><p class="muted small" style="margin:0">MG MARKETPLACE management console</p></div><form id="lform"><label>Email address</label><input name="email" type="email" autocomplete="username" placeholder="admin email" required><label style="margin-top:12px">Password</label><input name="pw" type="password" autocomplete="current-password" placeholder="password" required><div id="lerr"></div><button class="btn block lg" style="margin-top:16px" id="lbtn">'+ic("lock",16)+'Sign in</button></form><p class="center small" style="margin:16px 0 0"><a href="#/">← Back to website</a></p></div></div>';
}
function bindLogin(){
  var f=$("#lform");if(!f)return;
  f.onsubmit=async function(e){e.preventDefault();var b=$("#lbtn");b.disabled=true;b.textContent="Signing in…";
    try{await signIn(f.elements.email.value.trim().toLowerCase(),f.elements.pw.value);toast("Welcome, Admin");location.hash="#/admin"}
    catch(ex){$("#lerr").innerHTML='<div class="msg err">'+esc(ex.message)+'</div>';b.disabled=false;b.innerHTML=ic("lock",16)+"Sign in"}};
}
var A={tab:"overview",q:"",st:"",kind:""};
var ATITLE={overview:"Dashboard overview",pending:"Pending advertisements",approved:"Approved advertisements",rejected:"Rejected advertisements",product:"Product management",job:"Job management",banners:"Homepage banners",cats:"Categories",settings:"Settings"};
async function pAdmin(){
  var s=sess();
  var rows=await api("/rest/v1/admin_roles?select=user_id&user_id=eq."+s.uid);
  if(!rows||!rows.length){clearSess();location.hash="#/admin/login";return""}
  await Promise.all([loadAdm(),loadCats(true),loadBannersAdm()]);
  return admHTML();
}
function bindAdm(){
  var q=$("#aq"),st=$("#ast"),kd=$("#akind");
  var redo=function(){$("#alist").innerHTML=admList()};
  if(q)q.oninput=function(){A.q=this.value;redo()};
  if(st)st.onchange=function(){A.st=this.value;redo()};
  if(kd)kd.onchange=function(){A.kind=this.value;redo()};
}
function drawAdm(){$("#pg").innerHTML=admHTML();bindAdm();window.scrollTo(0,0)}
var sbadge=function(st){return'<span class="badge '+st+'">'+st.charAt(0).toUpperCase()+st.slice(1)+'</span>'};
function kpi(label,val,icon,cls){return'<div class="kpi '+(cls||"")+'"><div class="l">'+label+ic(icon,18)+'</div><div class="v">'+val+'</div></div>'}
function actBtns(l){
  var b="";
  if(l.status!=="approved")b+='<button class="btn ok sm" data-a="approve" data-id="'+l.id+'">'+ic("check",14)+'Approve</button>';
  if(l.status!=="rejected")b+='<button class="btn redo sm" data-a="reject" data-id="'+l.id+'">'+ic("x",14)+'Reject</button>';
  if(l.status==="approved")b+='<button class="btn out sm ico" data-a="feature" data-id="'+l.id+'" title="'+(l.featured?"Remove from featured":"Mark as featured")+'" aria-label="'+(l.featured?"Remove from featured":"Mark as featured")+'">'+ic("star",16,l.featured?"fill":"")+'</button>';
  b+='<a class="btn out sm ico" href="#/item/'+l.id+'" title="View" aria-label="View advertisement">'+ic("eye",16)+'</a><button class="btn out sm ico" data-a="edit" data-id="'+l.id+'" title="Edit" aria-label="Edit">'+ic("pencil",16)+'</button><button class="btn redo sm ico" data-a="del" data-id="'+l.id+'" title="Delete" aria-label="Delete">'+ic("trash",16)+'</button>';
  return b;
}
function admOverview(all){
  var c=function(st){return all.filter(function(l){return l.status===st}).length},tot=all.length,p=c("pending"),a=c("approved"),r=c("rejected");
  var pct=function(n){return tot?(n/tot*100).toFixed(1):0};
  var pend=all.filter(function(l){return l.status==="pending"}).slice(0,6),latest=all.slice(0,8);
  return'<div class="kpis">'+kpi("Total ads",tot,"layers")+kpi("Pending review",p,"clock","k-p")+kpi("Approved",a,"okc","k-a")+kpi("Rejected",r,"xc","k-r")+kpi("Products",all.filter(function(l){return l.kind==="product"}).length,"bag")+kpi("Jobs",all.filter(function(l){return l.kind==="job"}).length,"brief")+kpi("Featured",all.filter(function(l){return l.featured}).length,"star")+'</div>'+
  '<div class="panel" style="margin-bottom:18px"><div class="panel-h"><h3>Advertisement status</h3><span class="small muted">'+tot+' total</span></div><div class="panel-b">'+(tot?'<div class="sbar"><i style="width:'+pct(a)+'%;background:#1f9d57"></i><i style="width:'+pct(p)+'%;background:var(--gold)"></i><i style="width:'+pct(r)+'%;background:#d4453a"></i></div><div class="legend"><span><i style="background:#1f9d57"></i>Approved '+a+'</span><span><i style="background:var(--gold)"></i>Pending '+p+'</span><span><i style="background:#d4453a"></i>Rejected '+r+'</span></div>':'<p class="muted" style="margin:0">No advertisements have been submitted yet.</p>')+'</div></div>'+
  '<div class="two"><div class="panel"><div class="panel-h"><h3>Awaiting approval</h3>'+(p>6?'<button class="btn out sm" data-tab="pending">View all '+p+'</button>':"")+'</div>'+(pend.length?pend.map(function(l){return'<div class="arow"><div class="mn"><a href="#/item/'+l.id+'">'+esc(l.title)+'</a><small>'+(l.kind==="job"?"Job":"Product")+' · '+esc(l.location)+' · '+ago(l.createdAt)+'</small></div><div class="acts"><button class="btn ok sm" data-a="approve" data-id="'+l.id+'">'+ic("check",14)+'Approve</button><button class="btn redo sm" data-a="reject" data-id="'+l.id+'">'+ic("x",14)+'Reject</button></div></div>'}).join(""):'<div class="panel-b">'+emptyBox("okc","All caught up","No advertisements are waiting for review.")+'</div>')+'</div>'+
  '<div class="panel"><div class="panel-h"><h3>Latest submissions</h3></div>'+(latest.length?latest.map(function(l){return'<div class="arow"><div class="mn"><a href="#/item/'+l.id+'">'+esc(l.title)+'</a><small>'+(l.kind==="job"?"Job":"Product")+' · '+esc(l.category)+' · '+ago(l.createdAt)+'</small></div>'+sbadge(l.status)+'</div>'}).join(""):'<div class="panel-b">'+emptyBox("inbox","No submissions yet","New advertisements will be listed here.")+'</div>')+'</div></div>';
}
function admRows(){
  var q=A.q.toLowerCase().trim(),t=A.tab;
  return(CACHE.adm||[]).filter(function(l){
    if(t==="pending"||t==="approved"||t==="rejected"){if(l.status!==t)return false;if(A.kind&&l.kind!==A.kind)return false}
    else{if(l.kind!==t)return false;if(A.st&&l.status!==A.st)return false}
    return!q||(l.title+" "+(l.company||"")+" "+l.category+" "+l.location+" "+l.phone).toLowerCase().indexOf(q)>-1;
  });
}
function admList(){
  var rows=admRows();
  if(!rows.length)return'<div class="panel-b">'+emptyBox("inbox","No advertisements in this view",(CACHE.adm||[]).length?"Nothing matches the current filters.":"Advertisements submitted by the public will appear here for review.")+'</div>';
  return'<table class="tbl"><thead><tr><th>Advertisement</th><th>Type</th><th>Price / salary</th><th>Location</th><th>Contact</th><th>Posted</th><th>Status</th><th></th></tr></thead><tbody>'+rows.map(function(l){
    var isJ=l.kind==="job";
    return'<tr><td class="c-ad"><div class="tt"><div class="ph">'+ic(isJ?"building":"image",20)+img(l.images&&l.images[0],"")+'</div><div><a href="#/item/'+l.id+'">'+esc(l.title)+'</a><small>'+esc(isJ&&l.company?l.company+" · ":"")+esc(l.category)+(l.featured?" · Featured":"")+'</small>'+(l.rejectionReason?'<small style="color:var(--bad)">Reason: '+esc(l.rejectionReason)+'</small>':"")+'</div></div></td><td data-l="Type">'+(isJ?"Job":"Product")+'</td><td data-l="Price">'+(isJ?(l.price?"GH₵ "+Number(l.price).toLocaleString("en-GH"):"Negotiable"):money(l.price))+'</td><td data-l="Location">'+esc(l.location)+'</td><td data-l="Contact">'+esc(l.phone)+'</td><td data-l="Posted">'+ago(l.createdAt)+'</td><td data-l="Status">'+sbadge(l.status)+'</td><td class="c-act"><div class="acts">'+actBtns(l)+'</div></td></tr>';
  }).join("")+'</tbody></table>';
}
function admListPanel(){
  var t=A.tab,byStatus=(t==="pending"||t==="approved"||t==="rejected");
  return'<div class="panel"><div class="tools"><input id="aq" placeholder="Search title, category, location or phone" value="'+esc(A.q)+'">'+(byStatus?'<select id="akind"><option value="">Products and jobs</option><option value="product"'+(A.kind==="product"?" selected":"")+'>Products only</option><option value="job"'+(A.kind==="job"?" selected":"")+'>Jobs only</option></select>':'<select id="ast"><option value="">All statuses</option><option value="pending"'+(A.st==="pending"?" selected":"")+'>Pending</option><option value="approved"'+(A.st==="approved"?" selected":"")+'>Approved</option><option value="rejected"'+(A.st==="rejected"?" selected":"")+'>Rejected</option></select>')+'</div><div id="alist" style="overflow-x:auto">'+admList()+'</div></div>';
}
function bnForm(p,b){
  b=b||{};
  return'<div class="fg"><div class="full"><label>Headline <span class="small muted">(leave empty for a picture-only banner)</span></label><input id="'+p+'t" maxlength="60" value="'+esc(b.title===IMGONLY?"":b.title||"")+'" placeholder="e.g. Sell your products for free"></div>'+
  '<div class="full"><label>Sub-text (optional)</label><input id="'+p+'s" maxlength="120" value="'+esc(b.subtitle||"")+'" placeholder="e.g. Post in 2 minutes. No login needed."></div>'+
  '<div><label>Button text (optional)</label><input id="'+p+'b" maxlength="24" value="'+esc(b.button_text||"")+'" placeholder="e.g. Post now"></div>'+
  '<div><label>Button opens</label><select id="'+p+'l">'+LINKS.map(function(x){return'<option value="'+x[0]+'"'+(x[0]===(b.link||"")?" selected":"")+'>'+x[1]+'</option>'}).join("")+'</select></div>'+
  '<div class="full"><label>Banner image '+(b.id?"(leave empty to keep the current one)":"(optional, wide photos look best)")+'</label><input id="'+p+'f" type="file" accept="image/jpeg,image/png,image/webp"></div></div>';
}
function bnRow(b,i,n){
  var th=b.image_url?' style="background-image:url(\''+esc(b.image_url)+'\')"':"",lk=(LINKS.filter(function(x){return x[0]===b.link})[0]||[0,"No link"])[1];
  return'<div class="brow"><div class="bth"'+th+'></div><div class="mn"><b>'+esc(b.title===IMGONLY?"Picture banner":b.title)+'</b> '+(b.is_active?'<span class="badge approved">Showing</span>':'<span class="badge pending">Hidden</span>')+'<div class="small muted">'+esc(b.subtitle||"No sub-text")+' · Opens: '+esc(lk)+'</div></div><div class="acts">'+
  '<button class="btn out sm ico" data-a="bn-up" data-id="'+b.id+'" aria-label="Move up"'+(i===0?" disabled":"")+'>'+ic("up",16)+'</button><button class="btn out sm ico" data-a="bn-down" data-id="'+b.id+'" aria-label="Move down"'+(i===n-1?" disabled":"")+'>'+ic("down",16)+'</button>'+
  '<button class="btn out sm" data-a="bn-toggle" data-id="'+b.id+'">'+(b.is_active?"Hide":"Show")+'</button><button class="btn out sm" data-a="bn-edit" data-id="'+b.id+'">Edit</button><button class="btn redo sm ico" data-a="bn-del" data-id="'+b.id+'" aria-label="Delete banner">'+ic("trash",16)+'</button></div></div>';
}
function admBanners(){
  var rows=CACHE.bnAdm||[];
  return'<div class="panel"><div class="panel-h"><h3>Add a banner</h3></div><div class="panel-b"><p class="small muted" style="margin-top:0">Banners slide automatically at the top of the home page. To use a finished design (with its own text), just choose the image and leave the headline empty. Only administrators can add, change or remove them. Until you add one, the home page shows a default promotional slider.</p>'+bnForm("n_")+'<div id="n_err"></div><button class="btn" style="margin-top:14px" data-a="bn-add">'+ic("plus",16)+'Add banner</button></div></div>'+
  '<div class="panel"><div class="panel-h"><h3>Current banners ('+rows.length+')</h3></div>'+(rows.length?rows.map(function(b,i){return bnRow(b,i,rows.length)}).join(""):'<div class="panel-b">'+emptyBox("image","No custom banners yet","The default slider is displayed on the home page.")+'</div>')+'</div>';
}
function admCats(){
  return["product","job"].map(function(k){return'<div class="panel"><div class="panel-h"><h3>'+(k==="job"?"Job":"Product")+' categories</h3></div><div class="panel-b"><div class="chipset">'+CACHE.catsRaw.filter(function(x){return x.kind===k}).map(function(x){return'<span class="badge">'+ic(catIcon(x.name),14)+esc(x.name)+'<a href="#" data-a="delcat" data-id="'+x.id+'" aria-label="Remove '+esc(x.name)+'">'+ic("x",14)+'</a></span>'}).join("")+'</div><div style="display:flex;gap:8px;max-width:420px"><input id="nc_'+k+'" placeholder="New category name" maxlength="30"><button class="btn" data-a="addcat" data-k="'+k+'">Add</button></div></div></div>'}).join("");
}
function admSettings(){
  return'<div class="panel"><div class="panel-h"><h3>Change administrator password</h3></div><div class="panel-b" style="max-width:420px"><label>New password (minimum 8 characters)</label><input id="np" type="password" autocomplete="new-password"><label style="margin-top:12px">Confirm new password</label><input id="np2" type="password" autocomplete="new-password"><div id="perr2"></div><button class="btn" style="margin-top:14px" data-a="chpw">Update password</button></div></div>'+
  '<div class="panel"><div class="panel-h"><h3>Backup</h3></div><div class="panel-b"><p class="small muted" style="margin-top:0">All advertisements are stored online in Supabase. You can also download a copy.</p><button class="btn out" data-a="export">'+ic("download",16)+'Download backup (JSON)</button></div></div>';
}
function admHTML(){
  var all=CACHE.adm||[],s=sess()||{},c=function(st){return all.filter(function(l){return l.status===st}).length},k=function(kd){return all.filter(function(l){return l.kind===kd}).length};
  var nav=[["h","Overview"],["overview","Dashboard","dash"],["h","Moderation"],["pending","Pending","clock",c("pending"),1],["approved","Approved","okc",c("approved")],["rejected","Rejected","xc",c("rejected")],["h","Manage"],["product","Products","bag",k("product")],["job","Jobs","brief",k("job")],["banners","Banners","image",(CACHE.bnAdm||[]).length],["cats","Categories","layers"],["settings","Settings","cog"]];
  var body=A.tab==="overview"?admOverview(all):A.tab==="banners"?admBanners():A.tab==="cats"?admCats():A.tab==="settings"?admSettings():admListPanel();
  return'<div class="adm-shell"><div class="adm-ov" id="aov" data-a="menu"></div><aside class="adm-side" id="aside"><div class="brand"><img src="'+LOGO+'" alt=""><span class="brand-t"><b>MG MARKETPLACE</b><small>ADMIN CONSOLE</small></span></div><nav class="adm-nav">'+nav.map(function(n){return n[0]==="h"?'<h6>'+n[1]+'</h6>':'<button data-tab="'+n[0]+'" class="'+(A.tab===n[0]?"on":"")+'">'+ic(n[2],18)+n[1]+(n[3]!==undefined?'<span class="n'+(n[4]&&n[3]?" hot":"")+'">'+n[3]+'</span>':"")+'</button>'}).join("")+'</nav><div class="ft"><a href="#/">'+ic("ext",15)+'View website</a><a href="#" data-a="logout">'+ic("logout",15)+'Sign out</a><div style="margin-top:8px;color:#7587b1;font-size:.72rem">Powered by '+BRAND.tech+'</div></div></aside>'+
  '<div class="adm-main"><div class="adm-top"><button class="btn out sm ico adm-menu" data-a="menu" aria-label="Open menu">'+ic("menu",18)+'</button><h1>'+ATITLE[A.tab]+'</h1><span class="who">'+esc(s.email||"")+'</span><a class="btn gold sm" href="#/post" aria-label="Add advertisement">'+ic("plus",15)+'<span class="lbl">Add advertisement</span></a></div><div class="adm-body">'+body+'</div></div></div>';
}
function editModal(l){
  var isJ=l.kind==="job",cats=((CACHE.cats||DEFCATS)[l.kind]||[]).slice();if(cats.indexOf(l.category)<0)cats.push(l.category);
  var cond=condOf(l);
  var m=modal('<h2>Edit advertisement</h2><label>Title</label><input id="e_t" value="'+esc(l.title)+'">'+(isJ?'<label>Company</label><input id="e_c" value="'+esc(l.company||"")+'">':"")+'<label>Category</label><select id="e_cat">'+cats.map(function(c){return"<option"+(c===l.category?" selected":"")+">"+esc(c)+"</option>"}).join("")+'</select>'+
  (isJ?'<label>Employment type</label><select id="e_ty">'+JOBTYPES.map(function(t){return"<option"+(t===l.type?" selected":"")+">"+t+"</option>"}).join("")+'</select>':'<label>Condition</label><select id="e_cd"><option value="">Not stated</option>'+CONDS.map(function(c){return"<option"+(c===cond?" selected":"")+">"+c+"</option>"}).join("")+'</select>')+
  '<label>Price / salary (GH₵)</label><input id="e_p" type="number" min="0" step="any" value="'+(l.price==null?"":l.price)+'"><label>Location</label><select id="e_l">'+GH.map(function(g){return"<option"+(g===l.location?" selected":"")+">"+g+"</option>"}).join("")+'</select><label>Phone</label><input id="e_ph" value="'+esc(l.phone)+'"><label>Description</label><textarea id="e_d">'+esc(descOf(l))+'</textarea><div id="e_err"></div><div style="display:flex;gap:8px;margin-top:16px"><button class="btn block" id="e_save">Save changes</button><button class="btn out block" id="e_x">Cancel</button></div>');
  $("#e_x",m).onclick=function(){m.remove()};
  $("#e_save",m).onclick=async function(){
    var t=$("#e_t",m).value.trim(),p=$("#e_p",m).value.trim(),ph=$("#e_ph",m).value.trim(),d=$("#e_d",m).value.trim();
    var bad=t.length<3?"Title is too short.":(p!==""&&(isNaN(+p)||+p<0))?"Price must be a number.":!/^\+?[0-9 ]{9,15}$/.test(ph)?"Invalid phone number.":d.length<10?"Description is too short.":"";
    if(bad){$("#e_err",m).innerHTML='<div class="msg err">'+bad+'</div>';return}
    var nc=isJ?"":$("#e_cd",m).value;
    var patch={title:t,category:$("#e_cat",m).value,price:p===""?null:+p,location:$("#e_l",m).value,phone:ph,description:d};
    if(isJ){patch.company=$("#e_c",m).value.trim();patch.type=$("#e_ty",m).value}else patch.type=nc;
    var patchOnce=async function(pt){var rows=await api("/rest/v1/listings?id=eq."+l.id,{method:"PATCH",headers:{"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify(pt)});if(!rows||!rows.length)throw new Error("Not permitted, or the ad no longer exists.")};
    try{
      try{await patchOnce(patch)}catch(e1){if(!isJ&&nc&&e1.code==="23514"){patch.type="";patch.description="Condition: "+nc+"\n"+d;await patchOnce(patch)}else throw e1}
      CACHE.pub=null;toast("Changes saved");m.remove();render();
    }catch(e){$("#e_err",m).innerHTML='<div class="msg err">'+esc(errMsg(e))+'</div>'}
  };
}
function modal(html){var m=document.createElement("div");m.className="modal";m.innerHTML="<div>"+html+"</div>";m.onclick=function(e){if(e.target===m)m.remove()};document.body.appendChild(m);return m}

async function patchListing(id,patch,okMsg){
  try{
    var rows=await api("/rest/v1/listings?id=eq."+id,{method:"PATCH",headers:{"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify(patch)});
    if(!rows||!rows.length)throw new Error("Not permitted, or the ad no longer exists.");
    CACHE.pub=null;toast(okMsg);render();return true;
  }catch(e){toast(errMsg(e));return false}
}

function rejectModal(id){
  var m=modal('<h2>Reject ad</h2><label>Reason (shown to admin only)</label><input id="r_r" maxlength="120" placeholder="e.g. Unclear photos"><div style="display:flex;gap:8px;margin-top:16px"><button class="btn red block" id="r_ok">Reject</button><button class="btn ghost block" id="r_x">Cancel</button></div>');
  $("#r_x",m).onclick=function(){m.remove()};
  $("#r_ok",m).onclick=async function(){var r=$("#r_r",m).value.trim();if(await patchListing(id,{status:"rejected",rejection_reason:r,featured:false,reviewed_at:new Date().toISOString()},"Ad rejected"))m.remove()};
}

function confirmBox(text,yes){
  var m=modal('<h2>Are you sure?</h2><p>'+esc(text)+'</p><div style="display:flex;gap:8px"><button class="btn red block" id="c_y">Yes</button><button class="btn ghost block" id="c_n">Cancel</button></div>');
  $("#c_n",m).onclick=function(){m.remove()};$("#c_y",m).onclick=function(){m.remove();yes()};
}

/* banner admin actions */
async function uploadBannerImage(blob){
  var id=uuid();await api("/storage/v1/object/banners/"+id+".jpg",{method:"POST",headers:{"Content-Type":"image/jpeg","x-upsert":"false","cache-control":"max-age=31536000"},body:blob});
  return SB.url+"/storage/v1/object/public/banners/"+id+".jpg";
}
async function removeBannerFile(url){var p=url&&url.split("/banners/")[1];if(p){try{await api("/storage/v1/object/banners",{method:"DELETE",headers:JSONH,body:JSON.stringify({prefixes:[p]})})}catch(e){}}}
async function saveBanner(p,existing,errBox,done){
  var title=$("#"+p+"t").value.trim(),sub=$("#"+p+"s").value.trim(),btn=$("#"+p+"b").value.trim(),link=$("#"+p+"l").value,file=$("#"+p+"f").files[0];
  var bad=title.length<2&&!(file||(existing&&existing.image_url))?"Add a headline, or choose a banner image.":(btn&&!link)?"A button needs a page to open. Choose one or clear the button text.":"";
  if(bad){errBox.innerHTML='<div class="msg err">'+esc(bad)+'</div>';return}
  errBox.innerHTML='<div class="msg ok">Saving…</div>';
  try{
    if(title.length<2)title=IMGONLY;var payload={title:title,subtitle:sub,button_text:link?btn:"",link:link};
    if(file){var c=await compress(file,1600,.8,5*1024*1024);payload.image_url=await uploadBannerImage(c.blob);URL.revokeObjectURL(c.url)}
    if(existing){
      var rows=await api("/rest/v1/banners?id=eq."+existing.id,{method:"PATCH",headers:{"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify(payload)});
      if(!rows||!rows.length)throw new Error("Not permitted.");
      if(file&&existing.image_url)removeBannerFile(existing.image_url);
    }else{
      payload.sort_order=(CACHE.bnAdm||[]).reduce(function(m,x){return Math.max(m,x.sort_order)},-1)+1;payload.is_active=true;
      await api("/rest/v1/banners",{method:"POST",headers:{"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify(payload)});
    }
    CACHE.bn=null;toast(existing?"Banner saved":"Banner added");if(done)done();render();
  }catch(e){errBox.innerHTML='<div class="msg err">'+esc(errMsg(e))+'</div>'}
}
async function moveBanner(id,dir){
  var rows=(CACHE.bnAdm||[]).slice(),i=rows.map(function(x){return x.id}).indexOf(id),j=i+dir;if(i<0||j<0||j>=rows.length)return;
  var t=rows[i];rows[i]=rows[j];rows[j]=t;
  await Promise.all(rows.map(function(r,k){return r.sort_order===k?null:api("/rest/v1/banners?id=eq."+r.id,{method:"PATCH",headers:{"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({sort_order:k})})}));
  CACHE.bn=null;render();
}

async function adminClick(e){
  var t=e.target.closest("[data-a],[data-tab]");if(!t)return;
  if(t.hasAttribute("data-tab")){A.tab=t.getAttribute("data-tab");A.q="";A.st="";A.kind="";drawAdm();return}
  var a=t.getAttribute("data-a"),id=t.getAttribute("data-id");e.preventDefault();
  var find=function(){return(CACHE.adm||[]).filter(function(x){return x.id===id})[0]},findB=function(){return(CACHE.bnAdm||[]).filter(function(x){return x.id===id})[0]};
  try{
    if(a==="menu"){$("#aside").classList.toggle("open");$("#aov").classList.toggle("open")}
    else if(a==="logout"){await signOut();location.hash="#/admin/login";toast("Logged out")}
    else if(a==="approve")patchListing(id,{status:"approved",rejection_reason:"",reviewed_at:new Date().toISOString()},"Ad approved and now live");
    else if(a==="reject")rejectModal(id);
    else if(a==="feature"){var l=find();if(l)patchListing(id,{featured:!l.featured},l.featured?"Removed from featured":"Marked as featured")}
    else if(a==="edit"){var x=find();if(x)editModal(x)}
    else if(a==="del")confirmBox("This ad and its photos will be deleted permanently.",async function(){
      try{var x2=find(),rows=await api("/rest/v1/listings?id=eq."+id,{method:"DELETE",headers:{Prefer:"return=representation"}});
        if(!rows||!rows.length)throw new Error("Not permitted, or the ad no longer exists.");
        var paths=((x2&&x2.images)||[]).map(function(u){return u.split("/listing-images/")[1]}).filter(Boolean);
        if(paths.length){try{await api("/storage/v1/object/listing-images",{method:"DELETE",headers:JSONH,body:JSON.stringify({prefixes:paths})})}catch(e2){}}
        CACHE.pub=null;toast("Deleted");render()}catch(e3){toast(errMsg(e3))}});
    else if(a==="bn-add")await saveBanner("n_",null,$("#n_err"));
    else if(a==="bn-edit"){var b=findB();if(!b)return;var m=modal('<h2>Edit banner</h2>'+bnForm("m_",b)+'<div id="m_err"></div><div style="display:flex;gap:8px;margin-top:16px"><button class="btn block" id="m_ok">Save</button><button class="btn ghost block" id="m_x">Cancel</button></div>');
      $("#m_x",m).onclick=function(){m.remove()};$("#m_ok",m).onclick=function(){saveBanner("m_",b,$("#m_err",m),function(){m.remove()})}}
    else if(a==="bn-up")await moveBanner(id,-1);
    else if(a==="bn-down")await moveBanner(id,1);
    else if(a==="bn-toggle"){var b2=findB();if(b2){await api("/rest/v1/banners?id=eq."+id,{method:"PATCH",headers:{"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({is_active:!b2.is_active})});CACHE.bn=null;toast(b2.is_active?"Banner hidden":"Banner showing");render()}}
    else if(a==="bn-del")confirmBox("This banner will be deleted permanently.",async function(){
      try{var b3=findB(),rr=await api("/rest/v1/banners?id=eq."+id,{method:"DELETE",headers:{Prefer:"return=representation"}});if(!rr||!rr.length)throw new Error("Not permitted.");if(b3)removeBannerFile(b3.image_url);CACHE.bn=null;toast("Banner deleted");render()}catch(e5){toast(errMsg(e5))}});
    else if(a==="addcat"){var k=t.getAttribute("data-k"),n=$("#nc_"+k).value.trim();if(n.length<2){toast("Enter a category name");return}
      try{await api("/rest/v1/categories",{method:"POST",headers:{"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({kind:k,name:n,sort_order:50})});CACHE.cats=null;render()}
      catch(e4){toast(e4.code==="23505"?"That category already exists.":errMsg(e4))}}
    else if(a==="delcat"){
      var cr=CACHE.catsRaw.filter(function(x){return x.id===id})[0];
      if(cr&&CACHE.catsRaw.filter(function(x){return x.kind===cr.kind}).length<=1){toast("Keep at least one category");return}
      var rr2=await api("/rest/v1/categories?id=eq."+id,{method:"DELETE",headers:{Prefer:"return=representation"}});if(!rr2||!rr2.length)throw new Error("Not permitted.");CACHE.cats=null;render()}
    else if(a==="chpw"){var p1=$("#np").value,p2=$("#np2").value,er=$("#perr2");
      if(p1.length<8)er.innerHTML='<div class="msg err">Password must be at least 8 characters.</div>';
      else if(p1!==p2)er.innerHTML='<div class="msg err">Passwords do not match.</div>';
      else{await api("/auth/v1/user",{method:"PUT",headers:JSONH,body:JSON.stringify({password:p1})});er.innerHTML='<div class="msg ok">Password updated.</div>';$("#np").value="";$("#np2").value=""}}
    else if(a==="export"){var blob=new Blob([JSON.stringify(CACHE.adm||[],null,1)],{type:"application/json"}),u=URL.createObjectURL(blob),an=document.createElement("a");an.href=u;an.download="mg-marketplace-backup.json";document.body.appendChild(an);an.click();an.remove();setTimeout(function(){URL.revokeObjectURL(u)},3000);toast("Backup downloaded")}
  }catch(ex){toast(errMsg(ex));var pe=$("#perr2");if(pe&&a==="chpw")pe.innerHTML='<div class="msg err">'+esc(errMsg(ex))+'</div>'}
}



/* ================= LAYOUT & ROUTER ================= */
function layout(content,path){
  var on=function(p){return p==="/"?path==="/":path.indexOf(p)===0};
  var nav=[["/","Home"],["/products","Products"],["/jobs","Jobs"],["/about","About"],["/contact","Contact"]];
  var searchKind=path.indexOf("/jobs")===0?"job":"product";
  var brand='<a class="brand" href="#/"><img src="'+LOGO+'" alt="MG MARKETPLACE logo"><span class="brand-t"><b>MG MARKETPLACE</b><small>BUY • SELL • FIND JOBS</small></span></a>';
  return'<div class="top"><div class="wrap"><div class="g"><a href="tel:+233539512387">'+ic("phone",13)+BRAND.phone+'</a><a href="mailto:'+BRAND.email+'">'+ic("mail",13)+BRAND.email+'</a></div><div class="g"><a class="dl" href="'+APK.url+'" download>'+ic("download",13)+'Download App</a><a href="#/about">About us</a><a href="#/contact">Contact</a><a href="#/privacy">Privacy</a></div></div></div>'+
  '<header class="hd"><div class="wrap hd-in"><button class="burger" id="burger" aria-label="Open menu">'+ic("menu",26)+'</button>'+brand+
  '<form class="hsearch" id="hform" role="search"><select id="hkind" aria-label="Search in"><option value="product"'+(searchKind==="product"?" selected":"")+'>Products</option><option value="job"'+(searchKind==="job"?" selected":"")+'>Jobs</option></select><input id="hq" placeholder="Search for products or jobs" aria-label="Search" value="'+esc(F[searchKind].q)+'"><button type="submit">'+ic("search",18)+'<span>Search</span></button></form>'+
  '<div class="hd-act"><a class="btn out dl" href="'+APK.url+'" download>'+ic("download",17)+'Download App</a><a class="btn gold" href="#/post">'+ic("plus",17)+'Post an Ad</a><a class="btn gold sm mpost" href="#/post">'+ic("plus",15)+'Post</a></div></div></header>'+
  '<nav class="nv"><div class="wrap">'+nav.map(function(n){return'<a href="#'+n[0]+'" class="'+(on(n[0])?"on":"")+'">'+n[1]+'</a>'}).join("")+'<span class="r">'+ic("shield",15)+'Every advertisement is reviewed before it goes live</span></div></nav>'+
  '<div class="drawer" id="drawer"><div class="ov" data-close="1"></div><div class="pn"><div class="ph">'+brand+'<button class="burger" style="display:block" data-close="1" aria-label="Close menu">'+ic("x",24)+'</button></div>'+
  [["/","Home","house"],["/products","Products","bag"],["/jobs","Jobs","brief"],["/post","Post an Ad","plus"],["/about","About us","users"],["/contact","Contact","phone"],["/privacy","Privacy policy","shield"],["/terms","Terms of use","clip"]].map(function(n){return'<a class="l" href="#'+n[0]+'">'+ic(n[2],18)+n[1]+'</a>'}).join("")+'<a class="l dl" href="'+APK.url+'" download>'+ic("download",18)+'Download App (Android)</a>'+'<p class="small muted" style="margin-top:16px">'+BRAND.phone+'<br>'+BRAND.email+'</p></div></div>'+
  '<main>'+content+'</main>'+
  '<footer class="ftr"><div class="wrap ftr-in"><div>'+brand+'<p>An online marketplace for Ghana. Buy, sell and find jobs in one place, free and without creating an account.</p></div><div><h4>Marketplace</h4><a href="#/products">Products</a><a href="#/jobs">Jobs</a><a href="#/post/product">Post a product</a><a href="#/post/job">Post a job</a><a class="dl" href="'+APK.url+'" download>Download the app</a></div><div><h4>Company</h4><a href="#/about">About us</a><a href="#/contact">Contact</a><a href="#/privacy">Privacy policy</a><a href="#/terms">Terms of use</a></div><div class="ct"><h4>Get in touch</h4><a href="tel:+233539512387">'+ic("phone",15)+BRAND.phone+'</a><a href="'+esc(wa(BRAND.phone,"Hello MG MARKETPLACE"))+'" target="_blank" rel="noopener">'+ic("chat",15)+'WhatsApp</a><a href="mailto:'+BRAND.email+'">'+ic("mail",15)+BRAND.email+'</a></div></div>'+
  '<div class="ftr-b"><div class="wrap"><span>© '+new Date().getFullYear()+' MG MARKETPLACE. Owned by '+BRAND.owner+'. Powered by '+BRAND.tech+'.</span><a href="#/admin/login">Admin login</a></div></div></footer>'+
  '<nav class="bnav" aria-label="Main"><a href="#/" class="'+(path==="/"?"on":"")+'">'+ic("house",22)+'Home</a><a href="#/products" class="'+(on("/products")?"on":"")+'">'+ic("bag",22)+'Products</a><a href="#/post" class="fab"><span>'+ic("plus",22)+'</span>Post</a><a href="#/jobs" class="'+(on("/jobs")?"on":"")+'">'+ic("brief",22)+'Jobs</a><button id="bmenu" type="button">'+ic("menu",22)+'Menu</button></nav>';
}
function bindShell(){
  var f=$("#hform");
  if(f){
    $("#hkind").onchange=function(){$("#hq").value=F[this.value].q};
    f.onsubmit=function(e){e.preventDefault();var k=$("#hkind").value;F[k].q=$("#hq").value;F[k].cat="";F[k].n=24;var t=k==="job"?"#/jobs":"#/products";if(location.hash===t)render();else location.hash=t};
  }
  var d=$("#drawer");if(!d)return;
  var tog=function(o){d.classList.toggle("open",o)};
  var b=$("#burger"),m=$("#bmenu");if(b)b.onclick=function(){tog(true)};if(m)m.onclick=function(){tog(true)};
  d.onclick=function(e){if(e.target.closest("[data-close]")||e.target.closest("a"))tog(false)};
}
var RID=0;
function render(){
  var rid=++RID,h=(location.hash||"#/").replace(/^#/,"")||"/",path=h.split("?")[0]||"/",m,job=null,bind=null,isAdm=path.indexOf("/admin")===0;
  if(path==="/"){job=pHome;bind=bindHome}
  else if(path==="/products"){job=function(){return pBrowse("product")};bind=function(){bindBrowse("product")}}
  else if(path==="/jobs"){job=function(){return pBrowse("job")};bind=function(){bindBrowse("job")}}
  else if((m=path.match(/^\/item\/([\w-]+)$/))){job=function(){return pDetail(m[1])};bind=bindDetail}
  else if((m=path.match(/^\/post(?:\/(job|product))?$/))){if(m[1]&&m[1]!==postState.kind){postState.kind=m[1];postState.imgs=[]}job=pPost;bind=bindPost}
  else if(path==="/admin/login"){if(isAdmin()){location.hash="#/admin";return}job=async function(){return pAdminLogin()};bind=bindLogin}
  else if(path==="/admin"){if(!isAdmin()){location.hash="#/admin/login";return}job=pAdmin;bind=bindAdm}
  else if(/^\/(about|contact|privacy|terms)$/.test(path)){job=async function(){return pStatic(path.slice(1))}}
  else{job=async function(){return emptyBox("search","Page not found","The page you are looking for does not exist.",'<a class="btn" href="#/">Back to home</a>')}}
  clearInterval(bnTimer);
  document.body.classList.toggle("has-dbar",/^\/item\//.test(path));
  $("#app").innerHTML=isAdm?'<div id="pg">'+loading()+'</div>':layout('<div class="wrap page" id="pg">'+loading()+'</div>',path);
  if(!isAdm)bindShell();
  job().then(function(html){
    if(rid!==RID)return;
    if(path==="/admin"&&!html)return;
    $("#pg").innerHTML=html;if(bind)bind();
  }).catch(function(e){
    if(rid!==RID)return;
    $("#pg").innerHTML=failBox(e);var r=$("#retry");if(r)r.onclick=render;
  });
}
document.addEventListener("click",function(e){
  var t=e.target.closest("[data-a]");if(!t)return;
  if(t.getAttribute("data-a")==="share"){
    e.preventDefault();var u=location.href,ti=document.title;
    if(navigator.share){navigator.share({title:ti,url:u}).catch(function(){})}
    else if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(u).then(function(){toast("Link copied")},function(){toast(u)})}
    else toast(u);
    return;
  }
  if(e.target.closest(".adm-shell"))adminClick(e);
});
document.addEventListener("click",function(e){var t=e.target.closest("[data-tab]");if(t&&e.target.closest(".adm-shell"))adminClick(e)});
window.addEventListener("hashchange",function(){render();window.scrollTo(0,0)});

/* ================= START SCREEN ================= */
function intro(){
  if(store.sget("mgm_intro"))return;store.sset("mgm_intro","1");
  var o=document.createElement("div");o.className="intro";
  o.innerHTML='<img src="'+LOGO+'" alt=""><b>MG MARKETPLACE</b><small>BUY • SELL • FIND JOBS</small><div class="bar2"><i></i></div>';
  document.body.appendChild(o);
  var out=function(){o.classList.add("out");setTimeout(function(){o.remove()},450)};
  o.onclick=out;setTimeout(out,1100);
}
function start(){
  if(/; wv\)|MGApp/i.test(navigator.userAgent))document.documentElement.classList.add("is-app");
  ["mgm_listings","mgm_cats","mgm_seeded","mgm_pw"].forEach(function(k){store.del(k)});
  render();intro();
}
window.addEventListener("error",function(e){var f=$("#fatal");if(f&&!$("#app").innerHTML){f.style.display="block";f.innerHTML="<h2>MG MARKETPLACE</h2><p>Something went wrong: "+esc(e.message)+"</p><p><button onclick=\"location.reload()\">Reload</button></p>"}});
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start);else start();

