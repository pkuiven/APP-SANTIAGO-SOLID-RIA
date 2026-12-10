// Santiago Solidária — JavaScript principal (versão corrigida e resiliente)
const USERS_KEY = "ss_users_v1";
const REQUESTS_KEY = "ss_requests_v1";
const SESSION_KEY = "ss_session_v1";
const SANTIAGO = [-29.1917, -54.8672];
let overviewMap = null;
let requestMap = null;
let requestMarker = null;
let toastTimer = null;

const $ = (selector, scope=document) => scope.querySelector(selector);
const $$ = (selector, scope=document) => [...scope.querySelectorAll(selector)];
const on = (selector, event, handler) => $(selector)?.addEventListener(event, handler);
const read = (key, fallback=[]) => {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch (error) {
    console.warn(`Não foi possível ler ${key} do armazenamento local.`, error);
    return fallback;
  }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch (error) { console.error('Não foi possível salvar os dados neste navegador.', error); toast('O navegador bloqueou o armazenamento. Ative os dados locais e tente novamente.'); return false; }
};
const users = () => read(USERS_KEY, []);
const requests = () => read(REQUESTS_KEY, []);
const session = () => read(SESSION_KEY, null);
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const fmtDate = value => new Date(value).toLocaleString("pt-BR", {dateStyle:"short", timeStyle:"short"});
const iconFor = category => { const first = Array.isArray(category) ? category[0] : category; return ({Granizo:"cloud-hail",Alagamento:"cloud-rain",Vendaval:"wind","Danos estruturais":"house-line",Mantimentos:"basket",Outro:"first-aid-kit"}[first] || "clipboard-text"); };\nconst categoryNames = category => (Array.isArray(category) ? category : [category]).filter(Boolean);\nconst categoryLabel = category => categoryNames(category).map(esc).join(", ");
const statusClass = status => ({ "Recebida":"", "Em verificação":"verification", "Em atendimento":"attending", "Concluída":"done" }[status] || "");
function toast(message){const el=$("#toast");if(!el){console.info(message);return;}el.textContent=message;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),3000);}
function showPage(name){
  $$(".page").forEach(p=>p.classList.remove("active"));
  const page=$("#page-"+name); if(page) page.classList.add("active");
  $("#mainNav")?.classList.remove("open");
  window.scrollTo({top:0,behavior:"smooth"});
  if(name==="dashboard"){setupDashboard();showTab("overview");}
}
function showTab(tab){
  $$(".dash-tab").forEach(el=>el.classList.remove("active"));
  $("#tab-"+tab)?.classList.add("active");
  $$(".side-link[data-tab]").forEach(el=>el.classList.toggle("selected",el.dataset.tab===tab));
  if(tab==="overview"){renderOverview();setTimeout(()=>overviewMap?.invalidateSize(),100);}
  if(tab==="new-request"){setTimeout(initRequestMap,120);}
  if(tab==="requests") renderRequests();
  if(tab==="volunteers") renderVolunteerRequests();
}
function currentUser(){const s=session();return s ? users().find(u=>u.id===s.userId) : null;}
function setupDashboard(){
  const user=currentUser(); if(!user){showPage("login");return;}
  $("#welcomeTitle").textContent=`Olá, ${user.name.split(" ")[0]}!`;
  $("#userName").textContent=user.name;
  $("#userRole").textContent=user.role==="voluntario"?"Voluntário":user.role==="ambos"?"Morador e voluntário":"Morador";
  $("#userAvatar").textContent=user.name.trim().charAt(0).toUpperCase();
  $$(".volunteer-only").forEach(el=>el.style.display=["voluntario","ambos"].includes(user.role)?"flex":"none");
  renderOverview();
}
function renderOverview(){
  const list=requests();
  $("#statTotal").textContent=list.length;
  $("#statWaiting").textContent=list.filter(r=>r.status==="Recebida"||r.status==="Em verificação").length;
  $("#statDone").textContent=list.filter(r=>r.status==="Concluída").length;
  const recent=[...list].sort((a,b)=>b.createdAt-a.createdAt).slice(0,4);
  $("#recentRequests").innerHTML=recent.length?recent.map(r=>requestCard(r,true)).join(""):emptyState("Ainda não há pedidos","Quando uma solicitação for criada, ela aparecerá aqui.");
  initOverviewMap();
}
function initOverviewMap(){
  if(!window.L || !$("#overviewMap"))return;
  if(!overviewMap){overviewMap=L.map("overviewMap").setView(SANTIAGO,13);addTiles(overviewMap);}
  setTimeout(()=>overviewMap.invalidateSize(),80);
  overviewMap.eachLayer(layer=>{if(layer instanceof L.Marker)overviewMap.removeLayer(layer);});
  requests().forEach(r=>{
    if(typeof r.lat!=="number"||typeof r.lng!=="number")return;
    L.marker([r.lat,r.lng],{icon:redLocationIcon()}).addTo(overviewMap).bindPopup(`<b>${categoryLabel(r.category)}</b><br>${esc(r.status)}<br>${esc(r.description.slice(0,100))}`);
  });
}
function redLocationIcon(){return L.divIcon({className:"ss-marker-wrap",html:'<span class="ss-location-marker" aria-label="Localização marcada"></span>',iconSize:[26,26],iconAnchor:[13,13],popupAnchor:[0,-13]});}\nfunction addTiles(map){
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>'}).addTo(map);
}
function initRequestMap(){
  if(!window.L||!$("#requestMap")||requestMap)return;
  requestMap=L.map("requestMap").setView(SANTIAGO,14);addTiles(requestMap);
  requestMap.on("click",e=>setRequestMarker(e.latlng));
  setTimeout(()=>requestMap.invalidateSize(),100);
}
function setRequestMarker(latlng){
  if(!requestMap)return;
  if(requestMarker)requestMarker.setLatLng(latlng);
  else requestMarker=L.marker(latlng,{draggable:true}).addTo(requestMap);
  requestMarker.on("dragend",()=>updateCoords(requestMarker.getLatLng()));
  updateCoords(latlng);
}
function updateCoords(p){$("#requestLat").value=p.lat;$("#requestLng").value=p.lng;}
function emptyState(title,desc){return `<div class="empty-state"><i class="ph ph-tray"></i><b>${esc(title)}</b><p>${esc(desc)}</p></div>`;}
function requestCard(r,compact=false){
  const user=users().find(u=>u.id===r.userId);
  const status=r.status||"Recebida";
  const isVolunteer=["voluntario","ambos"].includes(currentUser()?.role);
  const canUpdate=isVolunteer;
  return `<article class="request-item">
    <div class="request-top"><div class="request-category"><span class="request-icon"><i class="ph ph-${iconFor(r.category)}"></i></span><span><b>${categoryLabel(r.category)}</b><small>${esc(user?.name||"Usuário")} · ${fmtDate(r.createdAt)}</small></span></div><span class="status-pill ${statusClass(status)}">${esc(status)}</span></div>
    <p class="request-desc">${esc(r.description)}</p>
    <div class="request-meta"><span><i class="ph ph-users"></i>${esc(r.people)} pessoa(s)</span><span><i class="ph ph-map-pin"></i>${Number(r.lat).toFixed(4)}, ${Number(r.lng).toFixed(4)}</span><span><i class="ph ph-wheelchair"></i>Assistência: ${esc(r.special||"Não informado")}</span></div>
    ${!compact?`<div class="request-actions"><button class="mini-btn" onclick="focusRequest(${Number(r.id)})"><i class="ph ph-map-pin"></i> Ver no mapa</button>${canUpdate?`<label style="font-size:10px;color:#718397">Atualizar status <select onchange="updateStatus(${Number(r.id)},this.value)"><option ${status==="Recebida"?"selected":""}>Recebida</option><option ${status==="Em verificação"?"selected":""}>Em verificação</option><option ${status==="Em atendimento"?"selected":""}>Em atendimento</option><option ${status==="Concluída"?"selected":""}>Concluída</option></select></label>`:""}</div>`:""}
  </article>`;
}
function renderRequests(){
  const query=($("#requestSearch")?.value||"").toLowerCase();
  const status=$("#statusFilter")?.value||"";
  const list=requests().filter(r=>(!status||r.status===status)&&(`${categoryNames(r.category).join(" ")} ${r.description}`).toLowerCase().includes(query)).sort((a,b)=>b.createdAt-a.createdAt);
  $("#allRequests").innerHTML=list.length?list.map(r=>requestCard(r)).join(""):emptyState("Nenhum pedido encontrado","Tente mudar os filtros ou registre uma nova solicitação.");
}
function renderVolunteerRequests(){
  const list=[...requests()].sort((a,b)=>({Recebida:0,"Em verificação":1,"Em atendimento":2,Concluída:3}[a.status]-({Recebida:0,"Em verificação":1,"Em atendimento":2,Concluída:3}[b.status])));
  $("#volunteerRequests").innerHTML=list.length?list.map(r=>requestCard(r)).join(""):emptyState("Nenhuma solicitação disponível","Novos pedidos da comunidade aparecerão aqui.");
}
function updateStatus(id,status){
  const list=requests();const item=list.find(r=>r.id===id);if(!item)return;
  item.status=status;item.updatedAt=Date.now();item.updatedBy=currentUser()?.name||"Voluntário";write(REQUESTS_KEY,list);
  toast("Status atualizado.");renderVolunteerRequests();renderOverview();
}
function focusRequest(id){
  const r=requests().find(x=>x.id===id);if(!r)return;
  showTab("overview");setTimeout(()=>{if(overviewMap){overviewMap.setView([r.lat,r.lng],16);L.popup().setLatLng([r.lat,r.lng]).setContent(`<b>${categoryLabel(r.category)}</b><br>${esc(r.status)}`).openOn(overviewMap);}},150);
}
window.updateStatus=updateStatus;window.focusRequest=focusRequest;

