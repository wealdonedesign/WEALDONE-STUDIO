import './style.css';
import { createOffice } from './3d/office.js';
import {
  ownerLogin,
  getOwnerSession,
  ownerLogout,
  getDashboardData,
  reviewTaskRequest,
  startTask,
  failTask,
  cancelTask,
  approveTaskResult,
  requestTaskRevision,
  getTaskReviewHistory,
  runAIWorker,
} from './lib/owner-api.js';

const app = document.querySelector('#app');

const colors = [
  '#64d8c8', '#83a9ff', '#b59cff', '#ffb86b', '#6fd6ef',
  '#ff8fb3', '#f2cf68', '#8de0a4', '#ff9b83', '#a8b6c8',
];

let office = null;
const officeTaskAssignments = new Map();
let dashboardData = null;
let selectedEmployeeId = null;
let currentSession = null;
let currentPage = 'office';
let reviewInProgress = false;
let taskActionInProgress = false;
let taskReviewInProgress = false;
let taskFilter = 'all';

function esc(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;',
    '"': '&quot;', "'": '&#039;',
  })[char]);
}

function notify(message, type = 'error') {
  let toast = document.querySelector('#app-toast');

  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'app-toast';
    document.body.appendChild(toast);
  }

  toast.className = `app-toast ${type}`;
  toast.textContent = message;
  toast.classList.add('show');

  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => toast.classList.remove('show'), 4000);
}

function statusLabel(status) {
  const value = String(status || 'inactive').toLowerCase();
  const labels = {
    active: 'ACTIVE',
    inactive: 'INACTIVE',
    busy: 'WORKING',
    working: 'WORKING',
    paused: 'PAUSED',
  };
  return labels[value] || value.toUpperCase();
}

function statusClass(status) {
  const value = String(status || 'inactive').toLowerCase();
  if (['active', 'working', 'busy'].includes(value)) return 'status-active';
  if (value === 'paused') return 'status-paused';
  return 'status-inactive';
}

function renderLoading(message) {
  app.innerHTML = `
    <div class="auth-screen">
      <div class="auth-card loading-card">
        <div class="brand-mark auth-brand">W<span>.</span></div>
        <h2>WEALDONE STUDIO</h2>
        <p>${esc(message)}</p>
        <div class="loading-spinner"></div>
      </div>
    </div>`;
}

function renderLogin() {
  app.innerHTML = `
    <div class="auth-screen">
      <form class="auth-card" id="owner-login-form">
        <div class="brand-mark auth-brand">W<span>.</span></div>
        <div class="eyebrow">WEALDONE STUDIO / OWNER ACCESS</div>
        <h1>Welcome back.</h1>
        <p class="auth-description">Masuk ke ruang kendali perusahaan AI Anda.</p>

        <label for="owner-email">EMAIL OWNER</label>
        <input id="owner-email" type="email" placeholder="nama@email.com"
          autocomplete="username" required />

        <label for="owner-password">PASSWORD</label>
        <input id="owner-password" type="password" placeholder="Masukkan password"
          autocomplete="current-password" required />

        <div id="login-error" class="login-error" role="alert"></div>
        <button class="login-submit" id="login-submit" type="submit">
          Masuk ke Owner Workspace <span>→</span>
        </button>

        <div class="auth-footer">
          <span class="security-indicator"></span>
          SECURE OWNER AUTHENTICATION
        </div>
      </form>
    </div>`;

  document.querySelector('#owner-login-form').addEventListener('submit', async (event) => {
    event.preventDefault();

    const email = document.querySelector('#owner-email').value.trim();
    const password = document.querySelector('#owner-password').value;
    const button = document.querySelector('#login-submit');
    const errorBox = document.querySelector('#login-error');

    button.disabled = true;
    button.textContent = 'Memverifikasi akun...';
    errorBox.textContent = '';

    try {
      const result = await ownerLogin(email, password);
      currentSession = result.session;
      await loadOwnerWorkspace();
    } catch (error) {
      errorBox.textContent = error.message || 'Login gagal.';
      button.disabled = false;
      button.innerHTML = 'Masuk ke Owner Workspace <span>→</span>';
    }
  });
}


