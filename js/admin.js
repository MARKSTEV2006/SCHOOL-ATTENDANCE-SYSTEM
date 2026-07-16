import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const ADMIN_EMAIL = "admin1@gmail.com";
let records = [];
let students = [];

const els = {
  total: document.getElementById("total"),
  presentCount: document.getElementById("presentCount"),
  lateCount: document.getElementById("lateCount"),
  absentCount: document.getElementById("absentCount"),
  attendanceRate: document.getElementById("attendanceRate"),
  analyticsNote: document.getElementById("analyticsNote"),
  presentBar: document.getElementById("presentBar"),
  lateBar: document.getElementById("lateBar"),
  absentBar: document.getElementById("absentBar"),
  presentPct: document.getElementById("presentPct"),
  latePct: document.getElementById("latePct"),
  absentPct: document.getElementById("absentPct"),
  recentList: document.getElementById("recentList"),
  attendanceList: document.getElementById("attendanceList"),
  recordSearch: document.getElementById("recordSearch"),
  statusFilter: document.getElementById("statusFilter"),
  studentForm: document.getElementById("studentForm"),
  studentFormTitle: document.getElementById("studentFormTitle"),
  studentMessage: document.getElementById("studentMessage"),
  studentDocId: document.getElementById("studentDocId"),
  studentName: document.getElementById("studentName"),
  studentIdInput: document.getElementById("studentIdInput"),
  studentGrade: document.getElementById("studentGrade"),
  studentSection: document.getElementById("studentSection"),
  studentAdminSearch: document.getElementById("studentAdminSearch"),
  adminStudentTable: document.getElementById("adminStudentTable"),
  studentCountLabel: document.getElementById("studentCountLabel")
};

