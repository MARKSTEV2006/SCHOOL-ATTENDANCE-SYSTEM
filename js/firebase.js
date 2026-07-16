import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCvM8UWHamwPyNQ37syH5xX4GWf2kE0l2Y",
  authDomain: "schoolattendancepro-55971.firebaseapp.com",
  projectId: "schoolattendancepro-55971",
  storageBucket: "schoolattendancepro-55971.firebasestorage.app",
  messagingSenderId: "849611616962",
  appId: "1:849611616962:web:8f33e94453538ebe48015b",
  measurementId: "G-YZWZWPV7J3"
};

const app = initializeApp(firebaseConfig);

const auth = getAuth(app);
const db = getFirestore(app);

export { auth, db };
