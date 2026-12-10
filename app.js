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
const iconFor = category => { const first = Array.isArray(category) ? category[0] : category; return ({Granizo:"cloud-hail",Alagamento:"cloud-rain",Vendaval:"wind","Danos estruturais":"house-line",Mantimentos:"basket",Outro:"first-aid-kit"}[first] || "clipboard-text"); };
const categoryNames = category => (Array.isArray(category) ? category : [category]).filter(Boolean);
const categoryLabel = category => categoryNames(category).map(esc).join(", ");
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
  renderUserAvatar(user);

  $$(".volunteer-only").forEach(el=>el.style.display=["voluntario","ambos"].includes(user.role)?"flex":"none");
  renderOverview();
}
function renderUserAvatar(user){
  const el=$("#userAvatar");if(!el)return;
  el.replaceChildren();
  if(user.avatar){
    const img=document.createElement("img");
    img.src=user.avatar;img.alt="Foto de perfil de "+user.name;
    img.onerror=()=>{el.textContent=user.name.trim().charAt(0).toUpperCase();};
    el.appendChild(img);
  }else{
    el.textContent=user.name.trim().charAt(0).toUpperCase();
  }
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
    // Chamados concluídos permanecem no histórico, mas não exibem mais sinalizador no mapa.
    if(r.status==="Concluída")return;
    if(typeof r.lat!=="number"||typeof r.lng!=="number")return;
    L.marker([r.lat,r.lng],{icon:statusLocationIcon(r.status)}).addTo(overviewMap).bindPopup(`<b>${categoryLabel(r.category)}</b><br>${esc(r.status)}<br>${esc(r.description.slice(0,100))}`);
  });
}
function statusLocationIcon(status){const state=statusClass(status);return L.divIcon({className:"ss-marker-wrap",html:`<span class="ss-location-marker ${state}" aria-label="Localização: ${esc(status||"Recebida")}"></span>`,iconSize:[26,26],iconAnchor:[13,13],popupAnchor:[0,-13]});}
function addTiles(map){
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
  const me=currentUser();
  const isVolunteer=["voluntario","ambos"].includes(me?.role);
  const isOwner=me?.id===r.userId;
  const isAcceptedByMe=Boolean(r.acceptedById&&r.acceptedById===me?.id);
  const isAcceptedByOther=Boolean(r.acceptedById&&r.acceptedById!==me?.id);
  const canAccept=isVolunteer&&!isOwner&&!r.acceptedById&&!["Concluída"].includes(status);
  const canUpdate=isVolunteer&&isAcceptedByMe;
  const volunteerLabel=r.acceptedBy||"um voluntário";
  const actions=!compact?`<div class="request-actions">
    <button class="mini-btn" onclick="focusRequest(${Number(r.id)})"><i class="ph ph-map-pin"></i> Ver no mapa</button>
    ${canAccept?`<button class="btn btn-primary btn-accept" onclick="acceptRequest(${Number(r.id)})"><i class="ph ph-hand-heart"></i> Aceitar chamado</button>`:""}
    ${canUpdate?`<label class="status-control">Atualizar andamento <select onchange="updateStatus(${Number(r.id)},this.value)"><option ${status==="Em atendimento"?"selected":""} value="Em atendimento">Em atendimento</option><option ${status==="Concluída"?"selected":""} value="Concluída">Concluir chamado</option></select></label>`:""}
    ${isAcceptedByOther&&isVolunteer?`<span class="claimed-label"><i class="ph ph-user-check"></i> Em atendimento por ${esc(volunteerLabel)}</span>`:""}
    ${isAcceptedByMe?`<span class="claimed-label mine"><i class="ph ph-check-circle"></i> Você está ajudando neste chamado</span>`:""}
    ${isOwner&&r.acceptedBy?`<span class="claimed-label"><i class="ph ph-user-check"></i> Voluntário: ${esc(r.acceptedBy)}</span>`:""}
  </div>`:"";
  return `<article class="request-item ${status==="Concluída"?"request-completed":""}">
    <div class="request-top"><div class="request-category"><span class="request-icon"><i class="ph ph-${iconFor(r.category)}"></i></span><span><b>${categoryLabel(r.category)}</b><small>${esc(user?.name||"Usuário")} · ${fmtDate(r.createdAt)}</small></span></div><span class="status-pill ${statusClass(status)}">${esc(status)}</span></div>
    <p class="request-desc">${esc(r.description)}</p>
    <div class="request-meta"><span><i class="ph ph-users"></i>${esc(r.people)} pessoa(s)</span><span><i class="ph ph-map-pin"></i>${Number(r.lat).toFixed(4)}, ${Number(r.lng).toFixed(4)}</span><span><i class="ph ph-wheelchair"></i>Assistência: ${esc(r.special||"Não informado")}</span></div>
    ${actions}
  </article>`;
}
function renderRequests(){
  const query=($("#requestSearch")?.value||"").toLowerCase();
  const status=$("#statusFilter")?.value||"";
  const list=requests().filter(r=>(!status||r.status===status)&&(`${categoryNames(r.category).join(" ")} ${r.description}`).toLowerCase().includes(query)).sort((a,b)=>b.createdAt-a.createdAt);
  $("#allRequests").innerHTML=list.length?list.map(r=>requestCard(r)).join(""):emptyState("Nenhum pedido encontrado","Tente mudar os filtros ou registre uma nova solicitação.");
}
function renderVolunteerRequests(){
  const me=currentUser();
  if(!me||!["voluntario","ambos"].includes(me.role)){
    $("#volunteerRequests").innerHTML=emptyState("Área exclusiva para voluntários","Entre com uma conta cadastrada como voluntário para aceitar chamados.");
    return;
  }
  const order={"Recebida":0,"Em verificação":1,"Em atendimento":2,"Concluída":3};
  const list=[...requests()].sort((a,b)=>(order[a.status]??0)-(order[b.status]??0)||b.createdAt-a.createdAt);
  const available=list.filter(r=>!r.acceptedById&&r.userId!==me.id&&r.status!=="Concluída").length;
  const mine=list.filter(r=>r.acceptedById===me.id&&r.status!=="Concluída").length;
  $("#volunteerRequests").innerHTML=`<div class="volunteer-summary"><div><span class="summary-icon open"><i class="ph ph-hand-heart"></i></span><span><small>Disponíveis para ajudar</small><b>${available}</b></span></div><div><span class="summary-icon mine"><i class="ph ph-user-check"></i></span><span><small>Chamados assumidos por você</small><b>${mine}</b></span></div></div>`+(list.length?list.map(r=>requestCard(r)).join(""):emptyState("Nenhuma solicitação disponível","Quando novos pedidos forem publicados, eles aparecerão aqui."));
}
function acceptRequest(id){
  const me=currentUser();
  if(!me||!["voluntario","ambos"].includes(me.role)){toast("Entre com uma conta de voluntário para aceitar chamados.");return;}
  const list=requests();
  const item=list.find(r=>Number(r.id)===Number(id));
  if(!item){toast("Este chamado não foi encontrado.");return;}
  if(item.userId===me.id){toast("Você não pode aceitar seu próprio chamado.");return;}
  if(item.acceptedById){toast(item.acceptedById===me.id?"Você já aceitou este chamado.":"Este chamado já foi assumido por outro voluntário.");renderVolunteerRequests();return;}
  if(item.status==="Concluída"){toast("Este chamado já foi concluído.");return;}
  item.status="Em atendimento";
  item.acceptedById=me.id;
  item.acceptedBy=me.name;
  item.acceptedAt=Date.now();
  item.updatedAt=Date.now();
  item.updatedBy=me.name;
  if(!write(REQUESTS_KEY,list))return;
  toast("Chamado aceito! Obrigado por ajudar.");
  renderVolunteerRequests();renderRequests();renderOverview();
}
function updateStatus(id,status){
  const me=currentUser();
  const list=requests();const item=list.find(r=>Number(r.id)===Number(id));if(!item)return;
  if(!me||item.acceptedById!==me.id){toast("Somente o voluntário que aceitou pode atualizar este chamado.");renderVolunteerRequests();return;}
  if(!["Em atendimento","Concluída"].includes(status)){toast("Etapa inválida.");return;}
  item.status=status;item.updatedAt=Date.now();item.updatedBy=me.name;
  if(!write(REQUESTS_KEY,list))return;
  toast(status==="Concluída"?"Chamado concluído. Obrigado pela ajuda!":"Andamento atualizado.");
  renderVolunteerRequests();renderRequests();renderOverview();
}
function focusRequest(id){
  const r=requests().find(x=>x.id===id);if(!r)return;
  showTab("overview");setTimeout(()=>{if(overviewMap){overviewMap.setView([r.lat,r.lng],16);L.popup().setLatLng([r.lat,r.lng]).setContent(`<b>${categoryLabel(r.category)}</b><br>${esc(r.status)}`).openOn(overviewMap);}},150);
}
window.updateStatus=updateStatus;window.acceptRequest=acceptRequest;window.focusRequest=focusRequest;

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
  if(file&&file.size){
    if(!file.type.startsWith("image/")){toast("Escolha um arquivo de imagem.");return;}
    if(file.size>5*1024*1024){toast("A foto deve ter até 5 MB.");return;}
    try{avatar=await compressProfileImage(file);}catch(error){console.error(error);toast("Não foi possível carregar essa foto. Tente outra imagem.");return;}
  }
  const user={id:Date.now(),name,street:data.get("street"),number:data.get("number"),neighborhood:data.get("neighborhood"),phone:data.get("phone"),password,role:data.get("role"),avatar};
  const list=users();list.push(user);
  if(!write(USERS_KEY,list))return;
  write(SESSION_KEY,{userId:user.id});form.reset();toast("Conta criada com sucesso!");showPage("dashboard");
});
function compressProfileImage(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=()=>reject(reader.error||new Error("Falha ao ler imagem"));
    reader.onload=()=>{
      const img=new Image();
      img.onerror=()=>reject(new Error("Formato de imagem inválido"));
      img.onload=()=>{
        const canvas=document.createElement("canvas");
        const size=320;const scale=Math.min(size/img.width,size/img.height,1);
        canvas.width=Math.max(1,Math.round(img.width*scale));
        canvas.height=Math.max(1,Math.round(img.height*scale));
        const ctx=canvas.getContext("2d");
        if(!ctx){reject(new Error("Canvas indisponível"));return;}
        ctx.drawImage(img,0,0,canvas.width,canvas.height);
        resolve(canvas.toDataURL("image/jpeg",0.78));
      };
      img.src=reader.result;
    };
    reader.readAsDataURL(file);
  });
}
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
  const selectedCategories=data.getAll("category");
  if(!selectedCategories.length){toast("Selecione pelo menos uma categoria.");return;}
  const item={id:Date.now(),userId:user.id,category:selectedCategories,description:String(data.get("description")).trim(),people:Number(data.get("people")),special:data.get("special"),lat,lng,status:"Recebida",createdAt:Date.now()};
  const list=requests();list.push(item);write(REQUESTS_KEY,list);e.currentTarget.reset();
  if(requestMarker){requestMap.removeLayer(requestMarker);requestMarker=null;}
  $("#requestLat").value="";$("#requestLng").value="";toast("Solicitação registrada!");showTab("requests");
});
on("#requestSearch","input",renderRequests);
on("#statusFilter","change",renderRequests);

// Keep map tiles and controls usable after changing tabs or screen orientation.
window.addEventListener("resize",()=>{overviewMap?.invalidateSize();requestMap?.invalidateSize();});
if(session()&&currentUser())showPage("dashboard");else showPage("home");
