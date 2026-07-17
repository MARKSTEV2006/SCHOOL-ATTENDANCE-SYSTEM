import {
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { auth, db } from "./firebase.js";

const ADMIN_EMAIL = "admin1@gmail.com";

function friendlyError(error) {
  const errors = {
    "auth/email-already-in-use": "This email already has an account.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/weak-password": "Password must contain at least 6 characters.",
    "auth/invalid-credential": "Incorrect email or password.",
    "auth/too-many-requests": "Too many attempts. Please wait and try again.",
    "auth/network-request-failed": "Network error. Check your internet connection."
  };
  return errors[error.code] || error.message;
}

async function getUserRole(user) {
  if (user.email?.toLowerCase() === ADMIN_EMAIL) return "admin";
  const profile = await getDoc(doc(db, "users", user.uid));
  if (profile.data()?.status === "suspended") throw new Error("This account is suspended. Contact the administrator.");
  return profile.exists() ? profile.data().role || "teacher" : "teacher";
}

async function login() {
  const email = document.getElementById("email").value.trim().toLowerCase();
  const password = document.getElementById("password").value;
  const message = document.getElementById("loginMessage");

  if (!email || !password) {
    message.textContent = "Please enter your email and password.";
    return;
  }

  try {
    message.textContent = "Signing in...";
    const credential = await signInWithEmailAndPassword(auth, email, password);
    const role = await getUserRole(credential.user);
    localStorage.setItem("userEmail", credential.user.email || email);
    localStorage.setItem("userRole", role);
    if (role !== "student") throw Object.assign(new Error("This portal is for students only."), { code: "portal/wrong-role" });
    window.location.href = "student-profile.html";
  } catch (error) {
    await signOut(auth).catch(() => {});
    message.textContent = friendlyError(error);
  }
}

function togglePassword() {
  const password = document.getElementById("password");
  const button = document.querySelector(".password-toggle");
  const isHidden = password.type === "password";
  password.type = isHidden ? "text" : "password";
  button.textContent = isHidden ? "Hide" : "Show";
}

async function forgotPassword() {
  const email = document.getElementById("email").value.trim().toLowerCase();
  const message = document.getElementById("loginMessage");
  if (!email) {
    message.textContent = "Enter your email first.";
    return;
  }
  try {
    await sendPasswordResetEmail(auth, email);
    message.textContent = "Password reset email sent.";
  } catch (error) {
    message.textContent = friendlyError(error);
  }
}

document.addEventListener("keydown", event => {
  if (event.key === "Enter") login();
});

window.login = login;
window.togglePassword = togglePassword;
window.forgotPassword = forgotPassword;
