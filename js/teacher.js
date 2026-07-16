import { auth, db } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const TEACHER_EMAIL = "teacher@school.com";
const todayDate = new Date();
const today = todayDate.toLocaleDateString();
const todayKey = [
  todayDate.getFullYear(),
  String(todayDate.getMonth() + 1).padStart(2, "0"),
  String(todayDate.getDate()).padStart(2, "0")
].join("-");

let students = [];
let todayMarks = [];

const els = {
  studentTable: document.getElementById("studentTable"),
  studentSearch: document.getElementById("studentSearch"),
  sectionFilter: document.getElementById("sectionFilter"),
  attendanceFilter: document.getElementById("attendanceFilter"),
  saveStatus: document.getElementById("saveStatus"),
  markVisiblePresent: document.getElementById("markVisiblePresent"),
  teacherTotal: document.getElementById("teacherTotal"),
  teacherPresent: document.getElementById("teacherPresent"),
  teacherLate: document.getElementById("teacherLate"),
  teacherAbsent: document.getElementById("teacherAbsent"),
  teacherUnmarked: document.getElementById("teacherUnmarked"),
  teacherStudentForm: document.getElementById("teacherStudentForm"),
  teacherStudentDocId: document.getElementById("teacherStudentDocId"),
  teacherStudentName: document.getElementById("teacherStudentName"),
  teacherStudentId: document.getElementById("teacherStudentId"),
  teacherStudentGrade: document.getElementById("teacherStudentGrade"),
  teacherStudentSection: document.getElementById("teacherStudentSection"),
  teacherStudentMessage: document.getElementById("teacherStudentMessage")
};

