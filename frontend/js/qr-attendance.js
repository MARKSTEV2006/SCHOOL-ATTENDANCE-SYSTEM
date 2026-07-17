import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const ADMIN_EMAIL = "admin1@gmail.com";
const el = id => document.getElementById(id);
let currentUser, isAdmin = false, students = [], events = [], scanner = null, scanLocked = false, activeProfileStudent = null;

function clean(value, fallback = "-") {
  return String(value ?? fallback).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}
function localDate(value) {
  return value ? new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "Date not set";
}
function newToken() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${crypto.getRandomValues(new Uint32Array(4)).join("-")}`;
}
function qrPayload(student) {
  return JSON.stringify({ app: "CNHS-ATTENDANCE", v: 1, sid: student.docId, token: student.qrToken });
}
function setScanMessage(message, type = "") {
  el("scanMessage").className = `scan-message ${type}`.trim();
  el("scanMessage").textContent = message;
  el("scannerBadge").textContent = type === "success" ? "Recorded" : type === "error" ? "Check failed" : "Ready";
}
function activateTab(name) {
  document.querySelectorAll(".qr-tab").forEach(button => button.classList.toggle("active", button.dataset.tab === name));
  document.querySelectorAll(".qr-panel").forEach(panel => panel.classList.remove("active"));
  el(`${name}Panel`).classList.add("active");
}

async function loadStudents() {
  const source = isAdmin ? collection(db, "students") : query(collection(db, "students"), where("ownerUid", "==", currentUser.uid));
  const snapshot = await getDocs(source);
  students = snapshot.docs.map(item => ({ docId: item.id, ...item.data() }));
  await Promise.all(students.filter(student => !student.qrToken).map(async student => {
    student.qrToken = newToken();
    await updateDoc(doc(db, "students", student.docId), { qrToken: student.qrToken, qrUpdatedAt: serverTimestamp() });
  }));
  students.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  renderProfiles();
}
function renderProfiles() {
  const term = el("studentQrSearch").value.trim().toLowerCase();
  const visible = students.filter(student => !term || [student.name, student.studentId, student.grade, student.section].join(" ").toLowerCase().includes(term));
  el("qrProfileGrid").innerHTML = visible.length ? visible.map(student => `
    <article class="student-qr-card" data-student="${clean(student.docId)}">
      <div class="qr-card-school"><img src="assets/logoCNHS-seal.jpg" alt=""><span>CNHS Student Pass</span></div>
      <div class="student-qr-code" id="qr-${clean(student.docId)}"></div>
      <h3>${clean(student.name, "Student")}</h3><p>${clean(student.studentId, "No ID")}</p>
      <div class="qr-card-meta"><span>${clean(student.grade)}</span><span>${clean(student.section)}</span></div>
      <div class="qr-card-actions"><button class="ghost-btn" data-profile="${clean(student.docId)}">View Profile</button><button class="ghost-btn download-qr" data-download="${clean(student.docId)}">Download QR</button></div>
    </article>`).join("") : `<div class="empty-state">No student profiles match your search.</div>`;
  visible.forEach(student => {
    const target = el(`qr-${student.docId}`);
    if (target && window.QRCode) new QRCode(target, { text: qrPayload(student), width: 170, height: 170, colorDark: "#211d1b", colorLight: "#ffffff", correctLevel: QRCode.CorrectLevel.H });
  });
}

async function loadEvents() {
  const snapshot = await getDocs(collection(db, "events"));
  events = snapshot.docs.map(item => ({ docId: item.id, ...item.data() })).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  renderEvents();
  const selected = el("scanEvent").value;
  el("scanEvent").innerHTML = `<option value="">Select an active event</option>${events.filter(item => item.status === "Active").map(item => `<option value="${clean(item.docId)}">${clean(item.name)} — ${clean(localDate(item.date))}</option>`).join("")}`;
  if (events.some(item => item.docId === selected && item.status === "Active")) el("scanEvent").value = selected;
}
function renderEvents() {
  el("eventCount").textContent = `${events.length} event${events.length === 1 ? "" : "s"}`;
  el("eventList").innerHTML = events.length ? events.map(event => `<article class="event-card"><div><span class="status-pill ${clean(String(event.status).toLowerCase())}">${clean(event.status)}</span><h3>${clean(event.name)}</h3><p>${clean(localDate(event.date))}${event.location ? ` · ${clean(event.location)}` : ""}</p><small>${clean(event.description, "No description")}</small></div>${isAdmin ? `<div class="event-actions"><button class="btn edit" data-edit-event="${clean(event.docId)}">Edit</button><button class="btn delete" data-delete-event="${clean(event.docId)}">Delete</button></div>` : ""}</article>`).join("") : `<div class="empty-state">No events yet.${isAdmin ? " Create the first school event." : " Ask the administrator to create one."}</div>`;
}
function resetEventForm() {
  el("eventForm").reset(); el("eventDocId").value = ""; el("eventDate").value = new Date().toISOString().slice(0, 10); el("eventStatus").value = "Active"; el("eventMessage").textContent = "";
}
async function saveEvent(event) {
  event.preventDefault();
  const payload = { name: el("eventName").value.trim(), date: el("eventDate").value, status: el("eventStatus").value, location: el("eventLocation").value.trim(), description: el("eventDescription").value.trim(), updatedAt: serverTimestamp() };
  if (!payload.name || !payload.date) return;
  const id = el("eventDocId").value; el("eventMessage").textContent = "Saving event…";
  if (id) await updateDoc(doc(db, "events", id), payload);
  else await addDoc(collection(db, "events"), { ...payload, createdBy: currentUser.uid, createdAt: serverTimestamp() });
  resetEventForm(); await loadEvents();
}
function editEvent(id) {
  const event = events.find(item => item.docId === id); if (!event) return;
  el("eventDocId").value = id; el("eventName").value = event.name || ""; el("eventDate").value = event.date || ""; el("eventStatus").value = event.status || "Active"; el("eventLocation").value = event.location || ""; el("eventDescription").value = event.description || ""; el("eventName").focus();
}

async function loadCheckins() {
  const eventId = el("scanEvent").value;
  if (!eventId) { el("checkinList").innerHTML = `<div class="empty-state">Select an event to view attendance.</div>`; el("checkinCount").textContent = "0 students checked in"; return; }
  const source = isAdmin ? query(collection(db, "eventAttendance"), where("eventId", "==", eventId)) : query(collection(db, "eventAttendance"), where("ownerUid", "==", currentUser.uid), where("eventId", "==", eventId));
  const snapshot = await getDocs(source);
  const checkins = snapshot.docs.map(item => item.data()).sort((a, b) => (b.checkedInAt?.seconds || 0) - (a.checkedInAt?.seconds || 0));
  el("checkinCount").textContent = `${checkins.length} student${checkins.length === 1 ? "" : "s"} checked in`;
  el("checkinList").innerHTML = checkins.length ? checkins.map(item => `<div class="checkin-item"><div class="checkin-avatar">${clean((item.studentName || "S")[0].toUpperCase())}</div><div><strong>${clean(item.studentName)}</strong><span>${clean(item.studentId)} · ${clean(item.grade)} ${clean(item.section)}</span></div><time>${item.checkedInAt?.toDate ? item.checkedInAt.toDate().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Just now"}</time></div>`).join("") : `<div class="empty-state">No check-ins for this event yet.</div>`;
}
async function recordScan(decodedText) {
  if (scanLocked) return; scanLocked = true;
  try {
    const eventId = el("scanEvent").value; if (!eventId) throw new Error("Select an event before scanning.");
    let payload; try { payload = JSON.parse(decodedText); } catch { throw new Error("This is not a valid CNHS student QR code."); }
    if (payload.app !== "CNHS-ATTENDANCE" || !payload.sid || !payload.token) throw new Error("This is not a valid CNHS student QR code.");
    const studentSnapshot = await getDoc(doc(db, "students", payload.sid)); if (!studentSnapshot.exists()) throw new Error("Student profile was not found.");
    const student = { docId: studentSnapshot.id, ...studentSnapshot.data() }; if (student.qrToken !== payload.token) throw new Error("This QR code is expired or invalid.");
    const selectedEvent = events.find(item => item.docId === eventId); if (!selectedEvent || selectedEvent.status !== "Active") throw new Error("This event is not active for check-in.");
    const recordRef = doc(db, "eventAttendance", `${eventId}_${student.docId}`);
    if (isAdmin && (await getDoc(recordRef)).exists()) throw new Error(`${student.name} is already checked in for this event.`);
    await setDoc(recordRef, { eventId, eventName: selectedEvent.name, eventDate: selectedEvent.date, studentDocId: student.docId, studentId: student.studentId || "", studentName: student.name || "Student", grade: student.grade || "", section: student.section || "", ownerUid: student.ownerUid, checkedInBy: currentUser.uid, checkedInEmail: currentUser.email || "", checkedInAt: serverTimestamp() });
    setScanMessage(`${student.name} checked in successfully.`, "success"); await loadCheckins();
  } catch (error) {
    const message = error.code === "permission-denied" ? "This student is already checked in, or is not assigned to your class." : error.message;
    setScanMessage(message || "Unable to record attendance.", "error");
  }
  finally { setTimeout(() => { scanLocked = false; }, 1800); }
}
async function startScanner() {
  if (!el("scanEvent").value) return setScanMessage("Select an event before starting the camera.", "error");
  if (!window.Html5Qrcode) return setScanMessage("Scanner library unavailable. Check your internet connection.", "error");
  try {
    scanner = scanner || new Html5Qrcode("qrReader"); await scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 240, height: 240 }, aspectRatio: 1 }, recordScan, () => {});
    el("startScanner").disabled = true; el("stopScanner").disabled = false; setScanMessage("Camera is active. Hold a student QR code inside the frame.");
  } catch (error) { setScanMessage(`Camera unavailable: ${error.message || error}`, "error"); }
}
async function stopScanner() {
  if (scanner?.isScanning) await scanner.stop(); el("startScanner").disabled = false; el("stopScanner").disabled = true; setScanMessage("Scanner stopped.");
}
function downloadQr(studentId) {
  const student = students.find(item => item.docId === studentId), canvas = el(`qr-${studentId}`)?.querySelector("canvas"); if (!student || !canvas) return;
  const link = document.createElement("a"); link.download = `${String(student.name || "student").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-qr.png`; link.href = canvas.toDataURL("image/png"); link.click();
}
function downloadQrFromElement(student) {
  const canvas = el("profileQrCode").querySelector("canvas"); if (!canvas) return;
  const link = document.createElement("a"); link.download = `${String(student.name || "student").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-event-qr.png`; link.href = canvas.toDataURL("image/png"); link.click();
}

