import {
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { auth } from "./firebase.js";

const ADMIN_EMAIL = "admin1@gmail.com";
const TEACHER_EMAIL = "teacher@school.com";

function getRole(email) {
  const normalized = email.trim().toLowerCase();

  if (normalized === ADMIN_EMAIL) return "admin";
  if (normalized === TEACHER_EMAIL) return "teacher";
  return "";
}

async function login() {
  const email = document.getElementById("email").value.trim().toLowerCase();
  const password = document.getElementById("password").value;
  const message = document.getElementById("loginMessage");
  const role = getRole(email);

  message.textContent = "";

  if (!email || !password) {
    message.textContent = "Please enter your email and password.";
    return;
  }

  if (!role) {
    message.textContent = "Only the registered admin and teacher accounts can access this system.";
    return;
  }

  try {
    message.textContent = "Signing in...";
    await signInWithEmailAndPassword(auth, email, password);
    localStorage.setItem("userEmail", email);
    localStorage.setItem("userRole", role);

    window.location.href = role === "admin" ? "admin.html" : "teacher.html";
  } catch (err) {
    await signOut(auth).catch(() => {});
    const friendlyErrors = {
      "auth/invalid-credential": "Incorrect email or password.",
      "auth/user-not-found": "This account is not registered in Firebase Authentication.",
      "auth/wrong-password": "Incorrect password.",
      "auth/too-many-requests": "Too many login attempts. Please wait and try again.",
      "auth/network-request-failed": "Network error. Check your internet connection and run the site through a local server."
    };
    message.textContent = friendlyErrors[err.code] || `Login failed: ${err.message}`;
  }
}

function togglePassword() {
  const password = document.getElementById("password");
  const button = document.querySelector(".password-toggle");
  const isHidden = password.type === "password";

  password.type = isHidden ? "text" : "password";
  button.textContent = isHidden ? "Hide" : "Show";
  button.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
}

async function forgotPassword() {
  const email = document.getElementById("email").value.trim().toLowerCase();
  const message = document.getElementById("loginMessage");
  const role = getRole(email);

  if (!email) {
    message.textContent = "Enter your email first, then click forgot password.";
    return;
  }

  if (!role) {
    message.textContent = "Password reset is only available for registered school accounts.";
    return;
  }

  try {
    message.textContent = "Sending password reset email...";
    await sendPasswordResetEmail(auth, email);
    message.textContent = "Password reset email sent. Please check your inbox.";
  } catch (err) {
    message.textContent = "Reset failed: " + err.message;
  }
}

window.login = login;
window.togglePassword = togglePassword;
window.forgotPassword = forgotPassword;

document.addEventListener("keydown", event => {
  if (event.key === "Enter") {
    login();
  }
});
