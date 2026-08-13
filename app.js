const DB_PATH = "klinik-investasi-antrian";
const PREFIXES = ["5A", "5B"];
const TIME_ZONE = "Asia/Jakarta";

let data = [];
let historyDays = {};
let db = null;
let activeDateKey = todayKey();
let historyDateKey = activeDateKey;
let historyAllDates = false;

const pageMeta = {
  dashboard: ["Buku Antrean Hari Ini", "Kelola dan pantau antrean Klinik Investasi secara real-time."],
  queue: ["Manajemen Antrean", "Tambah, panggil, dan kelola antrean internal."],
  monitor: ["Monitoring Antrean", "Tampilan nomor antrean yang sedang berjalan."],
  history: ["Riwayat Antrean", "Rekap antrean berdasarkan tanggal pelayanan."],
  report: ["Laporan & Statistik", "Ringkasan aktivitas antrean hari ini."]
};

function todayKey() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

function formatDateLabel(key) {
  if (!key) return "Semua tanggal";
  const d = new Date(`${key}T00:00:00+07:00`);
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: TIME_ZONE,
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric"
  }).format(d);
}

function formatTime(date = new Date()) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(date);
}

function formatShortTime(date = new Date()) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function prefixOf(number) { return number.slice(0, 2); }

function queueForDay(dayKey) {
  const raw = historyDays?.[dayKey]?.queue || {};
  return Object.values(raw).sort((a, b) => {
    const ta = Number(a.createdAt || 0);
    const tb = Number(b.createdAt || 0);
    return ta - tb || String(a.number).localeCompare(String(b.number));
  });
}

function getCurrent() {
  return data.find(x => x.status === "Sedang Dilayani") || null;
}

function getWaiting() {
  return data.filter(x => x.status === "Menunggu").sort((a, b) => {
    return Number(a.createdAt || 0) - Number(b.createdAt || 0);
  });
}