function renderWorkspace() {
  // Ambil data karyawan dari Supabase dengan aman
  const employees = Array.isArray(dashboardData?.employees)
    ? dashboardData.employees
    : [];

  const officeEmployees = employees.map((employee, index) => [
    employee.name,
    employee.position || employee.department || 'AI Employee',
    colors[index % colors.length],
    employee.id,
  ]);


  app.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand-mark">W<span>.</span></div>
        <div class="brand-copy"><strong>WEALDONE</strong><small>STUDIO / OWNER</small></div>
        <div class="side-label">COMMAND</div>

        <button class="nav-item active" data-page="office"><span>◈</span> Virtual Office</button>
        <button class="nav-item" data-page="employees"><span>▦</span> Employee Control</button>
        <button class="nav-item" data-page="approvals">
          <span>✓</span> Approval Center <i id="approval-count">0</i>
        </button>
        <button class="nav-item" data-page="tasks">
          <span>⌘</span> Task Management
        </button>
        <button class="nav-item" data-page="reviews">
          <span>◉</span> Owner Review Center
          <i id="task-review-count">0</i>
        </button>
        <button class="nav-item" disabled title="Tahap berikutnya">
          <span>◷</span> Activity Monitor
        </button>

        <div class="sidebar-bottom">
          <div class="connection"><b></b><span>SUPABASE CONNECTED</span></div>
          <small>Owner Control Center<br/>Version 0.3.0</small>
        </div>
      </aside>

      <main class="main">
        <header class="topbar">
          <div>
            <div class="eyebrow">OWNER WORKSPACE / OVERVIEW</div>
            <h1 id="page-title">Virtual Office</h1>
          </div>
          <div class="top-actions">
            <span class="live-pill"><b></b> LIVE DATA</span>
            <div class="owner-avatar">O</div>
            <div class="owner-name">Owner
              <small>${esc(currentSession?.user?.email || 'Administrator')}</small>
            </div>
            <button id="refresh-dashboard" class="header-action" title="Muat ulang data">↻</button>
            <button id="logout-button" class="header-action logout-action">Keluar</button>
          </div>
        </header>

        <div id="virtual-page">
          <section class="welcome-row">
            <div>
              <div class="eyebrow">WELCOME TO YOUR AI COMPANY</div>
              <h2>Your studio, <em>in motion.</em></h2>
              <p>Ruang kendali WEALDONE STUDIO. Pantau lingkungan kerja dan tim AI Anda.</p>
            </div>
            <div class="date-chip"><span>◷</span> LIVE ENVIRONMENT</div>
          </section>

          <section class="stats">
            <article class="stat-card">
              <div class="stat-top"><span>AI EMPLOYEES</span><b>01</b></div>
              <strong id="stat-employees">0</strong>
              <small>Total karyawan terdaftar</small>
            </article>
            <article class="stat-card">
              <div class="stat-top"><span>ACTIVE EMPLOYEES</span><b>02</b></div>
              <strong id="stat-active">0</strong>
              <small id="active-description">Karyawan aktif</small>
            </article>
            <article class="stat-card">
              <div class="stat-top"><span>PENDING APPROVALS</span><b>03</b></div>
              <strong id="stat-approvals">0</strong>
              <small id="approval-description">Menunggu keputusan Owner</small>
            </article>
            <article class="stat-card">
              <div class="stat-top"><span>OPEN TASKS</span><b>04</b></div>
              <strong id="stat-tasks">0</strong>
              <small id="task-description">Tugas belum selesai</small>
            </article>
          </section>

          <section class="office-panel">
            <div class="panel-heading">
              <div>
                <div class="eyebrow">INTERACTIVE 3D ENVIRONMENT</div>
                <h3>WEALDONE Headquarters</h3>
                <p>Jelajahi kantor virtual dan pilih workstation karyawan.</p>
              </div>
              <div class="view-controls">
                <button id="reset-view">⌖ Reset view</button>
                <span>DRAG TO ORBIT · SCROLL TO ZOOM</span>
              </div>
            </div>
            <div class="office-stage">
              <div id="office-canvas"></div>
              <div class="stage-tag"><b></b> 3D OFFICE / LIVE</div>
              <div class="stage-help">Klik karakter untuk melihat profil</div>
            </div>
          </section>

          <section class="team-section">
            <div class="section-heading">
              <div><div class="eyebrow">YOUR PEOPLE</div><h3>AI Employee Directory</h3></div>
              <span id="employee-count">0 MEMBERS</span>
            </div>
            <div class="employee-grid" id="employee-grid"></div>
          </section>
        </div>

        <section id="secondary-page" hidden></section>
      </main>

      <aside class="detail-panel" id="detail-panel">
        <div class="detail-kicker">EMPLOYEE PROFILE</div>
        <div class="profile-avatar" id="profile-avatar">01</div>
        <h3 id="profile-name">Pilih karyawan</h3>
        <p id="profile-role">Pilih karyawan dari kantor atau daftar.</p>
        <div class="detail-status" id="profile-status">INACTIVE</div>
        <div class="detail-divider"></div>
        <div class="detail-label">DEPARTMENT</div>
        <p class="profile-meta" id="profile-department">-</p>
        <div class="detail-label profile-section-label">DESCRIPTION</div>
        <p class="profile-meta" id="profile-description">-</p>
        <div class="detail-label profile-section-label">SKILLS</div>
        <p class="profile-meta" id="profile-skills">-</p>
        <div class="security-note">
          <b>Owner protection</b>
          <p>Aktivasi karyawan dan eksekusi tugas tetap memerlukan persetujuan Owner.</p>
        </div>
      </aside>
    </div>`;

    office = createOffice(
    document.querySelector('#office-canvas'),
    officeEmployees,
    (index) => {
      const employee = employees[index];
      if (employee) selectEmployee(employee.id);
    }
  );

  // Sinkronisasi tugas Supabase ke karakter 3D
  office.syncTasks(dashboardData.tasks || []);

  document.querySelector('#reset-view').addEventListener('click', () => office?.reset());

  document.querySelectorAll('.nav-item[data-page]').forEach((button) => {
    button.addEventListener('click', () => switchPage(button.dataset.page));
  });

  document.querySelector('#refresh-dashboard').addEventListener('click', async () => {
    const button = document.querySelector('#refresh-dashboard');
    button.disabled = true;
    try {
      await refreshDashboardData();
      notify('Data berhasil diperbarui.', 'success');
    } catch (error) {
      notify(error.message);
    } finally {
      button.disabled = false;
    }
  });

  document.querySelector('#logout-button').addEventListener('click', async () => {
    const button = document.querySelector('#logout-button');
    button.disabled = true;
    try {
      await ownerLogout();
      currentSession = null;
      dashboardData = null;
      office = null;
      renderLogin();
    } catch (error) {
      notify(`Logout gagal: ${error.message}`);
      button.disabled = false;
    }
  });

  updateStatistics();
  renderEmployeeCards();

  if (employees.length) selectEmployee(employees[0].id);
}


function syncOfficeTasks() {
  if (!dashboardData?.employees || !dashboardData?.tasks) return;

  if (
    typeof window.assignWorkerTask !== 'function' ||
    typeof window.completeWorkerTask !== 'function'
  ) {
    console.warn('Fungsi aktivitas karyawan 3D belum tersedia.');
    return;
  }

  dashboardData.employees.forEach((employee, index) => {
    const activeTask = dashboardData.tasks.find(
      (task) =>
        task.assigned_employee_id === employee.id &&
        task.status === 'in_progress'
    );

    const previousTaskId = officeTaskAssignments.get(index);

    if (activeTask) {
      // Tugas yang sama masih berjalan: jangan ulangi animasi.
      if (previousTaskId === activeTask.id) return;

      // Ada tugas baru untuk karyawan ini.
      if (previousTaskId) {
        window.completeWorkerTask(index);
      }

      window.assignWorkerTask(index, {
        id: activeTask.id,
        title: activeTask.title,
        task_type: activeTask.task_type,
      });

      officeTaskAssignments.set(index, activeTask.id);
      return;
    }

    // Tidak ada tugas aktif: hentikan aktivitas tugas sebelumnya.
    if (previousTaskId) {
      window.completeWorkerTask(index);
      officeTaskAssignments.delete(index);
    }
  });
}


function updateStatistics() {
  const employees = dashboardData.employees || [];
  const tasks = dashboardData.tasks || [];
  const approvals = dashboardData.approvals || [];

  const active = employees.filter((item) =>
    ['active', 'working', 'busy'].includes(String(item.status).toLowerCase())
  ).length;

  const pending = approvals.filter((item) => item.status === 'pending').length;

  const openTasks = tasks.filter((item) =>
    ['pending', 'in_progress', 'in-progress'].includes(String(item.status).toLowerCase())
  ).length;

  document.querySelector('#stat-employees').textContent = employees.length;
  document.querySelector('#stat-active').textContent = active;
  document.querySelector('#stat-approvals').textContent = pending;
  document.querySelector('#stat-tasks').textContent = openTasks;
  document.querySelector('#approval-count').textContent = pending;
  const reviewCount = tasks.filter(
  item => item.status === 'review'
  ).length;

  const reviewCountElement = document.querySelector('#task-review-count');

  if (reviewCountElement) {
    reviewCountElement.textContent = reviewCount;
  }
  document.querySelector('#employee-count').textContent = `${employees.length} MEMBERS`;
  document.querySelector('#active-description').textContent = `${active} karyawan aktif`;
  document.querySelector('#approval-description').textContent = `${pending} menunggu keputusan Owner`;
  document.querySelector('#task-description').textContent = `${openTasks} tugas belum selesai`;
}

function renderEmployeeCards() {
  const container = document.querySelector('#employee-grid');
  if (!container) return;

  container.innerHTML = (dashboardData.employees || []).map((employee, index) => `
    <button class="employee-card ${employee.id === selectedEmployeeId ? 'selected' : ''}"
      data-employee-id="${esc(employee.id)}" style="--accent:${colors[index % colors.length]}">
      <span class="employee-dot"></span>
      <span class="employee-info">
        <strong>${esc(employee.name)}</strong>
        <small>${esc(employee.position || employee.department || 'AI Employee')}</small>
      </span>
      <span class="employee-status ${statusClass(employee.status)}">
        ${esc(statusLabel(employee.status))}
      </span>
    </button>
  `).join('');

  container.querySelectorAll('.employee-card').forEach((card) => {
    card.addEventListener('click', () => selectEmployee(card.dataset.employeeId));
  });
}

function selectEmployee(employeeId) {
  const employee = dashboardData.employees.find((item) => item.id === employeeId);
  if (!employee) return;

  selectedEmployeeId = employeeId;

  document.querySelectorAll('.employee-card').forEach((card) => {
    card.classList.toggle('selected', card.dataset.employeeId === employeeId);
  });

  const index = dashboardData.employees.findIndex((item) => item.id === employeeId);
  const avatar = document.querySelector('#profile-avatar');

  avatar.textContent = String(employee.employee_number ?? index + 1).padStart(2, '0');
  avatar.style.setProperty('--accent', colors[index % colors.length]);

  document.querySelector('#profile-name').textContent = employee.name;
  document.querySelector('#profile-role').textContent =
    employee.position || employee.department || 'AI Employee';

  const status = document.querySelector('#profile-status');
  status.textContent = statusLabel(employee.status);
  status.className = `detail-status ${statusClass(employee.status)}`;

  document.querySelector('#profile-department').textContent = employee.department || '-';
  document.querySelector('#profile-description').textContent = employee.description || 'Belum ada deskripsi.';
  document.querySelector('#profile-skills').textContent =
    Array.isArray(employee.skills) ? employee.skills.join(', ') : (employee.skills || '-');
}

function switchPage(page) {
  currentPage = page;

  document.querySelectorAll('.nav-item[data-page]').forEach((button) => {
    button.classList.toggle('active', button.dataset.page === page);
  });

  const virtualPage = document.querySelector('#virtual-page');
  const secondaryPage = document.querySelector('#secondary-page');
  const detailPanel = document.querySelector('#detail-panel');
  const title = document.querySelector('#page-title');

  virtualPage.hidden = page !== 'office';
  secondaryPage.hidden = page === 'office';
  detailPanel.hidden = page !== 'office';

  if (page === 'office') {
    title.textContent = 'Virtual Office';
    return;
  }

  if (page === 'employees') {
  title.textContent = 'Employee Control';
  renderEmployeeControl();
} else if (page === 'approvals') {
  title.textContent = 'Approval Center';
  renderApprovalCenter();
} else if (page === 'tasks') {
  title.textContent = 'Task Management';
  renderTaskManagement();
} else if (page === 'reviews') {
  title.textContent = 'Owner Review Center';
  renderOwnerReviewCenter();
}
}

function renderEmployeeControl() {
  const container = document.querySelector('#secondary-page');
  const employees = dashboardData.employees || [];

  const activeCount = employees.filter((item) =>
    ['active', 'working', 'busy'].includes(String(item.status).toLowerCase())
  ).length;

  container.innerHTML = `
    <div class="page-heading">
      <div>
        <div class="eyebrow">PEOPLE / EMPLOYEE DIRECTORY</div>
        <h2>Employee Control</h2>
        <p>Pantau identitas, kemampuan, dan status seluruh karyawan AI.</p>
      </div>
      <span class="page-counter">${employees.length} EMPLOYEES</span>
    </div>

    <div class="mini-stats">
      <article class="stat-card"><small>TOTAL EMPLOYEES</small><strong>${employees.length}</strong></article>
      <article class="stat-card"><small>ACTIVE EMPLOYEES</small><strong>${activeCount}</strong></article>
      <article class="stat-card"><small>INACTIVE EMPLOYEES</small><strong>${employees.length - activeCount}</strong></article>
    </div>

    <div class="data-panel">
      <div class="data-panel-heading">
        <div><h3>AI Employee Directory</h3><p>Data langsung dari database Supabase.</p></div>
      </div>
      <div class="employee-control-grid">
        ${employees.map((employee, index) => `
          <article class="employee-control-card">
            <div class="employee-control-top">
              <div class="employee-control-avatar" style="--accent:${colors[index % colors.length]}">
                ${String(employee.employee_number ?? index + 1).padStart(2, '0')}
              </div>
              <span class="employee-status ${statusClass(employee.status)}">${esc(statusLabel(employee.status))}</span>
            </div>
            <h3>${esc(employee.name)}</h3>
            <p class="employee-position">${esc(employee.position || 'AI Employee')}</p>
            <div class="employee-department">${esc(employee.department || 'Belum ada departemen')}</div>
            <div class="employee-description">${esc(employee.description || 'Belum ada deskripsi.')}</div>
            <div class="employee-skills">
              <b>SKILLS</b>
              <p>${esc(Array.isArray(employee.skills) ? employee.skills.join(', ') : (employee.skills || '-'))}</p>
            </div>
            <button class="subtle-button" data-view-employee="${esc(employee.id)}">Lihat profil →</button>
          </article>
        `).join('')}
      </div>
    </div>
    <div class="security-note page-security">
      <b>Owner protection</b>
      <p>Halaman ini masih bersifat monitoring. Perubahan status dan aktivasi karyawan belum dibuka pada tahap ini.</p>
    </div>
  `;

  container.querySelectorAll('[data-view-employee]').forEach((button) => {
    button.addEventListener('click', () => {
      selectEmployee(button.dataset.viewEmployee);
      switchPage('office');
    });
  });
}

function getApprovalPayload(approval) {
  return approval.payload && typeof approval.payload === 'object'
    ? approval.payload
    : {};
}

function renderApprovalCenter() {
  const container = document.querySelector('#secondary-page');

  const requests = (dashboardData.approvals || []).filter((approval) =>
    approval.approval_type === 'task_request'
  );

  const pending = requests.filter((approval) => approval.status === 'pending');
  const completed = requests.filter((approval) => approval.status !== 'pending');

  container.innerHTML = `
    <div class="page-heading">
      <div>
        <div class="eyebrow">OWNER DECISIONS / HERMES REQUESTS</div>
        <h2>Approval Center</h2>
        <p>Tinjau permintaan tugas Hermes sebelum tugas dibuat.</p>
      </div>
      <span class="page-counter">${pending.length} PENDING</span>
    </div>

    <div class="mini-stats">
      <article class="stat-card"><small>ALL REQUESTS</small><strong>${requests.length}</strong></article>
      <article class="stat-card"><small>WAITING FOR OWNER</small><strong>${pending.length}</strong></article>
      <article class="stat-card"><small>REVIEWED</small><strong>${completed.length}</strong></article>
    </div>

    <div class="data-panel">
      <div class="data-panel-heading">
        <div><h3>Pending Requests</h3><p>Permintaan yang membutuhkan keputusan Owner.</p></div>
      </div>
      <div id="pending-approval-list">
        ${pending.length ? pending.map((approval) => {
          const payload = getApprovalPayload(approval);
          const employee = dashboardData.employees.find(
            (item) => item.id === payload.assigned_employee_id
          );

          const title = payload.title || approval.description || 'Permintaan tugas tanpa judul';
          const instructions = payload.instructions || approval.description || 'Tidak ada instruksi tambahan.';
          const priority = payload.priority || 'normal';

          return `
            <article class="approval-card" data-approval-id="${esc(approval.id)}">
              <div class="approval-card-heading">
                <div>
                  <span class="approval-type">HERMES / TASK REQUEST</span>
                  <h3>${esc(title)}</h3>
                </div>
                <span class="pending-label">PENDING</span>
              </div>

              <div class="approval-meta-grid">
                <div><small>REQUESTED EMPLOYEE</small><strong>${esc(employee?.name || 'Karyawan tidak ditemukan')}</strong></div>
                <div><small>TASK TYPE</small><strong>${esc(payload.task_type || '-')}</strong></div>
                <div><small>PRIORITY</small><strong>${esc(priority.toUpperCase())}</strong></div>
                <div><small>REQUEST DATE</small><strong>${esc(new Date(approval.created_at).toLocaleString('id-ID'))}</strong></div>
              </div>

              <div class="approval-instructions">
                <small>INSTRUCTIONS</small>
                <p>${esc(instructions)}</p>
              </div>

              <div class="approval-actions">
                <button class="approve-button" data-decision="approved" data-id="${esc(approval.id)}">
                  ✓ Setujui Permintaan
                </button>
                <button class="reject-button" data-decision="rejected" data-id="${esc(approval.id)}">
                  Tolak
                </button>
              </div>
            </article>
          `;
        }).join('') : `
          <div class="empty-state">
            <div class="empty-state-icon">✓</div>
            <h3>Belum ada permintaan menunggu</h3>
            <p>Jika Hermes mengajukan tugas baru, permintaannya akan muncul di sini.</p>
          </div>
        `}
      </div>
    </div>

    <div class="security-note page-security">
      <b>Owner approval required</b>
      <p>Persetujuan akan membuat tugas berstatus pending. Persetujuan ini tidak mengaktifkan karyawan dan tidak menjalankan tugas secara otomatis.</p>
    </div>
  `;

  container.querySelectorAll('[data-decision]').forEach((button) => {
    button.addEventListener('click', () => handleApproval(
      button.dataset.id,
      button.dataset.decision
    ));
  });
}


function taskStatusLabel(status) {
  const labels = {
    pending: 'MENUNGGU',
    in_progress: 'SEDANG DIKERJAKAN',
    review: 'MENUNGGU REVIEW',
    completed: 'SELESAI',
    failed: 'GAGAL',
    cancelled: 'DIBATALKAN',
  };

  return labels[status] || String(status || '-').toUpperCase();
}

function taskStatusClass(status) {
  const classes = {
    pending: 'task-pending',
    in_progress: 'task-progress',
    review: 'task-review',
    completed: 'task-completed',
    failed: 'task-failed',
    cancelled: 'task-cancelled',
  };

  return classes[status] || 'task-pending';
}

function renderTaskManagement() {
  const container = document.querySelector('#secondary-page');
  if (!container) return;

  const tasks = dashboardData.tasks || [];
  const employees = dashboardData.employees || [];

  const counts = {
    all: tasks.length,
    pending: tasks.filter(t => t.status === 'pending').length,
    in_progress: tasks.filter(t => t.status === 'in_progress').length,
    review: tasks.filter(t => t.status === 'review').length,
    completed: tasks.filter(t => t.status === 'completed').length,
  };

  const filteredTasks = taskFilter === 'all'
    ? tasks
    : tasks.filter(task => task.status === taskFilter);

  const employeeName = (employeeId) => {
    const employee = employees.find(item => item.id === employeeId);
    return employee?.name || 'Belum ditentukan';
  };

  container.innerHTML = `
    <div class="page-heading">
      <div>
        <div class="eyebrow">OPERATIONS / TASK CONTROL</div>
        <h2>Task Management</h2>
        <p>Pantau dan kendalikan seluruh tugas AI Employee.</p>
      </div>
      <span class="page-counter">${tasks.length} TASKS</span>
    </div>

    <div class="mini-stats">
      <article class="stat-card">
        <small>TOTAL TASKS</small>
        <strong>${counts.all}</strong>
      </article>
      <article class="stat-card">
        <small>PENDING</small>
        <strong>${counts.pending}</strong>
      </article>
      <article class="stat-card">
        <small>IN PROGRESS</small>
        <strong>${counts.in_progress}</strong>
      </article>
      <article class="stat-card">
        <small>WAITING REVIEW</small>
        <strong>${counts.review}</strong>
      </article>
      <article class="stat-card">
        <small>COMPLETED</small>
        <strong>${counts.completed}</strong>
      </article>
    </div>

    <div class="data-panel">
      <div class="data-panel-heading task-toolbar">
        <div>
          <h3>Task Directory</h3>
          <p>Daftar tugas yang tersimpan di database Supabase.</p>
        </div>

        <select id="task-filter" class="task-filter">
          <option value="all">Semua Status</option>
          <option value="pending">Pending</option>
          <option value="in_progress">In Progress</option>
          <option value="review">Review</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      <div class="task-list">
        ${filteredTasks.length ? filteredTasks.map(task => {
          const status = String(task.status || '').toLowerCase();

          let actions = '';

          if (status === 'pending') {
            actions = `
              <button class="task-action primary"
                data-task-action="start" data-task-id="${esc(task.id)}">
                ▶ Mulai
              </button>
              <button class="task-action danger"
                data-task-action="fail" data-task-id="${esc(task.id)}">
                Gagalkan
              </button>
              <button class="task-action subtle"
                data-task-action="cancel" data-task-id="${esc(task.id)}">
                Batalkan
              </button>
            `;
          
          } else if (status === 'in_progress') {
            actions = `
              <button class="task-action primary"
                data-task-action="run-worker" data-task-id="${esc(task.id)}">
                ▶ Jalankan AI Worker
              </button>
              <button class="task-action danger"
                data-task-action="fail" data-task-id="${esc(task.id)}">
                Gagalkan
              </button>
            `;
          }
            else if (status === 'review') {
            actions = `
              <button class="task-action primary"
                data-task-action="open-review" data-task-id="${esc(task.id)}">
                ◉ Periksa Hasil
              </button>
            `;
          }

          return `
            <article class="task-card">
              <div class="task-card-top">
                <div>
                  <span class="task-type">
                    ${esc(task.task_type || 'GENERAL TASK')}
                  </span>
                  <h3>${esc(task.title)}</h3>
                </div>
                <span class="task-status ${taskStatusClass(status)}">
                  ${taskStatusLabel(status)}
                </span>
              </div>

              <div class="task-meta-grid">
                <div>
                  <small>ASSIGNED EMPLOYEE</small>
                  <strong>${esc(employeeName(task.assigned_employee_id))}</strong>
                </div>
                <div>
                  <small>PRIORITY</small>
                  <strong>${esc(String(task.priority || 'normal').toUpperCase())}</strong>
                </div>
                <div>
                  <small>CREATED</small>
                  <strong>${esc(task.created_at
                    ? new Date(task.created_at).toLocaleString('id-ID')
                    : '-')}</strong>
                </div>
                <div>
                  <small>DUE DATE</small>
                  <strong>${esc(task.due_at
                    ? new Date(task.due_at).toLocaleString('id-ID')
                    : 'Tidak ditentukan')}</strong>
                </div>
              </div>

              ${task.instructions ? `
                <div class="task-instructions">
                  <small>INSTRUCTIONS</small>
                  <p>${esc(task.instructions)}</p>
                </div>
              ` : ''}

              <div class="task-actions">
                ${actions || '<span class="task-no-action">Tidak ada tindakan tersedia</span>'}
              </div>
            </article>
          `;
        }).join('') : `
          <div class="empty-state">
            <div class="empty-state-icon">⌘</div>
            <h3>Belum ada tugas</h3>
            <p>Tugas yang disetujui melalui Approval Center akan muncul di sini.</p>
          </div>
        `}
      </div>
    </div>

    <div class="security-note page-security">
      <b>Owner task control</b>
      <p>Setiap perubahan status tugas diproses melalui RPC yang memvalidasi role Owner dan mencatat aktivitas ke activity_logs.</p>
      <p>Memulai tugas hanya mengubah status database. Ini belum menjalankan AI Worker secara otomatis.</p>
    </div>
  `;

  const filter = container.querySelector('#task-filter');
  filter.value = taskFilter;

  filter.addEventListener('change', () => {
    taskFilter = filter.value;
    renderTaskManagement();
  });

  container.querySelectorAll('[data-task-action]').forEach(button => {
    button.addEventListener('click', () => {
      handleTaskAction(
        button.dataset.taskId,
        button.dataset.taskAction
      );
    });
  });
}

function renderOwnerReviewCenter() {
  const container = document.querySelector('#secondary-page');
  if (!container) return;

  const reviewTasks = (dashboardData.tasks || []).filter(
    task => task.status === 'review'
  );

  const employeeName = (employeeId) => {
    const employee = (dashboardData.employees || []).find(
      item => item.id === employeeId
    );
    return employee?.name || 'Karyawan tidak ditemukan';
  };

  const countElement = document.querySelector('#task-review-count');
  if (countElement) {
    countElement.textContent = reviewTasks.length;
  }

  container.innerHTML = `
    <div class="page-heading">
      <div>
        <div class="eyebrow">OWNER DECISIONS / AI WORK RESULTS</div>
        <h2>Owner Review Center</h2>
        <p>Periksa hasil pekerjaan AI sebelum menyetujui atau meminta revisi.</p>
      </div>
      <span class="page-counter">${reviewTasks.length} NEED REVIEW</span>
    </div>

    <div class="mini-stats">
      <article class="stat-card">
        <small>WAITING FOR REVIEW</small>
        <strong>${reviewTasks.length}</strong>
      </article>
      <article class="stat-card">
        <small>APPROVED</small>
        <strong>${(dashboardData.tasks || []).filter(t => t.status === 'completed').length}</strong>
      </article>
      <article class="stat-card">
        <small>REVISION IN PROGRESS</small>
        <strong>${(dashboardData.tasks || []).filter(t => t.status === 'in_progress').length}</strong>
      </article>
    </div>

    <div class="data-panel">
      <div class="data-panel-heading">
        <div>
          <h3>Hasil Pekerjaan AI</h3>
          <p>Pilih tugas untuk membaca hasil dan riwayat review.</p>
        </div>
      </div>

      <div class="task-list">
        ${reviewTasks.length ? reviewTasks.map(task => `
          <article class="task-card">
            <div class="task-card-top">
              <div>
                <span class="task-type">${esc(task.task_type || 'GENERAL TASK')}</span>
                <h3>${esc(task.title)}</h3>
              </div>
              <span class="task-status task-review">MENUNGGU REVIEW</span>
            </div>

            <div class="task-meta-grid">
              <div>
                <small>ASSIGNED EMPLOYEE</small>
                <strong>${esc(employeeName(task.assigned_employee_id))}</strong>
              </div>
              <div>
                <small>PRIORITY</small>
                <strong>${esc(String(task.priority || 'normal').toUpperCase())}</strong>
              </div>
              <div>
                <small>TASK ID</small>
                <strong>${esc(task.id.slice(0, 8))}...</strong>
              </div>
              <div>
                <small>SUBMITTED</small>
                <strong>${esc(task.completed_at
                  ? new Date(task.completed_at).toLocaleString('id-ID')
                  : task.started_at
                    ? new Date(task.started_at).toLocaleString('id-ID')
                    : '-')}</strong>
              </div>
            </div>

            <div class="task-actions">
              <button class="task-action primary"
                data-open-task-review="${esc(task.id)}">
                ◉ Baca Hasil & Review
              </button>
            </div>
          </article>
        `).join('') : `
          <div class="empty-state">
            <div class="empty-state-icon">✓</div>
            <h3>Belum ada hasil untuk diperiksa</h3>
            <p>Hasil pekerjaan AI yang dikirim untuk review akan muncul di sini.</p>
          </div>
        `}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-open-task-review]').forEach(button => {
    button.addEventListener('click', () => {
      openTaskReview(button.dataset.openTaskReview);
    });
  });
}


