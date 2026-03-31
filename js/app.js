import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  addDoc,
  query,
  onSnapshot,
  deleteDoc,
  doc,
  orderBy,
  getDocs,
  setDoc,
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDsZTqK-b8ZOj1lEC4S6Vo0Qq2st8-eBvQ",
  authDomain: "mgmt-uang.firebaseapp.com",
  projectId: "mgmt-uang",
  storageBucket: "mgmt-uang.firebasestorage.app",
  messagingSenderId: "826815616899",
  appId: "1:826815616899:web:f8e3df4a70ee57496f48b6",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// --- UI HELPERS (TOAST & CONFIRM) ---

export function showToast(message, type = "success") {
  const container = document.getElementById("notificationContainer");
  if (!container) return;

  const toast = document.createElement("div");
  const icon =
    type === "success"
      ? '<span class="text-green-500">●</span>'
      : '<span class="text-red-500">●</span>';

  toast.className =
    "notification-ios pointer-events-auto flex items-center gap-3 px-5 py-3 rounded-2xl min-w-[220px]";
  toast.innerHTML = `
    <div class="text-[10px]">${icon}</div>
    <div class="text-[13px] font-medium text-slate-700">${message}</div>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(-10px)";
    toast.style.transition = "all 0.4s ease";
    setTimeout(() => toast.remove(), 400);
  }, 3000);
}

let confirmAction = null;
export function askConfirm(title, message, onConfirm) {
  const modal = document.getElementById("confirmModal");
  document.getElementById("modalTitle").innerText = title;
  document.getElementById("modalMsg").innerText = message;
  modal.style.display = "flex";
  confirmAction = onConfirm;
}

// Global Event Listeners for Modal
if (document.getElementById("cancelBtn")) {
  document.getElementById("cancelBtn").onclick = () => {
    document.getElementById("confirmModal").style.display = "none";
  };
}

if (document.getElementById("confirmBtn")) {
  document.getElementById("confirmBtn").onclick = () => {
    if (confirmAction) confirmAction();
    document.getElementById("confirmModal").style.display = "none";
  };
}

// --- AUTHENTICATION ---
const loginForm = document.getElementById("loginForm");
if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    // Ambil elemen input
    const emailInput = document.getElementById("email");
    const passwordInput = document.getElementById("password");
    const errorMsg = document.getElementById("errorMessage");

    let userInput = emailInput.value.trim().toLowerCase();
    const password = passwordInput.value;

    // Otomatis tambahkan @gmail.com jika hanya username yang diinput
    let finalEmail = userInput.includes("@")
      ? userInput
      : `${userInput}@gmail.com`;

    try {
      await signInWithEmailAndPassword(auth, finalEmail, password);
      window.location.href = "dashboard.html";
    } catch (error) {
      // 1. Munculkan pesan error
      errorMsg.innerText = "Login Gagal! Username atau Password salah.";
      errorMsg.classList.remove("hidden");

      // 2. OTOMATIS: Kosongkan kembali inputan
      emailInput.value = "";
      passwordInput.value = "";

      // 3. Fokuskan kembali kursor ke input username (agar user bisa langsung ketik ulang)
      emailInput.focus();

      // 4. Efek getar iOS (Shake) untuk feedback visual
      errorMsg.style.animation = "shake 0.3s ease-in-out";
      setTimeout(() => {
        errorMsg.style.animation = "";
      }, 300);

      console.error("Login Error:", error.message);
    }
  });
}

document.getElementById("logoutBtn")?.addEventListener("click", () => {
  signOut(auth).then(() => (window.location.href = "index.html"));
});

// --- AUTHENTICATION ---
onAuthStateChanged(auth, (user) => {
  const isDashboard = window.location.pathname.includes("dashboard.html");
  if (!user && isDashboard) {
    window.location.href = "index.html";
  } else if (user && isDashboard) {
    // Ambil nama dari email (Logika: joko@gmail.com -> JOKO)
    const namaUser = user.email.split("@")[0].toUpperCase();

    // Tampilkan ke Navbar
    const navUserElem = document.getElementById("navUser");
    if (navUserElem) navUserElem.innerText = namaUser;

    // Load data utama
    loadData(user.uid);
    listenFamilyBalance();
    updateFamilyGlobalBalance();
  }
});

// --- CORE LOGIC ---

// --- FORMAT RUPIAH OTOMATIS SAAT KETIK ---
const amountInput = document.getElementById("amount");

if (amountInput) {
  amountInput.addEventListener("keyup", function (e) {
    // Tambahkan format titik saat mengetik
    this.value = formatRupiah(this.value);
  });
}

function formatRupiah(angka) {
  let number_string = angka.replace(/[^,\d]/g, "").toString(),
    split = number_string.split(","),
    sisa = split[0].length % 3,
    rupiah = split[0].substr(0, sisa),
    ribuan = split[0].substr(sisa).match(/\d{3}/gi);

  if (ribuan) {
    let separator = sisa ? "." : "";
    rupiah += separator + ribuan.join(".");
  }

  return rupiah;
}

async function updateFamilyGlobalBalance() {
  const snapshot = await getDocs(collection(db, "transactions"));
  let total = 0;
  snapshot.forEach((doc) => {
    const data = doc.data();
    total += data.type === "income" ? data.amount : -data.amount;
  });
  await setDoc(doc(db, "summary", "family_balance"), { totalAmount: total });
}

function listenFamilyBalance() {
  onSnapshot(doc(db, "summary", "family_balance"), (docSnap) => {
    if (docSnap.exists()) {
      document.getElementById("familyTotal").innerText =
        `Rp ${docSnap.data().totalAmount.toLocaleString()}`;
    }
  });
}

const addBtn = document.getElementById("addBtn");
if (addBtn) {
  addBtn.addEventListener("click", async () => {
    const user = auth.currentUser;
    const type = document.getElementById("type").value;
    const amountRaw = document.getElementById("amount").value;
    const descInput = document.getElementById("description");

    // HAPUS TITIK agar bisa diproses sebagai angka oleh Firebase
    const amount = parseInt(amountRaw.replace(/\./g, ""));
    const description = descInput.value;

    if (!amount || !description) {
      showToast("Lengkapi data nominal dan keterangan!", "error");
      return;
    }

    const namaUser = user.email.split("@")[0].toUpperCase();

    try {
      await addDoc(collection(db, "transactions"), {
        uid: user.uid,
        userName: namaUser,
        type: type,
        amount: amount, // Disimpan tetap sebagai angka murni
        description: description,
        createdAt: new Date().getTime(),
      });
      await updateFamilyGlobalBalance();

      document.getElementById("amount").value = "";
      descInput.value = "";
      showToast("Transaksi berhasil dicatat!");
    } catch (e) {
      console.error(e);
      showToast("Gagal menyimpan data", "error");
    }
  });
}

function loadData(myUid) {
  const q = query(collection(db, "transactions"), orderBy("createdAt", "desc"));
  onSnapshot(q, (snapshot) => {
    let listHTML = "";
    let income = 0;
    let expense = 0;

    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      const isIncome = data.type === "income";

      const dateObj = new Date(data.createdAt);
      const tgl = dateObj.getDate().toString().padStart(2, "0");
      const bln = (dateObj.getMonth() + 1).toString().padStart(2, "0");
      const thn = dateObj.getFullYear();
      const jam = dateObj.getHours().toString().padStart(2, "0");
      const mnt = dateObj.getMinutes().toString().padStart(2, "0");
      const waktuLengkap = `${tgl}/${bln}/${thn} ${jam}:${mnt}`;

      if (data.uid === myUid) {
        if (isIncome) income += data.amount;
        else expense += data.amount;
      }

      listHTML += `
<tr class="group hover:bg-white/40 transition-all duration-300">
    <td class="p-4 w-24">
        <div class="flex flex-col">
            <span class="text-[9px] font-extrabold px-2 py-0.5 rounded-full w-fit ${data.userName === "JOKO" ? "bg-blue-500/10 text-blue-600" : "bg-purple-500/10 text-purple-600"}">
                ${data.userName || "USER"}
            </span>
            <span class="text-[9px] text-slate-400 mt-1 font-medium italic">${waktuLengkap}</span>
        </div>
    </td>
    <td class="p-4">
        <p class="text-sm font-semibold text-slate-700">${data.description}</p>
    </td>
    <td class="p-4 text-left">
        <p class="text-sm font-bold ${data.type === "income" ? "text-green-600" : "text-red-600"}">
            ${data.type === "income" ? "+" : "-"} Rp ${data.amount.toLocaleString()}
        </p>
    </td>
    <td class="p-4 text-center w-16">
        ${
          data.uid === myUid
            ? `
            <button onclick="handleDelete('${docSnap.id}')" class="p-2 hover:bg-red-500/10 rounded-full text-red-400 transition-colors">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
            </button>
        `
            : '<span class="text-[10px] text-slate-300 italic">Privat</span>'
        }
    </td>
</tr>`;
    });

    document.getElementById("transactionList").innerHTML = listHTML;
    document.getElementById("totalIncome").innerText =
      `Rp ${income.toLocaleString()}`;
    document.getElementById("totalExpense").innerText =
      `Rp ${expense.toLocaleString()}`;
    document.getElementById("totalBalance").innerText =
      `Rp ${(income - expense).toLocaleString()}`;
  });
}

// Handle Delete with iOS Confirmation
window.handleDelete = (id) => {
  askConfirm(
    "Hapus Transaksi",
    "Data ini akan dihapus secara permanen. Lanjutkan?",
    async () => {
      try {
        await deleteDoc(doc(db, "transactions", id));
        await updateFamilyGlobalBalance();
        showToast("Transaksi telah dihapus");
      } catch (e) {
        showToast("Gagal menghapus data", "error");
      }
    },
  );
};
