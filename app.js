const STORAGE_KEY = "klinik-investasi-antrian-v5";
const DB_PATH = "klinik-investasi-antrian";

let data = [];
let counterA = 0;
let counterB = 0;
let lastCalled = "";
let db = null;
let realtimeMode = false;
let todayKey = getDateKey();

const pageMeta = {
  dashboard: ["Buku Antrean Hari Ini", "Kelola dan pantau antrean Klinik Investasi secara real-time."],
  queue: ["Manajemen Antrean", "Tambah dan panggil antrean internal."],
  monitor: ["Monitoring Antrean", "Tampilan nomor antrean yang sedang berjalan."],
  history: ["Riwayat Antrean", "Rekap antrean berdasarkan tanggal."],
  report: ["Laporan & Statistik", "Ringkasan aktivitas antrean hari ini."]
};

function getDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function dateLabel(date = new Date()) {
  return date.toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" });
}

function dayPath() { return `${DB_PATH}/days/${todayKey}`; }
function cacheKey() { return `${STORAGE_KEY}-${todayKey}`; }

function cacheLocally() {
  localStorage.setItem(cacheKey(), JSON.stringify({ data, counterA, counterB, lastCalled }));
}

function loadLocal() {
  const saved = JSON.parse(localStorage.getItem(cacheKey()) || "null");
  if (saved && Array.isArray(saved.data)) {
    data = saved.data;
    counterA = Number(saved.counterA) || maxPrefixNumber("5A");
    counterB = Number(saved.counterB) || maxPrefixNumber("5B");
    lastCalled = getLatestCalledNumber(saved.lastCalled || "");
    return;
  }
  data = [];
  counterA = 0;
  counterB = 0;
  lastCalled = "";
}