document.addEventListener("click",e=>{
  const pageBtn=e.target.closest("[data-page]");if(pageBtn){e.preventDefault();showPage(pageBtn.dataset.page);return;}
  const tabBtn=e.target.closest("[data-tab]");if(tabBtn){e.preventDefault();showTab(tabBtn.dataset.tab);return;}
  const scrollBtn=e.target.closest("[data-scroll]");if(scrollBtn){e.preventDefault();showPage("home");setTimeout(()=>document.getElementById(scrollBtn.dataset.scroll)?.scrollIntoView({behavior:"smooth"}),80);}
});
$("#mobileMenu").addEventListener("click",()=>$("#mainNav").classList.toggle("open"));
on("#registerForm","submit",async e=>{
  e.preventDefault();const form=e.currentTarget;const data=new FormData(form);
  const name=String(data.get("name")).trim();const password=String(data.get("password"));
  if(users().some(u=>u.name.toLowerCase()===name.toLowerCase())){toast("Já existe uma conta com esse nome.");return;}
  let avatar="";
  const file=data.get("avatar");
  if(file&&file.size){if(file.size>500000){toast("A foto deve ter no máximo 500 KB.");return;}avatar=await fileToDataURL(file);}
  const user={id:Date.now(),name,street:data.get("street"),number:data.get("number"),neighborhood:data.get("neighborhood"),phone:data.get("phone"),password,role:data.get("role"),avatar};
  const list=users();list.push(user);write(USERS_KEY,list);write(SESSION_KEY,{userId:user.id});form.reset();toast("Conta criada com sucesso!");showPage("dashboard");
});
function fileToDataURL(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});}
on("#loginForm","submit",e=>{
  e.preventDefault();const data=new FormData(e.currentTarget);const name=String(data.get("name")).trim();const password=String(data.get("password"));
  const user=users().find(u=>u.name.toLowerCase()===name.toLowerCase()&&u.password===password);
  if(!user){toast("Nome ou senha incorretos.");return;}
  write(SESSION_KEY,{userId:user.id});e.currentTarget.reset();showPage("dashboard");
});
on("#logoutBtn","click",()=>{localStorage.removeItem(SESSION_KEY);showPage("home");toast("Você saiu da conta.");});
on("#requestForm","submit",e=>{
  e.preventDefault();const user=currentUser();if(!user){showPage("login");return;}
  const data=new FormData(e.currentTarget);const lat=Number(data.get("lat")),lng=Number(data.get("lng"));
  if(!lat||!lng){toast("Marque a localização no mapa antes de enviar.");return;}
  const selectedCategories=data.getAll("category");\n  if(!selectedCategories.length){toast("Selecione pelo menos uma categoria.");return;}\n  const item={id:Date.now(),userId:user.id,category:selectedCategories,description:String(data.get("description")).trim(),people:Number(data.get("people")),special:data.get("special"),lat,lng,status:"Recebida",createdAt:Date.now()};
  const list=requests();list.push(item);write(REQUESTS_KEY,list);e.currentTarget.reset();
  if(requestMarker){requestMap.removeLayer(requestMarker);requestMarker=null;}
  $("#requestLat").value="";$("#requestLng").value="";toast("Solicitação registrada!");showTab("requests");
});
on("#requestSearch","input",renderRequests);
on("#statusFilter","change",renderRequests);

// Keep map tiles and controls usable after changing tabs or screen orientation.
window.addEventListener("resize",()=>{overviewMap?.invalidateSize();requestMap?.invalidateSize();});
if(session()&&currentUser())showPage("dashboard");else showPage("home");