function statusClass(status) {
  if (status === "Menunggu") return "waiting";
  if (status === "Sedang Dilayani") return "serving";
  if (status === "Selesai") return "done";
  return "skipped";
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

function stampHit() {
  const stamp = document.getElementById("servingStamp");
  if (!stamp) return;
  stamp.classList.remove("hit");
  void stamp.offsetWidth;
  stamp.classList.add("show", "hit");
}

function setConnectionUI(online = false) {
  const status = document.getElementById("systemStatusText");
  const source = document.getElementById("dataSourceText");
  if (status) {
    status.textContent = online ? "● Sinkron Real-time" : "● Menghubungkan…";
    status.className = online ? "green" : "amber";
  }
  if (source) source.textContent = online ? "Firebase Realtime Database" : "Menunggu koneksi Firebase";
}

function requireFirebaseConfig() {
  const cfg = window.FIREBASE_CONFIG;
  if (!cfg || !cfg.apiKey || String(cfg.apiKey).startsWith("ISI_")) {
    throw new Error("Firebase belum dikonfigurasi. Isi firebase-config.js sebelum deploy.");
  }
  if (!cfg.databaseURL) {
    throw new Error("databaseURL Firebase belum diisi.");
  }
  return cfg;
}

function dayRef(dayKey = activeDateKey) {
  return db.ref(`${DB_PATH}/days/${dayKey}`);
}

async function nextNumber(prefix) {
  const counterRef = db.ref(`${DB_PATH}/days/${activeDateKey}/counters/${prefix}`);
  const result = await counterRef.transaction(curr => (curr || 0) + 1);
  if (!result.committed) throw new Error("Gagal membuat nomor antrean.");
  return prefix + String(result.snapshot.val()).padStart(3, "0");
}

function subscribeRealtime() {
  const rootRef = db.ref(`${DB_PATH}/days`);

  rootRef.on("value", snapshot => {
    historyDays = snapshot.val() || {};
    data = queueForDay(activeDateKey);
    setConnectionUI(true);
    render();
  }, error => {
    console.error(error);
    setConnectionUI(false);
    showToast("Koneksi Firebase bermasalah. Cek konfigurasi dan Rules.");
  });

  db.ref(".info/connected").on("value", snap => {
    setConnectionUI(snap.val() === true);
  });
}

async function initData() {
  try {
    const cfg = requireFirebaseConfig();
    if (typeof firebase === "undefined") throw new Error("Firebase SDK tidak termuat.");
    firebase.initializeApp(cfg);
    db = firebase.database();
    setConnectionUI(false);
    subscribeRealtime();
  } catch (err) {
    console.error(err);
    setConnectionUI(false);
    document.body.classList.add("firebase-error");
    showFatalError(err.message);
  }
}

function showFatalError(message) {
  const box = document.createElement("div");
  box.className = "fatal-error";
  box.innerHTML = `<strong>Firebase belum siap</strong><span>${message}</span>`;
  document.body.appendChild(box);
}

/* ============================================================
   RENDER
   ============================================================ */

function render() {
  renderStats();
  renderCurrent();
  renderDashboardTable();
  renderQueueTable();
  renderHistory();
  renderServices();
  renderMonitor();
  renderReport();
  const lastUpdate = document.getElementById("lastUpdate");
  if (lastUpdate) lastUpdate.textContent = formatTime();
  const title = document.getElementById("pageTitle");
  if (title && document.querySelector(".nav-item.active")?.dataset.page === "dashboard") {
    title.textContent = `Buku Antrean ${formatDateLabel(activeDateKey)}`;
  }
}

function renderStats() {
  document.getElementById("statTotal").textContent = data.length;
  document.getElementById("statWaiting").textContent = data.filter(x => x.status === "Menunggu").length;
  document.getElementById("statServing").textContent = data.filter(x => x.status === "Sedang Dilayani").length;
  document.getElementById("statDone").textContent = data.filter(x => x.status === "Selesai").length;
}

function renderCurrent() {
  const current = getCurrent();
  const next = getWaiting()[0];

  document.getElementById("currentNumber").textContent = current ? current.number : "-";
  document.getElementById("currentInfo").textContent = current
    ? `${current.service} • ${current.company}`
    : "Belum ada antrean yang dilayani";
  document.getElementById("nextNumber").textContent = next ? next.number : "-";
  document.getElementById("nextInfo").textContent = next
    ? `${next.company} • ${next.service}`
    : "Belum ada antrean";

  const stamp = document.getElementById("servingStamp");
  if (stamp) stamp.classList.toggle("show", !!current);

  const label = document.getElementById("servingLabel");
  if (label) label.textContent = `${current ? current.loket : "Loket 5A / 5B"} · Sedang Dilayani`;
}

function actionButtons(q) {
  if (q.status === "Menunggu") {
    return `<div class="action-row">
      <button class="action-btn action-call" onclick="callSpecific('${q.id}')">Panggil</button>
      <button class="action-btn action-skip" onclick="skipQueue('${q.id}')">Lewati</button>
    </div>`;
  }
  if (q.status === "Sedang Dilayani") {
    return `<button class="action-btn action-done" onclick="finishQueue('${q.id}')">Selesaikan</button>`;
  }
  return "-";
}

function renderDashboardTable() {
  const tbody = document.getElementById("dashboardTable");
  const active = data.filter(x => ["Menunggu", "Sedang Dilayani"].includes(x.status));
  tbody.innerHTML = active.length ? active.map(q => `
    <tr>
      <td><span class="queue-code">${q.number}</span></td>
      <td>${escapeHtml(q.company)}</td>
      <td>${escapeHtml(q.service)}</td>
      <td><span class="status ${statusClass(q.status)}">${q.status}</span></td>
      <td>${actionButtons(q)}</td>
    </tr>`).join("") : `<tr><td colspan="5" class="empty">Tidak ada antrean aktif.</td></tr>`;
}

function renderQueueTable() {
  const tbody = document.getElementById("queueTable");
  const search = (document.getElementById("queueSearch")?.value || "").toLowerCase();
  const filter = document.getElementById("queueFilter")?.value || "Semua";

  const rows = data.filter(q => {
    const matchesSearch = q.number.toLowerCase().includes(search) || q.company.toLowerCase().includes(search);
    const matchesFilter = filter === "Semua" || q.status === filter;
    return matchesSearch && matchesFilter;
  });

  tbody.innerHTML = rows.length ? rows.map(q => `
    <tr>
      <td><span class="queue-code">${q.number}</span></td>
      <td>${escapeHtml(q.company)}</td>
      <td>${escapeHtml(q.service)}</td>
      <td>${q.created}</td>
      <td><span class="status ${statusClass(q.status)}">${q.status}</span></td>
      <td>${actionButtons(q)}</td>
    </tr>`).join("") : `<tr><td colspan="6" class="empty">Data tidak ditemukan.</td></tr>`;
}

function renderHistory() {
  const tbody = document.getElementById("historyTable");
  if (!tbody) return;

  let rows = [];
  if (historyAllDates) {
    Object.entries(historyDays).forEach(([dayKey, day]) => {
      queueForDay(dayKey).filter(q => ["Selesai", "Dilewati"].includes(q.status)).forEach(q => {
        rows.push({...q, dateKey: dayKey});
      });
    });
    rows.sort((a, b) => Number(b.finishedAt || b.createdAt || 0) - Number(a.finishedAt || a.createdAt || 0));
  } else {
    rows = queueForDay(historyDateKey)
      .filter(q => ["Selesai", "Dilewati"].includes(q.status))
      .reverse()
      .map(q => ({...q, dateKey: historyDateKey}));
  }

  const label = document.getElementById("historyDateLabel");
  if (label) label.textContent = historyAllDates ? "Menampilkan seluruh riwayat" : formatDateLabel(historyDateKey);

  tbody.innerHTML = rows.length ? rows.map(q => `
    <tr>
      <td><span class="queue-code">${q.number}</span></td>
      <td>${escapeHtml(q.company)}</td>
      <td>${escapeHtml(q.service)}</td>
      <td>${q.created || "-"}</td>
      <td>${q.finished || "-"}</td>
      <td><span class="status ${statusClass(q.status)}">${q.status}</span></td>
    </tr>`).join("") : `<tr><td colspan="6" class="empty">Belum ada riwayat untuk tanggal ini.</td></tr>`;
}

function renderServices() {
  const services = ["Perizinan Berusaha (PB)", "Perizinan Dasar", "PB-UMKU"];
  const colors = ["#1970d8", "#4c8edb", "#6ea7dc"];
  const waiting = getWaiting();
  const totalWaiting = waiting.length || 1;

  document.getElementById("serviceSummary").innerHTML = services.map((s, i) => {
    const count = waiting.filter(q => q.service === s).length;
    const pct = Math.round(count / totalWaiting * 100);
    return `<div class="service-row">
      <div class="top"><span>${s}</span><b>${count}</b></div>
      <small>${count} antrean menunggu</small>
      <div class="progress"><i style="width:${pct}%;background:${colors[i]}"></i></div>
    </div>`;
  }).join("");
}

function renderMonitor() {
  const current = getCurrent();
  const waiting = getWaiting();
  document.getElementById("monitorNumber").textContent = current ? current.number : "-";
  document.getElementById("monitorService").textContent = current
    ? `${current.service} • ${current.company}`
    : "Belum ada antrean yang dilayani";
  const loketEl = document.getElementById("monitorLoket");
  if (loketEl) loketEl.textContent = current ? current.loket : "Loket 5A / 5B";
  document.getElementById("monitorNextList").innerHTML = waiting.slice(0, 5).map(q =>
    `<div class="next-pill">${q.number}</div>`
  ).join("") || `<span style="opacity:.55;font-size:11px">Tidak ada antrean berikutnya</span>`;
}

function renderReport() {
  const total = data.length;
  const services = {
    "Perizinan Berusaha (PB)": data.filter(q => q.service === "Perizinan Berusaha (PB)").length,
    "Perizinan Dasar": data.filter(q => q.service === "Perizinan Dasar").length,
    "PB-UMKU": data.filter(q => q.service === "PB-UMKU").length
  };

  document.getElementById("reportTotal").textContent = total;
  document.getElementById("reportPB").textContent = services["Perizinan Berusaha (PB)"];
  document.getElementById("reportDasar").textContent = services["Perizinan Dasar"];
  document.getElementById("reportUMKU").textContent = services["PB-UMKU"];

  const max = Math.max(...Object.values(services), 1);
  document.getElementById("reportBars").innerHTML = Object.entries(services).map(([name, count]) =>
    `<div class="bar-item"><div class="bar-top"><span>${name}</span><b>${count}</b></div><div class="bar-track"><i style="width:${count / max * 100}%"></i></div></div>`
  ).join("");

  const statuses = ["Menunggu", "Sedang Dilayani", "Selesai", "Dilewati"];
  document.getElementById("reportStatus").innerHTML = statuses.map(s => {
    const count = data.filter(q => q.status === s).length;
    const pct = total ? Math.round(count / total * 100) : 0;
    return `<div class="service-row"><div class="top"><span>${s}</span><b>${count}</b></div><small>${pct}% dari total antrean</small></div>`;
  }).join("");
}

/* ============================================================
   REAL-TIME ACTIONS
   ============================================================ */

async function callNext() {
  if (!db) return showToast("Firebase belum tersambung.");
  const queueRef = dayRef().child("queue");

  try {
    const result = await queueRef.transaction(queueObj => {
      if (!queueObj) return queueObj;
      const rows = Object.entries(queueObj).map(([id, q]) => ({id, ...q}));
      if (rows.some(q => q.status === "Sedang Dilayani")) return;
      const next = rows.filter(q => q.status === "Menunggu")
        .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0))[0];
      if (!next) return;
      queueObj[next.id].status = "Sedang Dilayani";
      queueObj[next.id].calledAt = formatShortTime();
      queueObj[next.id].calledAtTs = Date.now();
      return queueObj;
    });

    if (!result.committed) return showToast("Tidak ada antrean yang dapat dipanggil.");
    stampHit();
  } catch (err) {
    console.error(err);
    showToast("Gagal memanggil antrean.");
  }
}