function maxPrefixNumber(prefix) {
  return data.reduce((max, q) => {
    const match = String(q.number || "").match(new RegExp(`^${prefix}(\\d+)$`, "i"));
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
}

function maxCalledNumber() {
  // Sumber kebenaran untuk "nomor terakhir dipanggil" adalah antrean
  // yang memiliki waktu pemanggilan paling baru, bukan nilai lastCalled
  // lama yang mungkin masih tersimpan di Firebase.
  const called = data.filter(q =>
    q.called === true ||
    q.status === "Selesai"
  );
  called.sort((a, b) => {
    const at = Number(a.calledAtTs || 0);
    const bt = Number(b.calledAtTs || 0);
    if (at !== bt) return bt - at;
    return Number(b.createdAtTs || 0) - Number(a.createdAtTs || 0);
  });
  return called[0]?.number || "";
}

function getLatestCalledNumber(firebaseLastCalled = "") {
  // Utamakan data antrean yang benar-benar punya calledAtTs terbaru.
  // lastCalled hanya dipakai sebagai fallback untuk data lama yang belum
  // mempunyai metadata waktu pemanggilan.
  const fromQueue = maxCalledNumber();
  return fromQueue || firebaseLastCalled || "";
}

function setConnectionUI() {
  const status = document.getElementById("systemStatusText");
  const source = document.getElementById("dataSourceText");
  if (status) {
    status.textContent = realtimeMode ? "● Sinkron Real-time" : "● Mode Lokal";
    status.className = realtimeMode ? "green" : "amber";
  }
  if (source) source.textContent = realtimeMode ? "Firebase Realtime Database" : "Penyimpanan browser (perangkat ini saja)";
}

function formatTime() {
  return new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

function statusClass(status) {
  if (status === "Menunggu") return "waiting";
  if (status === "Sedang Dilayani") return "serving";
  if (status === "Selesai") return "done";
  return "skipped";
}

function stampHit() {
  const stamp = document.getElementById("servingStamp");
  if (!stamp) return;
  stamp.classList.remove("hit");
  void stamp.offsetWidth;
  stamp.classList.add("show", "hit");
}

function showToast(message) {
  let toast = document.querySelector(".toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2200);
}

function sortData() {
  data.sort((a, b) => {
    const at = Number(a.createdAtTs || 0);
    const bt = Number(b.createdAtTs || 0);
    if (at !== bt) return at - bt;
    return String(a.id).localeCompare(String(b.id));
  });
}

function persistItem(item) {
  cacheLocally();
  if (realtimeMode && item) return db.ref(`${dayPath()}/queue/${item.id}`).set(item);
}

function persistMeta() {
  cacheLocally();
  if (realtimeMode) {
    return Promise.all([
      db.ref(`${dayPath()}/counters/5A`).set(counterA),
      db.ref(`${dayPath()}/counters/5B`).set(counterB),
      db.ref(`${dayPath()}/lastCalled`).set(lastCalled || ""),
    ]);
  }
}

function render() {
  sortData();
  renderStats();
  renderCurrent();
  renderDashboardTable();
  renderQueueTable();
  renderHistory();
  renderServices();
  renderMonitor();
  renderReport();
  const update = document.getElementById("lastUpdate");
  if (update) update.textContent = new Date().toLocaleTimeString("id-ID");
}

function renderStats() {
  document.getElementById("statTotal").textContent = data.length;
  document.getElementById("statWaiting").textContent = data.filter(x => x.status === "Menunggu").length;
  document.getElementById("statServing").textContent = data.filter(x => x.status === "Sedang Dilayani").length;
  document.getElementById("statDone").textContent = data.filter(x => x.status === "Selesai").length;
}

function getWaiting() {
  return data.filter(x => x.status === "Menunggu").slice().sort((a, b) => Number(a.createdAtTs || 0) - Number(b.createdAtTs || 0));
}

function getCurrent() {
  return data.find(x => String(x.number) === String(lastCalled)) || null;
}

function renderCurrent() {
  const waiting = getWaiting();
  const next = waiting[0];
  const current = getCurrent();
  document.getElementById("currentNumber").textContent = lastCalled || "–";
  document.getElementById("currentInfo").textContent = current?.company || (lastCalled ? "Nomor terakhir yang dipanggil" : "Belum ada antrean yang dipanggil");
  document.getElementById("nextNumber").textContent = next ? next.number : "–";
  document.getElementById("nextInfo").textContent = next ? (next.company || "Antrean berikutnya") : "Tidak ada antrean berikutnya";
  const stamp = document.getElementById("servingStamp");
  if (stamp) stamp.classList.toggle("show", !!lastCalled);
  const label = document.getElementById("servingLabel");
  if (label) label.textContent = "Nomor Terakhir Dipanggil";
}

function actionButtons(q) {
  if (q.status === "Menunggu") {
    return `<div class="action-row">
      <button class="action-btn action-call" onclick="callSpecific(\'${q.id}\')">Panggil</button>
      <button class="action-btn action-skip" onclick="skipQueue(\'${q.id}\')">Lewati</button>
      <button class="action-btn action-delete" onclick="deleteQueue(\'${q.id}\')">Hapus</button>
    </div>`;
  }
  // Nomor yang sudah dipanggil tetap bisa dihapus dari data hari ini jika
  // merupakan data percobaan. Penghapusan tidak mengulang nomor karena counter
  // tetap disimpan dan tidak pernah diturunkan.
  return `<div class="action-row">
    <button class="action-btn action-delete" onclick="deleteQueue(\'${q.id}\')">Hapus</button>
  </div>`;
}

async function deleteQueue(id) {
  const q = data.find(x => String(x.id) === String(id));
  if (!q) return;

  const ok = window.confirm(`Hapus antrean ${q.number}?\nData ini akan dihapus dari daftar hari ini.`);
  if (!ok) return;

  try {
    if (realtimeMode) {
      await db.ref(`${dayPath()}/queue/${q.id}`).remove();
    }

    data = data.filter(x => String(x.id) !== String(id));

    // Jika nomor yang dihapus adalah nomor terakhir yang dipanggil, cari
    // nomor terakhir yang masih tersimpan sebagai fallback.
    if (String(lastCalled) === String(q.number)) {
      lastCalled = maxCalledNumber();
      if (realtimeMode) {
        await db.ref(`${dayPath()}/lastCalled`).set(lastCalled || "");
      }
    }

    cacheLocally();
    render();
    showToast(`Antrean ${q.number} berhasil dihapus.`);
  } catch (err) {
    console.error(err);
    showToast("Gagal menghapus antrean.");
  }
}

async function clearTodayQueue() {
  if (!data.length) {
    showToast("Belum ada data antrean hari ini.");
    return;
  }

  const ok = window.confirm(
    `Hapus SEMUA ${data.length} antrean hari ini?\n\nData antrean hari ini akan dibersihkan dan nomor berikutnya dimulai dari 001 lagi.`
  );
  if (!ok) return;

  try {
    if (realtimeMode) {
      await db.ref(dayPath()).remove();
    }

    data = [];
    counterA = 0;
    counterB = 0;
    lastCalled = "";
    cacheLocally();
    render();
    showToast("Semua antrean hari ini berhasil dibersihkan.");
  } catch (err) {
    console.error(err);
    showToast("Gagal membersihkan antrean hari ini.");
  }
}

function renderDashboardTable() {
  const tbody = document.getElementById("dashboardTable");
  const active = data.filter(x => x.status === "Menunggu");
  tbody.innerHTML = active.length ? active.map(q => `
    <tr>
      <td><span class="queue-code">${q.number}</span></td>
      <td>${q.company || "-"}</td>
      <td>${q.note || "-"}</td>
      <td><span class="status ${statusClass(q.status)}">${q.status}</span></td>
      <td>${actionButtons(q)}</td>
    </tr>`).join("") : `<tr><td colspan="5" class="empty">Tidak ada antrean aktif.</td></tr>`;
}

function renderQueueTable() {
  const tbody = document.getElementById("queueTable");
  const search = (document.getElementById("queueSearch")?.value || "").toLowerCase();
  const filter = document.getElementById("queueFilter")?.value || "Semua";
  const rows = data.filter(q => {
    const haystack = `${q.number} ${q.company || ""} ${q.note || ""}`.toLowerCase();
    return haystack.includes(search) && (filter === "Semua" || q.status === filter);
  });
  tbody.innerHTML = rows.length ? rows.map(q => `
    <tr>
      <td><span class="queue-code">${q.number}</span></td>
      <td>${q.company || "-"}</td>
      <td>${q.note || "-"}</td>
      <td>${q.created}</td>
      <td><span class="status ${statusClass(q.status)}">${q.status}</span></td>
      <td>${actionButtons(q)}</td>
    </tr>`).join("") : `<tr><td colspan="6" class="empty">Data tidak ditemukan.</td></tr>`;
}

function renderHistory() {
  const tbody = document.getElementById("historyTable");
  const rows = data.filter(x => ["Selesai", "Dilewati"].includes(x.status)).slice().reverse();
  tbody.innerHTML = rows.length ? rows.map(q => `
    <tr>
      <td><span class="queue-code">${q.number}</span></td>
      <td>${q.company || "-"}</td>
      <td>${q.note || "-"}</td>
      <td>${q.created}</td>
      <td>${q.finished || "-"}</td>
      <td><span class="status ${statusClass(q.status)}">${q.status}</span></td>
    </tr>`).join("") : `<tr><td colspan="6" class="empty">Belum ada riwayat.</td></tr>`;
}

function renderServices() {
  const waiting = getWaiting().length;
  const total = data.length || 1;
  const pct = Math.round(waiting / total * 100);
  const el = document.getElementById("serviceSummary");
  if (!el) return;
  el.innerHTML = `<div class="service-row">
    <div class="top"><span>Satu antrean gabungan</span><b>${waiting}</b></div>
    <small>${waiting} antrean masih menunggu</small>
    <div class="progress"><i style="width:${pct}%"></i></div>
  </div>`;
}

function renderMonitor() {
  const waiting = getWaiting();
  const current = getCurrent();
  document.getElementById("monitorNumber").textContent = lastCalled || "–";
  document.getElementById("monitorService").textContent = current?.company || (lastCalled ? "Nomor terakhir yang dipanggil" : "Belum ada antrean");
  const loketEl = document.getElementById("monitorLoket");
  if (loketEl) loketEl.textContent = "Klinik Investasi";
  document.getElementById("monitorNextList").innerHTML = waiting.slice(0, 5).map(q => `<div class="next-pill">${q.number}</div>`).join("") || `<span style="opacity:.55;font-size:11px">Tidak ada antrean berikutnya</span>`;
}

function renderReport() {
  const total = data.length;
  const totalEl = document.getElementById("reportTotal");
  if (totalEl) totalEl.textContent = total;
  const pb = document.getElementById("reportPB");
  const dasar = document.getElementById("reportDasar");
  const umku = document.getElementById("reportUMKU");
  if (pb) { pb.textContent = data.filter(q => String(q.number).startsWith("5A")).length; }
  if (dasar) { dasar.textContent = data.filter(q => String(q.number).startsWith("5B")).length; }
  if (umku) { umku.textContent = data.filter(q => q.status === "Menunggu").length; }

  const bars = document.getElementById("reportBars");
  if (bars) bars.innerHTML = `<div class="bar-item"><div class="bar-top"><span>Semua Nomor (5A & 5B)</span><b>${total}</b></div><div class="bar-track"><i style="width:${total ? 100 : 0}%"></i></div></div>`;

  const statuses = ["Menunggu", "Selesai", "Dilewati"];
  const statusEl = document.getElementById("reportStatus");
  if (statusEl) statusEl.innerHTML = statuses.map(s => {
    const count = data.filter(q => q.status === s).length;
    const pct = total ? Math.round(count / total * 100) : 0;
    return `<div class="service-row"><div class="top"><span>${s}</span><b>${count}</b></div><small>${pct}% dari total antrean</small></div>`;
  }).join("");
}

async function addQueue() {
  const company = document.getElementById("formCompany").value.trim();
  const note = document.getElementById("formNote").value.trim();
  const prefix = document.getElementById("formPrefix")?.value || "5A";
  const createdAtTs = Date.now();

  if (!realtimeMode) {
    if (prefix === "5A") counterA += 1; else counterB += 1;
    const seq = prefix === "5A" ? counterA : counterB;
    const item = {
      id: `local-${createdAtTs}-${Math.random().toString(36).slice(2, 8)}`,
      number: `${prefix}${String(seq).padStart(3, "0")}`,
      prefix, seq, company, note, service: "Antrean Gabungan", status: "Menunggu", created: formatTime(), createdAtTs, finished: "", called: false
    };
    data.push(item); sortData(); cacheLocally(); render(); closeAddModal(); showToast(`Antrean ${item.number} berhasil ditambahkan.`); return;
  }

  const counterRef = db.ref(`${dayPath()}/counters/${prefix}`);
  const result = await counterRef.transaction(curr => (Number(curr) || 0) + 1);
  if (!result.committed) throw new Error("Nomor antrean gagal dibuat.");
  const seq = Number(result.snapshot.val());
  if (prefix === "5A") counterA = seq; else counterB = seq;
  const number = `${prefix}${String(seq).padStart(3, "0")}`;
  const id = db.ref(`${dayPath()}/queue`).push().key;
  const item = { id, number, prefix, seq, company, note, service: "Antrean Gabungan", status: "Menunggu", created: formatTime(), createdAtTs, finished: "", called: false };
  await db.ref(`${dayPath()}/queue/${id}`).set(item);
  cacheLocally(); render(); closeAddModal(); showToast(`Antrean ${number} berhasil ditambahkan.`);
}

async function callNext() {
  const next = getWaiting()[0];
  if (!next) { showToast("Tidak ada antrean yang menunggu."); return; }
  await callSpecific(next.id, true);
}

async function callSpecific(id, fromNext = false) {
  const q = data.find(x => String(x.id) === String(id));
  if (!q || q.status !== "Menunggu") return;
  const now = formatTime();
  const calledAtTs = Date.now();
  // Setelah nomor dipanggil, langsung dianggap SELESAI.
  // Tidak ada status "Sedang Dilayani" sehingga tombol Panggil Berikutnya
  // bisa terus digunakan tanpa menunggu nomor sebelumnya selesai.
  q.status = "Selesai";
  q.called = true;
  q.calledAt = now;
  q.calledAtTs = calledAtTs;
  q.finished = now;
  lastCalled = q.number;

  if (realtimeMode) {
    await Promise.all([
      db.ref(`${dayPath()}/queue/${q.id}`).set(q),
      db.ref(`${dayPath()}/lastCalled`).set(lastCalled),
      db.ref(`${dayPath()}/lastCalledAt`).set(calledAtTs)
    ]);
  }
  cacheLocally(); render(); stampHit(); showToast(`Nomor ${q.number} dipanggil.`);
}

async function finishQueue(id) {
  const q = data.find(x => String(x.id) === String(id));
  if (!q) return;
  q.status = "Selesai"; q.finished = formatTime();
  await persistItem(q); render(); showToast(`${q.number} selesai.`);
}

async function skipQueue(id) {
  const q = data.find(x => String(x.id) === String(id));
  if (!q) return;
  q.status = "Dilewati"; q.finished = formatTime();
  await persistItem(q); render(); showToast(`${q.number} dilewati.`);
}

function openAddModal() {
  document.getElementById("modal").classList.add("show");
  document.getElementById("formCompany").focus();
}

function closeAddModal() {
  document.getElementById("modal").classList.remove("show");
  document.getElementById("addForm").reset();
}

function normalizeIncoming(val) {
  if (!val) return;
  const rows = Object.values(val.queue || {});
  data = rows;
  sortData();
  counterA = Number(val.counters?.["5A"]) || maxPrefixNumber("5A");
  counterB = Number(val.counters?.["5B"]) || maxPrefixNumber("5B");
  // Jangan terjebak oleh lastCalled lama (misalnya masih 12).
  // Hitung ulang dari antrean yang statusnya sudah dipanggil.
  lastCalled = getLatestCalledNumber(val.lastCalled || "");
  cacheLocally(); render();
}

function initRealtime() {
  db.ref(dayPath()).on("value", snap => {
    const val = snap.val();
    if (val) normalizeIncoming(val);
    else { data = []; counterA = 0; counterB = 0; lastCalled = ""; cacheLocally(); render(); }
  });
}

function initLocalOnly() {
  window.addEventListener("storage", e => {
    if (e.key !== cacheKey()) return;
    loadLocal(); render();
  });
}

async function switchDay() {
  todayKey = getDateKey();
  loadLocal();
  if (realtimeMode) {
    db.ref(dayPath()).once("value").then(snap => {
      if (snap.exists()) normalizeIncoming(snap.val());
      else { data = []; counterA = 0; counterB = 0; lastCalled = ""; render(); }
    });
  } else render();
  updateDateUI();
}

function updateDateUI() {
  document.querySelectorAll("[data-today]").forEach(el => el.textContent = dateLabel());
}

function initData() {
  todayKey = getDateKey();
  loadLocal();
  const cfg = window.FIREBASE_CONFIG;
  const configured = cfg && cfg.apiKey && !String(cfg.apiKey).startsWith("ISI_");
  if (configured && typeof firebase !== "undefined") {
    try {
      if (!firebase.apps.length) firebase.initializeApp(cfg);
      db = firebase.database(); realtimeMode = true;
    } catch (err) { console.warn("Firebase gagal diinisialisasi, memakai mode lokal.", err); realtimeMode = false; }
  }
  setConnectionUI(); updateDateUI(); render();
  if (realtimeMode) initRealtime(); else initLocalOnly();
}

document.getElementById("addForm").addEventListener("submit", async e => {
  e.preventDefault();
  try { await addQueue(); } catch (err) { console.error(err); showToast("Gagal menyimpan antrean."); }
});

document.querySelectorAll(".nav-item").forEach(btn => {
  btn.addEventListener("click", () => {
    const page = btn.dataset.page;
    document.querySelectorAll(".nav-item").forEach(x => x.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll(".page").forEach(x => x.classList.remove("active"));
    document.getElementById("page-" + page).classList.add("active");
    document.getElementById("pageTitle").textContent = pageMeta[page][0];
    document.getElementById("pageSubtitle").textContent = pageMeta[page][1];
    render();
  });
});

document.getElementById("queueSearch").addEventListener("input", renderQueueTable);
document.getElementById("queueFilter").addEventListener("change", renderQueueTable);

setInterval(() => {
  const clock = document.getElementById("clock");
  if (clock) clock.textContent = new Date().toLocaleTimeString("id-ID") + " WIB";
  if (getDateKey() !== todayKey) switchDay();
}, 1000);

initData();