function clean(value, fallback = "-") {
  return String(value ?? fallback)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function getStudentId(student) {
  return student.studentId || student.id || student.lrn || "";
}

function getSections() {
  return [...new Set(students.map(student => student.section).filter(Boolean))].sort();
}

function updateSectionFilter() {
  const current = els.sectionFilter.value;
  const sections = getSections();

  els.sectionFilter.innerHTML = `
    <option value="All">All Sections</option>
    ${sections.map(section => `<option value="${clean(section)}">${clean(section)}</option>`).join("")}
  `;

  if (sections.includes(current)) {
    els.sectionFilter.value = current;
  }
}

function markTime(mark) {
  return mark.updatedAt?.toMillis?.() || mark.createdAt?.toMillis?.() || Date.parse(mark.date || "") || 0;
}

function currentMark(studentId) {
  return todayMarks.find(mark => mark.studentId === studentId);
}

function statusFor(student) {
  const id = getStudentId(student);
  return currentMark(id)?.status || "Not marked";
}

function filteredStudents() {
  const search = els.studentSearch.value.trim().toLowerCase();
  const section = els.sectionFilter.value;
  const attendanceStatus = els.attendanceFilter.value;

  return students.filter(student => {
    const status = statusFor(student);
    const haystack = [student.name, getStudentId(student), student.grade, student.section]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    const matchesSearch = !search || haystack.includes(search);
    const matchesSection = section === "All" || student.section === section;
    const matchesStatus = attendanceStatus === "All" || status === attendanceStatus;
    return matchesSearch && matchesSection && matchesStatus;
  });
}

function getCounts() {
  return students.reduce(
    (counts, student) => {
      const status = statusFor(student);
      counts.total += 1;
      counts.present += status === "Present" ? 1 : 0;
      counts.late += status === "Late" ? 1 : 0;
      counts.absent += status === "Absent" ? 1 : 0;
      counts.unmarked += status === "Not marked" ? 1 : 0;
      return counts;
    },
    { total: 0, present: 0, late: 0, absent: 0, unmarked: 0 }
  );
}

function renderSummary() {
  const counts = getCounts();
  els.teacherTotal.textContent = counts.total;
  els.teacherPresent.textContent = counts.present;
  els.teacherLate.textContent = counts.late;
  els.teacherAbsent.textContent = counts.absent;
  els.teacherUnmarked.textContent = counts.unmarked;
}

function render() {
  updateSectionFilter();
  renderSummary();

  const visible = filteredStudents();
  els.markVisiblePresent.disabled = visible.length === 0;

  if (!visible.length) {
    els.studentTable.innerHTML = `
      <tr>
        <td colspan="4" class="empty-row">No students found.</td>
      </tr>
    `;
    return;
  }

  els.studentTable.innerHTML = visible.map(student => {
    const id = getStudentId(student);
    const mark = currentMark(id);
    const status = mark?.status || "Not marked";
    const statusClass = mark ? `status-${mark.status.toLowerCase()}` : "status-neutral";
    const disabled = id ? "" : " disabled";

    return `
      <tr>
        <td>
          <div class="student-cell">
            <strong>${clean(student.name, "Unnamed Student")}</strong>
            <span>ID: ${clean(id)}</span>
          </div>
        </td>
        <td>
          <div class="student-cell compact">
            <strong>${clean(student.grade, "Unassigned")}</strong>
            <span>${clean(student.section, "Unassigned")}</span>
          </div>
        </td>
        <td><span class="status-pill ${statusClass}">${clean(status)}</span></td>
        <td>
          <div class="action-group attendance-actions">
            <button class="btn present" data-id="${clean(id)}" data-status="Present"${disabled}>Present</button>
            <button class="btn late" data-id="${clean(id)}" data-status="Late"${disabled}>Late</button>
            <button class="btn absent" data-id="${clean(id)}" data-status="Absent"${disabled}>Absent</button>
            <button class="btn edit" data-edit-student="${clean(student.docId)}">Edit</button>
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function collapseTodayMarks(items) {
  const latestByStudent = new Map();

  items
    .filter(mark => mark.dateKey === todayKey || (!mark.dateKey && mark.date === today))
    .sort((a, b) => markTime(b) - markTime(a))
    .forEach(mark => {
      if (!latestByStudent.has(mark.studentId)) {
        latestByStudent.set(mark.studentId, mark);
      }
    });

  return [...latestByStudent.values()];
}

function resetTeacherStudentForm() {
  els.teacherStudentForm.reset();
  els.teacherStudentDocId.value = "";
  els.teacherStudentMessage.textContent = "Add a new student or select Edit from the class list.";
}

function editTeacherStudent(docId) {
  const student = students.find(item => item.docId === docId);
  if (!student) return;

  els.teacherStudentDocId.value = student.docId;
  els.teacherStudentName.value = student.name || "";
  els.teacherStudentId.value = getStudentId(student);
  els.teacherStudentGrade.value = student.grade || "";
  els.teacherStudentSection.value = student.section || "";
  els.teacherStudentMessage.textContent = `Editing ${student.name || "student"}.`;
  els.teacherStudentForm.scrollIntoView({ behavior: "smooth", block: "center" });
}

async function saveTeacherStudent(event) {
  event.preventDefault();
  const docId = els.teacherStudentDocId.value;
  const payload = {
    name: els.teacherStudentName.value.trim(),
    studentId: els.teacherStudentId.value.trim(),
    grade: els.teacherStudentGrade.value.trim(),
    section: els.teacherStudentSection.value.trim()
  };

  if (!payload.name || !payload.studentId || !payload.grade || !payload.section) {
    els.teacherStudentMessage.textContent = "Please complete all student fields.";
    return;
  }

  const duplicate = students.find(student =>
    getStudentId(student) === payload.studentId && student.docId !== docId
  );
  if (duplicate) {
    els.teacherStudentMessage.textContent = "That student ID already exists.";
    return;
  }

  els.teacherStudentMessage.textContent = docId ? "Updating student..." : "Adding student...";
  try {
    if (docId) {
      await updateDoc(doc(db, "students", docId), { ...payload, updatedAt: serverTimestamp() });
    } else {
      await addDoc(collection(db, "students"), { ...payload, createdAt: serverTimestamp() });
    }
    await loadStudents();
    resetTeacherStudentForm();
    els.teacherStudentMessage.textContent = docId ? "Student updated successfully." : "Student added successfully.";
  } catch (error) {
    els.teacherStudentMessage.textContent = `Save failed: ${error.message}`;
  }
}

async function loadTodayMarks() {
  const snap = await getDocs(collection(db, "attendance"));
  todayMarks = collapseTodayMarks(snap.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() })));
}

async function loadStudents() {
  els.saveStatus.textContent = "Loading records...";
  els.studentTable.innerHTML = `
    <tr>
      <td colspan="4" class="empty-row">Loading students...</td>
    </tr>
  `;

  try {
    const [studentSnap] = await Promise.all([
      getDocs(collection(db, "students")),
      loadTodayMarks()
    ]);

    students = studentSnap.docs
      .map(docSnap => ({ docId: docSnap.id, ...docSnap.data() }))
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    render();
    els.saveStatus.textContent = `${students.length} student record${students.length === 1 ? "" : "s"} loaded for today`;
  } catch (error) {
    els.studentTable.innerHTML = `
      <tr>
        <td colspan="4" class="empty-row">Unable to load students. ${clean(error.message)}</td>
      </tr>
    `;
    els.saveStatus.textContent = "Load failed";
  }
}

async function findTodayRecordId(studentId) {
  const existing = currentMark(studentId);

  if (existing?.id) {
    return existing.id;
  }

  const dateKeyQuery = query(
    collection(db, "attendance"),
    where("studentId", "==", studentId),
    where("dateKey", "==", todayKey)
  );
  const dateKeySnap = await getDocs(dateKeyQuery);

  if (!dateKeySnap.empty) {
    return dateKeySnap.docs[0].id;
  }

  const dateQuery = query(
    collection(db, "attendance"),
    where("studentId", "==", studentId),
    where("date", "==", today)
  );
  const dateSnap = await getDocs(dateQuery);

  return dateSnap.empty ? "" : dateSnap.docs[0].id;
}

async function mark(studentId, status, options = {}) {
  const student = students.find(item => getStudentId(item) === studentId);

  if (!student) {
    els.saveStatus.textContent = "Student not found.";
    return false;
  }

  const record = {
    studentId,
    name: student.name || "Unnamed Student",
    section: student.section || "",
    grade: student.grade || "",
    status,
    teacher: TEACHER_EMAIL,
    date: today,
    dateKey: todayKey,
    updatedAt: serverTimestamp()
  };

  if (!options.silent) {
    els.saveStatus.textContent = "Saving attendance...";
  }

  try {
    const existingId = await findTodayRecordId(studentId);
    let savedId = existingId;

    if (existingId) {
      await updateDoc(doc(db, "attendance", existingId), record);
    } else {
      const newRecord = await addDoc(collection(db, "attendance"), {
        ...record,
        createdAt: serverTimestamp()
      });
      savedId = newRecord.id;
    }

    todayMarks = todayMarks.filter(item => item.studentId !== studentId);
    todayMarks.unshift({ ...record, id: savedId });

    if (!options.silent) {
      render();
      els.saveStatus.textContent = `${record.name} marked ${status}.`;
    }

    return true;
  } catch (error) {
    els.saveStatus.textContent = `Save failed: ${error.message}`;
    return false;
  }
}

async function markVisiblePresent() {
  const visible = filteredStudents();
  const unmarkedOrChanged = visible.filter(student => statusFor(student) !== "Present");

  if (!visible.length) {
    els.saveStatus.textContent = "No visible students to mark.";
    return;
  }

  if (!unmarkedOrChanged.length) {
    els.saveStatus.textContent = "Visible students are already marked present.";
    return;
  }

  const confirmed = confirm(`Mark ${unmarkedOrChanged.length} visible student${unmarkedOrChanged.length === 1 ? "" : "s"} present?`);
  if (!confirmed) return;

  els.markVisiblePresent.disabled = true;
  els.saveStatus.textContent = "Marking visible students present...";

  let saved = 0;
  for (const student of unmarkedOrChanged) {
    const ok = await mark(getStudentId(student), "Present", { silent: true });
    saved += ok ? 1 : 0;
  }

  render();
  els.saveStatus.textContent = `${saved} student${saved === 1 ? "" : "s"} marked present.`;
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

els.studentSearch.addEventListener("input", render);
els.sectionFilter.addEventListener("change", render);
els.attendanceFilter.addEventListener("change", render);
els.markVisiblePresent.addEventListener("click", markVisiblePresent);
els.teacherStudentForm.addEventListener("submit", saveTeacherStudent);
els.studentTable.addEventListener("click", event => {
  const editButton = event.target.closest("button[data-edit-student]");
  if (editButton) {
    editTeacherStudent(editButton.dataset.editStudent);
    return;
  }
  const button = event.target.closest("button[data-id][data-status]");
  if (!button) return;
  mark(button.dataset.id, button.dataset.status);
});

window.loadStudents = loadStudents;
window.logout = logout;
window.resetTeacherStudentForm = resetTeacherStudentForm;

onAuthStateChanged(auth, user => {
  const savedEmail = localStorage.getItem("userEmail");
  const email = (user?.email || savedEmail || "").toLowerCase();

  if (email !== TEACHER_EMAIL) {
    window.location.href = "login.html";
    return;
  }

  loadStudents();
});
