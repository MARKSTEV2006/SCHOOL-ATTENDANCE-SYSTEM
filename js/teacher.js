import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  addDoc, collection, doc, getDoc, getDocs, query,
  serverTimestamp, updateDoc, where
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const now = new Date();
const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
const todayLabel = now.toLocaleDateString();
let currentUser = null;
let teacherProfile = {};
let students = [];
let records = [];

const byId = id => document.getElementById(id);
const els = {
  studentTable: byId("studentTable"), studentSearch: byId("studentSearch"),
  sectionFilter: byId("sectionFilter"), attendanceFilter: byId("attendanceFilter"),
  saveStatus: byId("saveStatus"), markVisiblePresent: byId("markVisiblePresent"),
  teacherTotal: byId("teacherTotal"), teacherPresent: byId("teacherPresent"),
  teacherLate: byId("teacherLate"), teacherAbsent: byId("teacherAbsent"),
  teacherUnmarked: byId("teacherUnmarked"), teacherIdentity: byId("teacherIdentity"),
  teacherStudentForm: byId("teacherStudentForm"), teacherStudentDocId: byId("teacherStudentDocId"),
  teacherStudentName: byId("teacherStudentName"), teacherStudentId: byId("teacherStudentId"),
  teacherStudentGrade: byId("teacherStudentGrade"), teacherStudentSection: byId("teacherStudentSection"),
  teacherStudentMessage: byId("teacherStudentMessage"), recordsSearch: byId("recordsSearch"),
  recordsDate: byId("recordsDate"), teacherRecordsTable: byId("teacherRecordsTable")
};

function clean(value, fallback = "-") {
  return String(value ?? fallback).replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}
function studentId(student) { return student.studentId || ""; }
function todayRecord(id) { return records.find(item => item.studentId === id && item.dateKey === todayKey); }
function statusFor(student) { return todayRecord(studentId(student))?.status || "Not marked"; }
function recordTime(item) {
  return item.updatedAt?.toMillis?.() || item.createdAt?.toMillis?.() || Date.parse(item.dateKey || item.date || "") || 0;
}

function visibleStudents() {
  const text = els.studentSearch.value.trim().toLowerCase();
  const section = els.sectionFilter.value;
  const status = els.attendanceFilter.value;
  return students.filter(student => {
    const haystack = [student.name, student.studentId, student.grade, student.section].join(" ").toLowerCase();
    return (!text || haystack.includes(text)) &&
      (section === "All" || student.section === section) &&
      (status === "All" || statusFor(student) === status);
  });
}

function renderAttendance() {
  const sections = [...new Set(students.map(item => item.section).filter(Boolean))].sort();
  const selected = els.sectionFilter.value;
  els.sectionFilter.innerHTML = `<option value="All">All Sections</option>${sections.map(s => `<option>${clean(s)}</option>`).join("")}`;
  if (sections.includes(selected)) els.sectionFilter.value = selected;

  const counts = { total: students.length, Present: 0, Late: 0, Absent: 0, unmarked: 0 };
  students.forEach(student => {
    const status = statusFor(student);
    if (status === "Not marked") counts.unmarked += 1;
    else counts[status] += 1;
  });
  els.teacherTotal.textContent = counts.total;
  els.teacherPresent.textContent = counts.Present;
  els.teacherLate.textContent = counts.Late;
  els.teacherAbsent.textContent = counts.Absent;
  els.teacherUnmarked.textContent = counts.unmarked;

  const list = visibleStudents();
  els.markVisiblePresent.disabled = !list.length;
  els.studentTable.innerHTML = list.length ? list.map(student => {
    const status = statusFor(student);
    const badge = status === "Not marked" ? "status-neutral" : `status-${status.toLowerCase()}`;
    return `<tr>
      <td><div class="student-cell"><strong>${clean(student.name)}</strong><span>ID: ${clean(student.studentId)}</span></div></td>
      <td><div class="student-cell compact"><strong>${clean(student.grade)}</strong><span>${clean(student.section)}</span></div></td>
      <td><span class="status-pill ${badge}">${clean(status)}</span></td>
      <td><div class="action-group attendance-actions">
        <button class="btn present" data-id="${clean(student.studentId)}" data-status="Present">Present</button>
        <button class="btn late" data-id="${clean(student.studentId)}" data-status="Late">Late</button>
        <button class="btn absent" data-id="${clean(student.studentId)}" data-status="Absent">Absent</button>
        <button class="btn edit" data-edit="${clean(student.docId)}">Edit</button>
      </div></td>
    </tr>`;
  }).join("") : `<tr><td colspan="4" class="empty-row">No students found.</td></tr>`;
}

