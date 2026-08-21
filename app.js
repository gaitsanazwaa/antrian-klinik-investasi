const STORAGE_KEY = "klinik-investasi-antrian-single-v1";
const DB_PATH = "klinik-investasi-antrian";
const MAX_NUMBER = 200;

let data = [];
let lastCalled = "";
let db = null;
let realtimeMode = false;
let todayKey = getDateKey();

function getDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function dateLabel(date = new Date()) {
  return date.toLocaleDateString("id-ID", {day:"2-digit", month:"long", year:"numeric"});
}
function dayPath(){ return `${DB_PATH}/days/${todayKey}`; }
function cacheKey(){ return `${STORAGE_KEY}-${todayKey}`; }
function formatTime(ts=Date.now()) { return new Date(ts).toLocaleTimeString("id-ID", {hour:"2-digit", minute:"2-digit"}); }
function showToast(message){
  let toast=document.querySelector(".toast");
  if(!toast){ toast=document.createElement("div"); toast.className="toast"; document.body.appendChild(toast); }
  toast.textContent=message; toast.classList.add("show");
  setTimeout(()=>toast.classList.remove("show"),2200);
}
function stampHit(){
  const el=document.getElementById("currentNumber");
  if(!el)return;
  el.classList.remove("hit"); void el.offsetWidth; el.classList.add("hit");
}
function makeFixedQueue(){
  const rows=[];
  for(let i=1;i<=MAX_NUMBER;i++){
    const number=String(i).padStart(3,"0");
    rows.push({id:number,number,seq:i,status:"Menunggu",called:false,calledAt:"",calledAtTs:0});
  }
  return rows;
}
function cacheLocally(){ localStorage.setItem(cacheKey(), JSON.stringify({data,lastCalled})); }
function loadLocal(){
  const saved=JSON.parse(localStorage.getItem(cacheKey())||"null");
  if(saved && Array.isArray(saved.data)) { data=saved.data; lastCalled=saved.lastCalled||""; }
  else { data=makeFixedQueue(); lastCalled=""; cacheLocally(); }
}
function getWaiting(){ return data.filter(q=>q.status==="Menunggu").sort((a,b)=>Number(a.seq)-Number(b.seq)); }
function getCalled(){ return data.filter(q=>q.called===true || q.status==="Selesai").sort((a,b)=>{
  const at=Number(a.calledAtTs||0), bt=Number(b.calledAtTs||0);
  if(at!==bt)return at-bt;
  return Number(a.seq)-Number(b.seq);
}); }
function deriveLastCalled(rows=data){
  const called=getCalledFrom(rows);
  return called.length ? called[called.length-1].number : "";
}
function getCalledFrom(rows){
  return rows.filter(q=>q.called===true || q.status==="Selesai").sort((a,b)=>{
    const at=Number(a.calledAtTs||0), bt=Number(b.calledAtTs||0);
    if(at!==bt)return at-bt;
    return Number(a.seq)-Number(b.seq);
  });
}
function getLastCalledItem(){ return data.find(q=>q.number===lastCalled) || null; }
function setConnectionUI(){
  const el=document.getElementById("systemStatusText");
  if(el){ el.textContent=realtimeMode?"● Sinkron Real-time":"● Mode Lokal"; el.className=realtimeMode?"green":"amber"; }
}
function render(){
  const waiting=getWaiting();
  const called=getCalled();
  document.getElementById("currentNumber").textContent=lastCalled||"000";
  document.getElementById("currentInfo").textContent=lastCalled ? `Dipanggil ${getLastCalledItem()?.calledAt||formatTime()}` : "Belum ada nomor yang dipanggil";
  document.getElementById("nextNumber").textContent=waiting[0]?.number||"—";
  document.getElementById("nextList").innerHTML=waiting.slice(0,6).map(q=>`<div class="next-pill">${q.number}</div>`).join("") || `<span style="opacity:.55;font-size:11px">Semua nomor sudah dipanggil</span>`;
  document.getElementById("recentCalls").innerHTML=called.slice().reverse().slice(0,5).map(q=>`<div class="history-row"><strong>${q.number}</strong><span class="ok">Selesai · ${q.calledAt||"—"}</span></div>`).join("") || `<div style="opacity:.55;font-size:12px">Belum ada nomor yang dipanggil.</div>`;
  document.getElementById("todayLabel").textContent=dateLabel();
  document.getElementById("lastUpdate").textContent=formatTime();
}
function writeDay(){
  if(!realtimeMode)return Promise.resolve();
  const queue={}; data.forEach(q=>queue[q.id]=q);
  return db.ref(dayPath()).set({queue,lastCalled,lastCalledAt:lastCalled ? (getLastCalledItem()?.calledAtTs||0) : 0});
}
async function callNext(){
  const next=getWaiting()[0];
  if(!next){showToast("Semua nomor antrean sudah dipanggil.");return;}
  await callNumber(next.id);
}
async function callNumber(id){
  const q=data.find(x=>x.id===id);
  if(!q || q.status!=="Menunggu")return;
  const now=Date.now();
  q.status="Selesai";
  q.called=true;
  q.calledAtTs=now;
  q.calledAt=formatTime(now);
  lastCalled=q.number;
  cacheLocally(); render(); stampHit();
  showToast(`Nomor ${q.number} dipanggil.`);
  if(realtimeMode){
    try{
      await Promise.all([
        db.ref(`${dayPath()}/queue/${q.id}`).set(q),
        db.ref(`${dayPath()}/lastCalled`).set(lastCalled),
        db.ref(`${dayPath()}/lastCalledAt`).set(now)
      ]);
    }catch(e){ console.error(e); showToast("Tersimpan di layar, tetapi sinkronisasi Firebase gagal."); }
  }
}
async function undoLastCall(){
  const current=getLastCalledItem();
  if(!current){showToast("Belum ada nomor yang bisa dikembalikan.");return;}
  const ok=confirm(`Kembalikan nomor ${current.number} menjadi MENUNGGU?`);
  if(!ok)return;
  current.status="Menunggu";
  current.called=false;
  current.calledAt="";
  current.calledAtTs=0;
  const called=getCalledFrom(data);
  lastCalled=called.length ? called[called.length-1].number : "";
  cacheLocally(); render();
  if(realtimeMode){
    try{
      await Promise.all([
        db.ref(`${dayPath()}/queue/${current.id}`).set(current),
        db.ref(`${dayPath()}/lastCalled`).set(lastCalled),
        db.ref(`${dayPath()}/lastCalledAt`).set(lastCalled ? (getLastCalledItem()?.calledAtTs||0) : 0)
      ]);
    }catch(e){console.error(e);showToast("Gagal menyinkronkan pembatalan.");return;}
  }
  showToast(`Nomor ${current.number} dikembalikan ke antrean.`);
}
async function deleteCurrentCall(){
  const current=getLastCalledItem();
  if(!current){showToast("Belum ada nomor terakhir.");return;}
  const ok=confirm(`Hapus nomor ${current.number}? Nomor ini tidak akan muncul lagi hari ini.`);
  if(!ok)return;
  data=data.filter(q=>q.id!==current.id);
  const called=getCalledFrom(data);
  lastCalled=called.length ? called[called.length-1].number : "";
  cacheLocally(); render();
  if(realtimeMode){
    try{
      const updates={};
      updates[`${dayPath()}/queue/${current.id}`]=null;
      updates[`${dayPath()}/lastCalled`]=lastCalled;
      updates[`${dayPath()}/lastCalledAt`]=lastCalled ? (getLastCalledItem()?.calledAtTs||0) : 0;
      await db.ref().update(updates);
    }catch(e){console.error(e);showToast("Gagal menghapus dari Firebase.");return;}
  }
  showToast(`Nomor ${current.number} dihapus.`);
}
async function clearTodayQueue(){
  const ok=confirm("Reset antrean hari ini? Semua nomor kembali menjadi MENUNGGU dan nomor terakhir dikosongkan.");
  if(!ok)return;
  data=makeFixedQueue(); lastCalled=""; cacheLocally(); render();
  if(realtimeMode){
    try{ await db.ref(dayPath()).set({queue:Object.fromEntries(data.map(q=>[q.id,q])),lastCalled:"",lastCalledAt:0}); }
    catch(e){console.error(e);showToast("Gagal mereset Firebase.");return;}
  }
  showToast("Antrean hari ini sudah di-reset.");
}
function normalizeIncoming(val){
  const fixed=makeFixedQueue();
  const byNumber=Object.fromEntries(fixed.map(q=>[q.number,q]));
  const incoming=val&&val.queue ? Object.values(val.queue) : [];
  incoming.forEach(q=>{
    const n=String(q?.number||q?.id||"");
    if(byNumber[n])byNumber[n]={...byNumber[n],...q,id:n,number:n};
  });
  data=Object.values(byNumber);
  const derived=deriveLastCalled(data);
  lastCalled=derived || val?.lastCalled || "";
  cacheLocally(); render();
}
function initRealtime(){
  db.ref(dayPath()).on("value",snap=>{
    const val=snap.val();
    if(val)normalizeIncoming(val);
    else {data=makeFixedQueue();lastCalled="";cacheLocally();render();}
  });
}
function switchDay(){
  const newKey=getDateKey();
  if(newKey===todayKey)return;
  todayKey=newKey; loadLocal();
  if(realtimeMode)db.ref(dayPath()).once("value").then(s=>s.exists()?normalizeIncoming(s.val()):(data=makeFixedQueue(),lastCalled="",render()));
  else render();
}
function initData(){
  todayKey=getDateKey(); loadLocal();
  const cfg=window.FIREBASE_CONFIG;
  const configured=cfg&&cfg.apiKey&&!String(cfg.apiKey).startsWith("ISI_");
  if(configured&&typeof firebase!=="undefined"){
    try{ if(!firebase.apps.length)firebase.initializeApp(cfg); db=firebase.database(); realtimeMode=true; }
    catch(e){ console.warn(e); realtimeMode=false; }
  }
  setConnectionUI(); render();
  if(realtimeMode)initRealtime();
}
setInterval(()=>{ if(getDateKey()!==todayKey)switchDay(); },1000);
initData();