async function openTaskReview(taskId) {
  const task = (dashboardData.tasks || []).find(
    item => item.id === taskId
  );

  if (!task) {
    notify('Data tugas tidak ditemukan.');
    return;
  }

  if (task.status !== 'review') {
    notify('Tugas ini tidak sedang menunggu review.');
    return;
  }

  // Hapus modal sebelumnya jika masih terbuka
  document.querySelector('#task-review-modal')?.remove();

  let history = [];

  try {
    history = await getTaskReviewHistory(taskId);
  } catch (error) {
    notify(`Gagal mengambil riwayat review: ${error.message}`);
    return;
  }

  const output = task.output_data || {};
  const outputText = typeof output.result === 'string'
    ? output.result
    : JSON.stringify(output, null, 2);

  const historyHTML = history.length
    ? history.map((item) => {
        const snapshot = item.output_snapshot || {};
        const snapshotText = typeof snapshot.result === 'string'
          ? snapshot.result
          : JSON.stringify(snapshot, null, 2);

        return `
          <article class="review-history-item">
            <div class="review-history-heading">
              <strong>Review #${esc(item.review_number)}</strong>
              <span>${item.decision === 'approved'
                ? 'DISETUJUI'
                : 'REVISI DIMINTA'}</span>
            </div>

            <small>${esc(item.reviewed_at
              ? new Date(item.reviewed_at).toLocaleString('id-ID')
              : '-')}</small>

            ${item.decision_note ? `
              <div class="review-history-note">
                <b>CATATAN OWNER</b>
                <p>${esc(item.decision_note)}</p>
              </div>
            ` : ''}

            <details>
              <summary>Lihat hasil sebelumnya</summary>
              <pre>${esc(snapshotText || 'Tidak ada hasil.')}</pre>
            </details>
          </article>
        `;
      }).join('')
    : `
      <div class="review-history-empty">
        Belum ada riwayat review. Ini merupakan hasil pertama.
      </div>
    `;

  const modal = document.createElement('div');
  modal.id = 'task-review-modal';
  modal.className = 'task-review-modal';

  modal.innerHTML = `
    <div class="task-review-dialog">
      <div class="task-review-header">
        <div>
          <div class="eyebrow">OWNER REVIEW / TASK RESULT</div>
          <h2>${esc(task.title)}</h2>
          <p>${esc(task.task_type || 'GENERAL TASK')}</p>
        </div>
        <button type="button" class="review-close" id="close-task-review">
          ×
        </button>
      </div>

      <div class="task-review-body">
        <div class="review-result-section">
          <div class="review-section-heading">
            <h3>Hasil Pekerjaan AI</h3>
            <span class="task-status task-review">MENUNGGU REVIEW</span>
          </div>

          <div class="review-result-meta">
            <span>EMPLOYEE: ${esc(
              (dashboardData.employees || []).find(
                item => item.id === task.assigned_employee_id
              )?.name || 'Tidak diketahui'
            )}</span>
            <span>TASK ID: ${esc(task.id)}</span>
          </div>

          <pre class="review-output">${esc(
            outputText || 'Belum ada hasil pekerjaan.'
          )}</pre>
        </div>

        <div class="review-history-section">
          <h3>Riwayat Review Sebelumnya</h3>
          <div class="review-history-list">
            ${historyHTML}
          </div>
        </div>

        <div class="review-decision-section">
          <h3>Keputusan Owner</h3>
          <p>
            Jika meminta revisi, tuliskan arahan yang harus diperbaiki
            oleh AI Employee.
          </p>

          <label for="owner-review-note">CATATAN OWNER</label>
          <textarea
            id="owner-review-note"
            rows="5"
            placeholder="Tuliskan catatan atau arahan revisi di sini..."
          ></textarea>

          <div class="review-decision-actions">
            <button
              type="button"
              class="review-revision-button"
              id="request-task-revision">
              ↻ Minta Revisi
            </button>

            <button
              type="button"
              class="review-approve-button"
              id="approve-task-result">
              ✓ Setujui Hasil
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  modal.querySelector('#close-task-review').addEventListener('click', () => {
    modal.remove();
  });

  modal.addEventListener('click', (event) => {
    if (event.target === modal) modal.remove();
  });

  modal.querySelector('#approve-task-result').addEventListener('click', () => {
    handleTaskResultDecision(taskId, 'approved', modal);
  });

  modal.querySelector('#request-task-revision').addEventListener('click', () => {
    handleTaskResultDecision(taskId, 'revision_requested', modal);
  });
}


async function handleTaskResultDecision(taskId, decision, modal) {
  if (taskReviewInProgress) return;

  const note = modal.querySelector('#owner-review-note').value.trim();
  const isApproved = decision === 'approved';

  if (!isApproved && !note) {
    notify('Catatan revisi wajib diisi.');
    modal.querySelector('#owner-review-note').focus();
    return;
  }

  const confirmation = isApproved
    ? 'Setujui hasil pekerjaan AI ini?'
    : 'Kirim hasil pekerjaan ini kembali kepada AI Employee untuk direvisi?';

  if (!window.confirm(confirmation)) return;

  taskReviewInProgress = true;

  const buttons = modal.querySelectorAll('button');
  buttons.forEach(button => {
    button.disabled = true;
  });

  try {
    // 1. Simpan keputusan Owner
    const result = isApproved
      ? await approveTaskResult(taskId, note || null)
      : await requestTaskRevision(taskId, note);

    if (!result?.success) {
      throw new Error(
        result?.message || 'Keputusan Owner gagal diproses.'
      );
    }

    modal.remove();

    // 2. Jika disetujui, tugas selesai
    if (isApproved) {
      try {
        await refreshDashboardData();
        notify('Hasil pekerjaan AI berhasil disetujui.', 'success');
      } catch (refreshError) {
        notify(
          `Hasil sudah disetujui, tetapi refresh data gagal: ${refreshError.message}`
        );
      }

      return;
    }

    // 3. Jika revisi, jalankan AI Worker dengan Task ID yang sama
    notify(
      'Catatan revisi tersimpan. AI Employee sedang mengerjakan revisi...',
      'success'
    );

    try {
      const workerResult = await runAIWorker(taskId);

      
    if (!workerResult?.success) {
      throw new Error(
        workerResult?.error ||
        workerResult?.message ||
        'AI Worker gagal menjalankan revisi.'
      );
    }


      // 4. Muat hasil terbaru setelah Worker selesai
      try {
        await refreshDashboardData();
        notify(
          'Revisi selesai dikerjakan. Hasil baru siap diperiksa.',
          'success'
        );
      } catch (refreshError) {
        notify(
          `Revisi berhasil dikerjakan, tetapi refresh data gagal: ${refreshError.message}`
        );
      }

    } catch (workerError) {
      // Catatan revisi tetap tersimpan meskipun Worker gagal
      try {
        await refreshDashboardData();
      } catch (refreshError) {
        console.error('Refresh setelah Worker gagal:', refreshError);
      }

      notify(
        `Catatan revisi sudah tersimpan, tetapi AI Worker gagal: ${workerError.message}`
      );
    }

    } catch (error) {
    notify(`Gagal memproses hasil review: ${error.message}`);

    if (modal.isConnected) {
      buttons.forEach(button => {
        button.disabled = false;
      });
    }

  } finally {
    taskReviewInProgress = false;
  }
}

async function handleTaskAction(taskId, action) {
  if (action === 'open-review') {
    await openTaskReview(taskId);
    return;
  }

  if (taskActionInProgress) return;

  const task = (dashboardData.tasks || []).find(
    item => item.id === taskId
  );

  if (!task) {
    notify('Data tugas tidak ditemukan.');
    return;
  }

  const actionNames = {
    start: 'memulai tugas',
    fail: 'menandai tugas gagal',
    cancel: 'membatalkan tugas',
    'run-worker': 'menjalankan AI Worker ulang',
  };

  if (!window.confirm(
    `Apakah Anda yakin ingin ${actionNames[action]} "${task.title}"?`
  )) return;

  let reason = null;

  if (action === 'fail' || action === 'cancel') {
    reason = window.prompt('Catatan atau alasan (opsional):') || null;
  }

  taskActionInProgress = true;

  const buttons = document.querySelectorAll(
    `[data-task-id="${CSS.escape(taskId)}"]`
  );

  buttons.forEach(button => {
    button.disabled = true;
  });

  try {
    let result;

    switch (action) {
      case 'start':
        result = await startTask(taskId);
        break;
      
      case 'fail':
        result = await failTask(taskId, reason);
        break;

      case 'cancel':
        result = await cancelTask(taskId, reason);
        break;

      case 'run-worker':
        result = await runAIWorker(taskId);

        if (result?.success === false) {
          throw new Error(
            result.error ||
            result.message ||
            'AI Worker gagal dijalankan.'
          );
        }
        break;

      default:
        throw new Error('Tindakan tidak dikenal.');
    }

    if (!result?.success) {
      throw new Error(
        result?.error ||
        result?.message ||
        'Tindakan gagal diproses.'
      );
    }

    await refreshDashboardData();

    if (action === 'run-worker') {
      notify(
        'AI Worker berhasil dijalankan. Hasil pekerjaan menunggu review Owner.',
        'success'
      );
    } else {
      notify(
        `Status tugas berhasil diperbarui: ${taskStatusLabel(result.status || '')}`,
        'success'
      );
    }

  } catch (error) {
    notify(`Gagal memproses tugas: ${error.message}`);

    buttons.forEach(button => {
      button.disabled = false;
    });

  } finally {
    taskActionInProgress = false;
  }
}



async function handleApproval(approvalId, decision) {
  if (reviewInProgress) return;

  const isApprove = decision === 'approved';
  const confirmation = isApprove
    ? 'Setujui permintaan ini? Tugas akan dibuat dengan status pending.'
    : 'Tolak permintaan tugas ini?';

  if (!window.confirm(confirmation)) return;

  let note = null;
  if (!isApprove) {
    note = window.prompt('Alasan penolakan (opsional):') || null;
  }

  reviewInProgress = true;

  const buttons = document.querySelectorAll(
    `[data-id="${CSS.escape(approvalId)}"]`
  );
  buttons.forEach((button) => { button.disabled = true; });

  try {
    const result = await reviewTaskRequest(approvalId, decision, note);

    if (!result?.success) {
      throw new Error(result?.message || 'Permintaan belum berhasil diproses.');
    }

    await refreshDashboardData();
    switchPage('approvals');

    notify(
      isApprove
        ? 'Permintaan disetujui. Tugas dibuat dengan status pending.'
        : 'Permintaan berhasil ditolak.',
      'success'
    );
  } catch (error) {
    notify(`Gagal memproses persetujuan: ${error.message}`);
    buttons.forEach((button) => { button.disabled = false; });
  } finally {
    reviewInProgress = false;
  }
}

async function refreshDashboardData() {
  dashboardData = await getDashboardData();

  office?.syncTasks(dashboardData.tasks || []);

  updateStatistics();
  renderEmployeeCards();

  if (currentPage === 'reviews') renderOwnerReviewCenter();

  if (selectedEmployeeId && dashboardData.employees.some(
    (item) => item.id === selectedEmployeeId
  )) {
    selectEmployee(selectedEmployeeId);
  } else if (dashboardData.employees.length) {
    selectEmployee(dashboardData.employees[0].id);
  }

  if (currentPage === 'employees') renderEmployeeControl();
  if (currentPage === 'approvals') renderApprovalCenter();
  if (currentPage === 'tasks') renderTaskManagement();
}

async function loadOwnerWorkspace() {
  renderLoading('Menghubungkan ke database WEALDONE STUDIO...');

  try {
    dashboardData = await getDashboardData();
    currentPage = 'office';
    renderWorkspace();
  } catch (error) {
    app.innerHTML = `
      <div class="auth-screen">
        <div class="auth-card">
          <div class="brand-mark auth-brand">W<span>.</span></div>
          <h2>Gagal memuat dashboard</h2>
          <p class="auth-description">${esc(error.message)}</p>
          <button class="login-submit" id="retry-load">Coba lagi</button>
          <button class="header-action" id="back-login">Kembali ke login</button>
        </div>
      </div>`;

    document.querySelector('#retry-load').addEventListener('click', loadOwnerWorkspace);
    document.querySelector('#back-login').addEventListener('click', async () => {
      await ownerLogout();
      currentSession = null;
      renderLogin();
    });
  }
}

async function initializeApp() {
  renderLoading('Memeriksa sesi Owner...');

  try {
    currentSession = await getOwnerSession();

    if (!currentSession) {
      renderLogin();
      return;
    }

    await loadOwnerWorkspace();
  } catch (error) {
    console.error('Owner session error:', error);
    renderLogin();
    notify(error.message || 'Tidak dapat memeriksa sesi Owner.');
  }
}

initializeApp();