async function openStudentProfile(studentId) {
  const student = students.find(item => item.docId === studentId); if (!student) return;
  activeProfileStudent = student;
  el("profileStudentName").textContent = student.name || "Student";
  el("profileStudentDetails").textContent = `${student.studentId || "No ID"} · ${student.grade || "No grade"} · ${student.section || "No section"}`;
  el("profileQrCode").innerHTML = "";
  if (window.QRCode) new QRCode(el("profileQrCode"), { text: qrPayload(student), width: 210, height: 210, colorDark: "#211d1b", colorLight: "#ffffff", correctLevel: QRCode.CorrectLevel.H });
  ["profilePresent", "profileLate", "profileAbsent", "profileEvents"].forEach(id => { el(id).textContent = "0"; });
  el("profileEventHistory").innerHTML = `<div class="empty-state">Loading attendance history…</div>`;
  el("studentProfileDialog").showModal();
  try {
    const dailySource = isAdmin ? collection(db, "attendance") : query(collection(db, "attendance"), where("ownerUid", "==", currentUser.uid));
    const eventSource = isAdmin ? collection(db, "eventAttendance") : query(collection(db, "eventAttendance"), where("ownerUid", "==", currentUser.uid));
    const [dailySnapshot, eventSnapshot] = await Promise.all([getDocs(dailySource), getDocs(eventSource)]);
    const daily = dailySnapshot.docs.map(item => item.data()).filter(item => item.studentId === student.studentId);
    const eventRecords = eventSnapshot.docs.map(item => item.data()).filter(item => item.studentDocId === student.docId).sort((a, b) => String(b.eventDate || "").localeCompare(String(a.eventDate || "")));
    el("profilePresent").textContent = daily.filter(item => item.status === "Present").length;
    el("profileLate").textContent = daily.filter(item => item.status === "Late").length;
    el("profileAbsent").textContent = daily.filter(item => item.status === "Absent").length;
    el("profileEvents").textContent = eventRecords.length;
    el("profileEventHistory").innerHTML = eventRecords.length ? eventRecords.map(item => `<article><div><strong>${clean(item.eventName, "School Event")}</strong><span>${clean(localDate(item.eventDate))}</span></div><span class="status-pill active">Checked in</span></article>`).join("") : `<div class="empty-state">No event check-ins recorded yet.</div>`;
  } catch (error) { el("profileEventHistory").innerHTML = `<div class="empty-state">Unable to load history: ${clean(error.message)}</div>`; }
}