function renderRecords() {
  const search = els.recordsSearch.value.trim().toLowerCase();
  const date = els.recordsDate.value;
  const list = students.filter(student =>
    !search || [student.name, student.studentId].join(" ").toLowerCase().includes(search)
  );
  els.teacherRecordsTable.innerHTML = list.length ? list.map(student => {
    let history = records.filter(item => item.studentId === student.studentId)
      .sort((a, b) => recordTime(b) - recordTime(a));
    if (date) history = history.filter(item => item.dateKey === date);
    const count = status => history.filter(item => item.status === status).length;
    const days = history.slice(0, 8).map(item =>
      `<span class="history-chip ${String(item.status).toLowerCase()}">${clean(item.dateKey || item.date)} · ${clean(item.status)}</span>`
    ).join("");
    return `<tr>
      <td><div class="student-cell"><strong>${clean(student.name)}</strong><span>ID: ${clean(student.studentId)}</span></div></td>
      <td><strong class="count-present">${count("Present")}</strong></td>
      <td><strong class="count-late">${count("Late")}</strong></td>
      <td><strong class="count-absent">${count("Absent")}</strong></td>
      <td>${history.length}</td>
      <td><div class="history-list">${days || '<span class="muted">No records</span>'}</div></td>
    </tr>`;
  }).join("") : `<tr><td colspan="6" class="empty-row">No student records found.</td></tr>`;
}

async function loadStudents() {
  if (!currentUser) return;
  els.saveStatus.textContent = "Loading your class...";
  try {
    const [studentSnap, recordSnap] = await Promise.all([
      getDocs(query(collection(db, "students"), where("ownerUid", "==", currentUser.uid))),
      getDocs(query(collection(db, "attendance"), where("ownerUid", "==", currentUser.uid)))
    ]);
    students = studentSnap.docs.map(item => ({ docId: item.id, ...item.data() }))
      .sort((a, b) => String(a.name).localeCompare(String(b.name)));
    records = recordSnap.docs.map(item => ({ docId: item.id, ...item.data() }));
    renderAttendance();
    renderRecords();
    els.saveStatus.textContent = `${students.length} student${students.length === 1 ? "" : "s"} in your class`;
  } catch (error) {
    els.saveStatus.textContent = `Unable to load: ${error.message}`;
  }
}

function resetTeacherStudentForm() {
  els.teacherStudentForm.reset();
  els.teacherStudentDocId.value = "";
  els.teacherStudentMessage.textContent = "Add a new student or select Edit from the class list.";
}
function editStudent(docId) {
  const student = students.find(item => item.docId === docId);
  if (!student) return;
  els.teacherStudentDocId.value = docId;
  els.teacherStudentName.value = student.name || "";
  els.teacherStudentId.value = student.studentId || "";
  els.teacherStudentGrade.value = student.grade || "";
  els.teacherStudentSection.value = student.section || "";
  els.teacherStudentMessage.textContent = `Editing ${student.name}.`;
  els.teacherStudentForm.scrollIntoView({ behavior: "smooth", block: "center" });
}
async function saveStudent(event) {
  event.preventDefault();
  const docId = els.teacherStudentDocId.value;
  const payload = {
    name: els.teacherStudentName.value.trim(), studentId: els.teacherStudentId.value.trim(),
    grade: els.teacherStudentGrade.value.trim(), section: els.teacherStudentSection.value.trim(),
    ownerUid: currentUser.uid, teacherEmail: currentUser.email,
    teacherName: teacherProfile.name || currentUser.email
  };
  if (!payload.name || !payload.studentId || !payload.grade || !payload.section) {
    els.teacherStudentMessage.textContent = "Please complete all fields."; return;
  }
  if (students.some(item => item.studentId === payload.studentId && item.docId !== docId)) {
    els.teacherStudentMessage.textContent = "That student ID already exists in your class."; return;
  }
  try {
    if (docId) await updateDoc(doc(db, "students", docId), { ...payload, updatedAt: serverTimestamp() });
    else await addDoc(collection(db, "students"), { ...payload, createdAt: serverTimestamp() });
    await loadStudents();
    resetTeacherStudentForm();
    els.teacherStudentMessage.textContent = docId ? "Student updated." : "Student added.";
  } catch (error) { els.teacherStudentMessage.textContent = `Save failed: ${error.message}`; }
}