function clean(value, fallback = "-") {
  return String(value ?? fallback)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function statusClass(status) {
  return `status-${String(status || "").toLowerCase()}`;
}

function getCounts(items) {
  return items.reduce(
    (acc, item) => {
      const status = item.status || "Unknown";
      acc.total += 1;
      acc.present += status === "Present" ? 1 : 0;
      acc.late += status === "Late" ? 1 : 0;
      acc.absent += status === "Absent" ? 1 : 0;
      return acc;
    },
    { total: 0, present: 0, late: 0, absent: 0 }
  );
}

function pct(value, total) {
  return total ? Math.round((value / total) * 100) : 0;
}

function renderAnalytics() {
  const counts = getCounts(records);
  const presentRate = pct(counts.present, counts.total);
  const lateRate = pct(counts.late, counts.total);
  const absentRate = pct(counts.absent, counts.total);

  els.total.textContent = counts.total;
  els.presentCount.textContent = counts.present;
  els.lateCount.textContent = counts.late;
  els.absentCount.textContent = counts.absent;
  els.attendanceRate.textContent = `${presentRate}%`;
  els.analyticsNote.textContent = counts.total
    ? `${counts.total} total record${counts.total === 1 ? "" : "s"} analyzed`
    : "No records yet";

  els.presentPct.textContent = `${presentRate}%`;
  els.latePct.textContent = `${lateRate}%`;
  els.absentPct.textContent = `${absentRate}%`;
  els.presentBar.style.width = `${presentRate}%`;
  els.lateBar.style.width = `${lateRate}%`;
  els.absentBar.style.width = `${absentRate}%`;
}

function recordDate(record) {
  const raw = record.createdAt?.toDate?.() || record.date || record.timestamp || "";
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? raw : parsed.toLocaleDateString();
}

function searchable(record) {
  return [record.name, record.studentId, record.teacher, record.section, record.status, record.date]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function filteredRecords() {
  const query = els.recordSearch.value.trim().toLowerCase();
  const status = els.statusFilter.value;

  return records.filter(record => {
    const matchesQuery = !query || searchable(record).includes(query);
    const matchesStatus = status === "All" || record.status === status;
    return matchesQuery && matchesStatus;
  });
}

function renderRecent() {
  const latest = records.slice(0, 5);

  if (!latest.length) {
    els.recentList.innerHTML = `
      <tr>
        <td colspan="3" class="empty-row">No recent attendance records yet.</td>
      </tr>
    `;
    return;
  }

  els.recentList.innerHTML = latest.map(record => `
    <tr>
      <td>
        <strong>${clean(record.name, "Unnamed Student")}</strong>
        <small>ID: ${clean(record.studentId)}</small>
      </td>
      <td><span class="status-pill ${statusClass(record.status)}">${clean(record.status, "Unknown")}</span></td>
      <td>${clean(recordDate(record))}</td>
    </tr>
  `).join("");
}

function renderRecords() {
  const list = filteredRecords();

  if (!list.length) {
    els.attendanceList.innerHTML = `<div class="empty-state">No attendance records match your filters.</div>`;
    return;
  }

  els.attendanceList.innerHTML = list.map(record => `
    <article class="record-card">
      <div>
        <div class="record-title">
          <strong>${clean(record.name, "Unnamed Student")}</strong>
          <span class="status-pill ${statusClass(record.status)}">${clean(record.status, "Unknown")}</span>
        </div>
        <div class="meta">
          <span>ID: ${clean(record.studentId)}</span>
          <span>Date: ${clean(recordDate(record))}</span>
          <span>Teacher: ${clean(record.teacher, "Not specified")}</span>
        </div>
      </div>
    </article>
  `).join("");
}

function studentSearchable(student) {
  return [student.name, student.studentId, student.grade, student.section]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function filteredStudents() {
  const query = els.studentAdminSearch.value.trim().toLowerCase();
  return students.filter(student => !query || studentSearchable(student).includes(query));
}

function renderStudents() {
  const list = filteredStudents();
  els.studentCountLabel.textContent = `${students.length} student record${students.length === 1 ? "" : "s"}`;

  if (!list.length) {
    els.adminStudentTable.innerHTML = `
      <tr>
        <td colspan="5" class="empty-row">No student records found.</td>
      </tr>
    `;
    return;
  }

  els.adminStudentTable.innerHTML = list.map(student => `
    <tr>
      <td><strong>${clean(student.name, "Unnamed Student")}</strong></td>
      <td>${clean(student.studentId)}</td>
      <td>${clean(student.grade)}</td>
      <td>${clean(student.section)}</td>
      <td>
        <div class="action-group">
          <button class="btn edit" data-action="edit" data-id="${clean(student.docId)}">Edit</button>
          <button class="btn delete" data-action="delete" data-id="${clean(student.docId)}">Delete</button>
        </div>
      </td>
    </tr>
  `).join("");
}

function render() {
  renderAnalytics();
  renderRecent();
  renderRecords();
  renderStudents();
}

async function load() {
  els.attendanceList.innerHTML = `<div class="empty-state">Loading attendance records...</div>`;

  try {
    const [attendanceSnap, studentSnap] = await Promise.all([
      getDocs(collection(db, "attendance")),
      getDocs(collection(db, "students"))
    ]);

    records = attendanceSnap.docs
      .map(doc => ({ id: doc.id, ...doc.data() }))
      .sort((a, b) => {
        const aDate = a.createdAt?.toDate?.() || new Date(a.date || 0);
        const bDate = b.createdAt?.toDate?.() || new Date(b.date || 0);
        return bDate - aDate;
      });
    students = studentSnap.docs
      .map(doc => ({ docId: doc.id, ...doc.data() }))
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));

    render();
  } catch (error) {
    els.attendanceList.innerHTML = `<div class="empty-state">Unable to load records. ${clean(error.message)}</div>`;
    els.adminStudentTable.innerHTML = `
      <tr>
        <td colspan="5" class="empty-row">Unable to load student records.</td>
      </tr>
    `;
  }
}

function showPanel(id) {
  document.querySelectorAll(".section").forEach(section => section.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach(button => button.classList.remove("active"));
  document.getElementById(id).classList.add("active");

  const button = [...document.querySelectorAll(".nav-btn")].find(item =>
    item.textContent.trim().toLowerCase().includes(id)
  );
  button?.classList.add("active");
}

function getStudentPayload() {
  return {
    name: els.studentName.value.trim(),
    studentId: els.studentIdInput.value.trim(),
    grade: els.studentGrade.value.trim(),
    section: els.studentSection.value.trim()
  };
}

function resetStudentForm() {
  els.studentForm.reset();
  els.studentDocId.value = "";
  els.studentFormTitle.textContent = "Add Student";
  els.studentMessage.textContent = "Create or update records for teacher attendance.";
}

function editStudent(docId) {
  const student = students.find(item => item.docId === docId);
  if (!student) return;

  els.studentDocId.value = student.docId;
  els.studentName.value = student.name || "";
  els.studentIdInput.value = student.studentId || "";
  els.studentGrade.value = student.grade || "";
  els.studentSection.value = student.section || "";
  els.studentFormTitle.textContent = "Edit Student";
  els.studentMessage.textContent = `Editing ${student.name || "student record"}.`;
  showPanel("students");
}

async function deleteStudent(docId) {
  const student = students.find(item => item.docId === docId);
  if (!student) return;

  const confirmed = confirm(`Delete ${student.name || "this student"}? This will also delete all attendance records for this ID number.`);
  if (!confirmed) return;

  els.studentMessage.textContent = "Deleting student and attendance records...";

  try {
    const attendanceQuery = query(
      collection(db, "attendance"),
      where("studentId", "==", student.studentId)
    );
    const attendanceSnap = await getDocs(attendanceQuery);
    const batch = writeBatch(db);

    attendanceSnap.docs.forEach(attendanceDoc => {
      batch.delete(doc(db, "attendance", attendanceDoc.id));
    });
    batch.delete(doc(db, "students", docId));

    await batch.commit();
    await load();
    resetStudentForm();
    els.studentMessage.textContent = `Student deleted with ${attendanceSnap.size} attendance record${attendanceSnap.size === 1 ? "" : "s"}.`;
  } catch (error) {
    els.studentMessage.textContent = `Delete failed: ${error.message}`;
  }
}

async function saveStudent(event) {
  event.preventDefault();

  const docId = els.studentDocId.value;
  const payload = getStudentPayload();

  if (!payload.name || !payload.studentId || !payload.grade || !payload.section) {
    els.studentMessage.textContent = "Please complete name, ID number, grade, and section.";
    return;
  }

  const duplicate = students.find(student =>
    student.studentId === payload.studentId && student.docId !== docId
  );

  if (duplicate) {
    els.studentMessage.textContent = "That ID number already exists.";
    return;
  }

  els.studentMessage.textContent = docId ? "Updating student..." : "Adding student...";

  try {
    if (docId) {
      await updateDoc(doc(db, "students", docId), {
        ...payload,
        updatedAt: serverTimestamp()
      });
    } else {
      await addDoc(collection(db, "students"), {
        ...payload,
        createdAt: serverTimestamp()
      });
    }

    await load();
    resetStudentForm();
    els.studentMessage.textContent = docId ? "Student updated." : "Student added.";
  } catch (error) {
    els.studentMessage.textContent = `Save failed: ${error.message}`;
  }
}

async function logout() {
  try {
    await signOut(auth);
  } finally {
    localStorage.removeItem("userEmail");
    localStorage.removeItem("userRole");
    window.location.href = "login.html";
  }
}

els.recordSearch.addEventListener("input", renderRecords);
els.statusFilter.addEventListener("change", renderRecords);
els.studentAdminSearch.addEventListener("input", renderStudents);
els.studentForm.addEventListener("submit", saveStudent);
els.adminStudentTable.addEventListener("click", event => {
  const button = event.target.closest("button[data-action][data-id]");
  if (!button) return;

  if (button.dataset.action === "edit") {
    editStudent(button.dataset.id);
  }

  if (button.dataset.action === "delete") {
    deleteStudent(button.dataset.id);
  }
});

window.load = load;
window.showPanel = showPanel;
window.logout = logout;
window.resetStudentForm = resetStudentForm;

onAuthStateChanged(auth, user => {
  const savedEmail = localStorage.getItem("userEmail");
  const email = (user?.email || savedEmail || "").toLowerCase();

  if (email !== ADMIN_EMAIL) {
    window.location.href = "login.html";
    return;
  }

  load();
});
