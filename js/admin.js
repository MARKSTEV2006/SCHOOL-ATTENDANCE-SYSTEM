import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { collection, getDocs } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const ADMIN_EMAIL = "admin1@gmail.com";
let teachers = [];
let students = [];
let records = [];
const el = id => document.getElementById(id);

function clean(value, fallback = "-") {
  return String(value ?? fallback).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}
function teacherStats(teacher) {
  const teacherStudents = students.filter(item => item.ownerUid === teacher.uid);
  const teacherRecords = records.filter(item => item.ownerUid === teacher.uid);
  return {
    students: teacherStudents.length,
    records: teacherRecords.length,
    present: teacherRecords.filter(item => item.status === "Present").length,
    late: teacherRecords.filter(item => item.status === "Late").length,
    absent: teacherRecords.filter(item => item.status === "Absent").length
  };
}
function percentage(value, total) { return total ? Math.round(value / total * 100) : 0; }

function renderDashboard() {
  const present = records.filter(item => item.status === "Present").length;
  const absent = records.filter(item => item.status === "Absent").length;
  el("total").textContent = teachers.length;
  el("presentCount").textContent = students.length;
  el("lateCount").textContent = records.length;
  el("absentCount").textContent = absent;
  el("attendanceRate").textContent = `${percentage(present, records.length)}%`;
  el("analyticsNote").textContent = teachers.length
    ? `${teachers.length} registered teacher${teachers.length === 1 ? "" : "s"}`
    : "No registered teachers yet";

  el("recentList").innerHTML = teachers.length ? teachers.slice(0, 8).map(teacher => {
    const stats = teacherStats(teacher);
    return `<tr>
      <td><strong>${clean(teacher.name, "Teacher")}</strong><small>${clean(teacher.email)}</small></td>
      <td>${stats.students}</td><td>${stats.records}</td>
    </tr>`;
  }).join("") : `<tr><td colspan="3" class="empty-row">Teacher registrations will appear here.</td></tr>`;
}

function renderTeachers() {
  const search = el("recordSearch").value.trim().toLowerCase();
  const list = teachers.filter(teacher =>
    !search || [teacher.name, teacher.email].join(" ").toLowerCase().includes(search)
  );
  el("attendanceList").innerHTML = list.length ? list.map(teacher => {
    const stats = teacherStats(teacher);
    return `<article class="teacher-directory-card">
      <div class="teacher-directory-head">
        <div class="teacher-avatar">${clean((teacher.name || "T").charAt(0).toUpperCase())}</div>
        <div><h3>${clean(teacher.name, "Teacher")}</h3><p>${clean(teacher.email)}</p></div>
      </div>
      <div class="teacher-directory-stats">
        <span><strong>${stats.students}</strong> Students</span>
        <span><strong>${stats.records}</strong> Entries</span>
        <span class="success-text"><strong>${stats.present}</strong> Present</span>
        <span class="warning-text"><strong>${stats.late}</strong> Late</span>
        <span class="danger-text"><strong>${stats.absent}</strong> Absent</span>
      </div>
    </article>`;
  }).join("") : `<div class="empty-state">No teachers match your search.</div>`;
}
function render() { renderDashboard(); renderTeachers(); }

async function load() {
  el("attendanceList").innerHTML = `<div class="empty-state">Loading teacher records...</div>`;
  try {
    const [usersSnap, studentsSnap, recordsSnap] = await Promise.all([
      getDocs(collection(db, "users")),
      getDocs(collection(db, "students")),
      getDocs(collection(db, "attendance"))
    ]);
    teachers = usersSnap.docs.map(item => ({ uid: item.id, ...item.data() }))
      .filter(item => item.role === "teacher")
      .sort((a, b) => String(a.name).localeCompare(String(b.name)));
    students = studentsSnap.docs.map(item => item.data()).filter(item => item.ownerUid);
    records = recordsSnap.docs.map(item => item.data()).filter(item => item.ownerUid);
    render();
  } catch (error) {
    el("attendanceList").innerHTML = `<div class="empty-state">Unable to load dashboard: ${clean(error.message)}</div>`;
  }
}
function showPanel(id) {
  document.querySelectorAll(".section").forEach(section => section.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach(button => button.classList.remove("active"));
  el(id).classList.add("active");
  [...document.querySelectorAll(".nav-btn")].find(button =>
    button.textContent.trim().toLowerCase().includes(id)
  )?.classList.add("active");
}
async function logout() {
  await signOut(auth).catch(() => {});
  localStorage.clear();
  window.location.href = "login.html";
}

el("recordSearch").addEventListener("input", renderTeachers);
window.load = load;
window.showPanel = showPanel;
window.logout = logout;
onAuthStateChanged(auth, user => {
  if (!user || user.email?.toLowerCase() !== ADMIN_EMAIL) {
    window.location.href = "login.html";
    return;
  }
  load();
});
