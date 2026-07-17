import { auth, db } from "./firebase.js";
import { signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc, serverTimestamp, setDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
const ADMIN = "admin1@gmail.com", el = id => document.getElementById(id);
async function login() {
  const email = el("staffEmail").value.trim().toLowerCase(), password = el("staffPassword").value;
  try {
    el("staffMessage").textContent = "Verifying teacher account…";
    const credential = await signInWithEmailAndPassword(auth, email, password);
    if (email === ADMIN) return location.href = "admin.html";
    const ref = doc(db, "users", credential.user.uid), snapshot = await getDoc(ref);
    if (snapshot.exists() && snapshot.data().role === "student") throw Error("Student accounts cannot use teacher access.");
    if (snapshot.exists() && snapshot.data().status === "suspended") throw Error("This teacher account is suspended. Contact the administrator.");
    if (!snapshot.exists()) await setDoc(ref, { name: email.split("@")[0], email, role: "teacher", status: "authorized", legacyProvisioned: true, createdAt: serverTimestamp() });
    else if (snapshot.data().role !== "teacher") throw Error("This account is not authorized for teacher access.");
    location.href = "teacher.html";
  } catch (error) { await signOut(auth).catch(() => {}); el("staffMessage").textContent = error.message; }
}
el("staffLogin").addEventListener("click", login); document.addEventListener("keydown", event => { if (event.key === "Enter") login(); });