async function callSpecific(id) {
  if (!db) return showToast("Firebase belum tersambung.");
  const current = getCurrent();
  if (current) return showToast(`Selesaikan ${current.number} terlebih dahulu.`);

  try {
    const ref = dayRef().child("queue").child(id);
    const result = await ref.transaction(q => {
      if (!q || q.status !== "Menunggu") return;
      q.status = "Sedang Dilayani";
      q.calledAt = formatShortTime();
      q.calledAtTs = Date.now();
      return q;
    });
    if (result.committed) stampHit();
  } catch (err) {
    console.error(err);
    showToast("Gagal memanggil antrean.");
  }
}

async function finishQueue(id) {
  if (!db) return showToast("Firebase belum tersambung.");
  const ref = dayRef().child("queue").child(id);
  try {
    await ref.transaction(q => {
      if (!q || q.status !== "Sedang Dilayani") return;
      q.status = "Selesai";
      q.finished = formatShortTime();
      q.finishedAt = Date.now();
      return q;
    });
  } catch (err) {
    console.error(err);
    showToast("Gagal menyelesaikan antrean.");
  }
}

async function skipQueue(id) {
  if (!db) return showToast("Firebase belum tersambung.");
  const ref = dayRef().child("queue").child(id);
  try {
    await ref.transaction(q => {
      if (!q || q.status !== "Menunggu") return;
      q.status = "Dilewati";
      q.finished = formatShortTime();
      q.finishedAt = Date.now();
      return q;
    });
  } catch (err) {
    console.error(err);
    showToast("Gagal melewati antrean.");
  }
}