document.querySelectorAll(".qr-tab").forEach(button => button.addEventListener("click", () => activateTab(button.dataset.tab)));
el("studentQrSearch").addEventListener("input", renderProfiles);
el("qrProfileGrid").addEventListener("click", event => {
  const profile = event.target.closest("[data-profile]"); if (profile) return openStudentProfile(profile.dataset.profile);
  const button = event.target.closest("[data-download]"); if (button) downloadQr(button.dataset.download);
});
el("closeStudentProfile").addEventListener("click", () => el("studentProfileDialog").close());
el("downloadProfileQr").addEventListener("click", () => { if (activeProfileStudent) downloadQrFromElement(activeProfileStudent); });
el("studentProfileDialog").addEventListener("click", event => { if (event.target === el("studentProfileDialog")) el("studentProfileDialog").close(); });
el("printQrProfiles").addEventListener("click", () => window.print()); el("eventForm").addEventListener("submit", saveEvent); el("clearEvent").addEventListener("click", resetEventForm);
el("eventList").addEventListener("click", async event => { const edit = event.target.closest("[data-edit-event]"); if (edit) return editEvent(edit.dataset.editEvent); const remove = event.target.closest("[data-delete-event]"); if (remove && confirm("Delete this event? Existing check-ins will remain.")) { await deleteDoc(doc(db, "events", remove.dataset.deleteEvent)); await loadEvents(); } });
el("scanEvent").addEventListener("change", loadCheckins); el("refreshCheckins").addEventListener("click", loadCheckins); el("startScanner").addEventListener("click", startScanner); el("stopScanner").addEventListener("click", stopScanner);
el("backButton").addEventListener("click", () => { window.location.href = isAdmin ? "admin.html" : "teacher.html"; });
el("logoutButton").addEventListener("click", async () => { await signOut(auth); localStorage.clear(); window.location.href = "staff-login.html"; });
window.addEventListener("beforeunload", () => { if (scanner?.isScanning) scanner.stop().catch(() => {}); });

onAuthStateChanged(auth, async user => {
  if (!user) return window.location.href = "staff-login.html";
  if (user.email?.toLowerCase() !== ADMIN_EMAIL) return window.location.href = "teacher.html";
  currentUser = user; isAdmin = user.email?.toLowerCase() === ADMIN_EMAIL; el("accountLabel").textContent = `${isAdmin ? "Administrator" : "Teacher"} · ${user.email}`; el("eventEditor").hidden = !isAdmin; resetEventForm();
  try { await Promise.all([loadStudents(), loadEvents()]); } catch (error) { setScanMessage(`Unable to load QR attendance: ${error.message}`, "error"); }
});