async function mark(id, status, silent = false) {
  const student = students.find(item => item.studentId === id);
  if (!student) return false;
  const existing = todayRecord(id);
  const payload = {
    ownerUid: currentUser.uid, teacherEmail: currentUser.email,
    teacherName: teacherProfile.name || currentUser.email,
    studentId: id, studentDocId: student.docId, name: student.name,
    grade: student.grade, section: student.section, status,
    date: todayLabel, dateKey: todayKey, updatedAt: serverTimestamp()
  };
  try {
    if (existing) await updateDoc(doc(db, "attendance", existing.docId), payload);
    else await addDoc(collection(db, "attendance"), { ...payload, createdAt: serverTimestamp() });
    if (!silent) {
      await loadStudents();
      els.saveStatus.textContent = `${student.name} marked ${status}.`;
    }
    return true;
  } catch (error) { els.saveStatus.textContent = `Save failed: ${error.message}`; return false; }
}
async function markVisiblePresent() {
  const list = visibleStudents().filter(item => statusFor(item) !== "Present");
  if (!list.length) return;
  if (!confirm(`Mark ${list.length} visible student${list.length === 1 ? "" : "s"} present?`)) return;
  els.saveStatus.textContent = "Saving attendance...";
  for (const student of list) await mark(student.studentId, "Present", true);
  await loadStudents();
}
function switchView(view) {
  byId("attendanceView").hidden = view !== "attendance";
  byId("recordsView").hidden = view !== "records";
  document.querySelectorAll("[data-teacher-view]").forEach(button =>
    button.classList.toggle("active", button.dataset.teacherView === view)
  );
  if (view === "records") renderRecords();
}
async function logout() {
  await signOut(auth).catch(() => {});
  localStorage.clear();
  window.location.href = "login.html";
}

els.studentSearch.addEventListener("input", renderAttendance);
els.sectionFilter.addEventListener("change", renderAttendance);
els.attendanceFilter.addEventListener("change", renderAttendance);
els.recordsSearch.addEventListener("input", renderRecords);
els.recordsDate.addEventListener("change", renderRecords);
els.markVisiblePresent.addEventListener("click", markVisiblePresent);
els.teacherStudentForm.addEventListener("submit", saveStudent);
els.studentTable.addEventListener("click", event => {
  const edit = event.target.closest("[data-edit]");
  if (edit) return editStudent(edit.dataset.edit);
  const markButton = event.target.closest("[data-id][data-status]");
  if (markButton) mark(markButton.dataset.id, markButton.dataset.status);
});
document.querySelectorAll("[data-teacher-view]").forEach(button =>
  button.addEventListener("click", () => switchView(button.dataset.teacherView))
);
window.loadStudents = loadStudents;
window.logout = logout;
window.resetTeacherStudentForm = resetTeacherStudentForm;

onAuthStateChanged(auth, async user => {
  if (!user) return window.location.href = "login.html";
  if (user.email?.toLowerCase() === "admin1@gmail.com") return window.location.href = "admin.html";
  currentUser = user;
  const profile = await getDoc(doc(db, "users", user.uid));
  teacherProfile = profile.exists() ? profile.data() : { name: user.email, role: "teacher" };
  els.teacherIdentity.textContent = `${teacherProfile.name || "Teacher"} · ${user.email}`;
  loadStudents();
});