function openAddModal() {
  document.getElementById("modal").classList.add("show");
  document.getElementById("formCompany").focus();
}

function closeAddModal() {
  document.getElementById("modal").classList.remove("show");
  document.getElementById("addForm").reset();
}

async function addQueue(e) {
  e.preventDefault();
  if (!db) return showToast("Firebase belum tersambung.");

  const company = document.getElementById("formCompany").value.trim();
  const service = document.getElementById("formService").value;
  const loketValue = document.getElementById("formLoket").value;
  if (!company || !service) return;

  try {
    const number = await nextNumber(loketValue);
    const ref = dayRef().child("queue").push();
    const newItem = {
      id: ref.key,
      number,
      company,
      service,
      loket: "Loket " + loketValue,
      status: "Menunggu",
      created: formatShortTime(),
      createdAt: Date.now(),
      dateKey: activeDateKey,
      finished: ""
    };

    await ref.set(newItem);
    closeAddModal();
    showToast(`Antrean ${number} berhasil ditambahkan.`);
  } catch (err) {
    console.error(err);
    showToast("Gagal menambahkan antrean.");
  }
}

document.getElementById("addForm").addEventListener("submit", addQueue);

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

document.getElementById("historyDate").value = activeDateKey;
document.getElementById("historyDate").addEventListener("change", e => {
  historyDateKey = e.target.value || activeDateKey;
  historyAllDates = false;
  renderHistory();
});
document.getElementById("historyAllBtn").addEventListener("click", () => {
  historyAllDates = true;
  renderHistory();
});

setInterval(() => {
  const clock = document.getElementById("clock");
  if (clock) clock.textContent = `${formatTime()} WIB`;

  const today = todayKey();
  if (today !== activeDateKey) {
    // The site crossed midnight: start a fresh queue automatically.
    activeDateKey = today;
    data = queueForDay(activeDateKey);
    historyDateKey = activeDateKey;
    historyAllDates = false;
    const input = document.getElementById("historyDate");
    if (input) input.value = activeDateKey;
    render();
  }
}, 1000);

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  }[ch]));
}

initData();
