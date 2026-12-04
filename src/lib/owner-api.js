
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Konfigurasi Supabase belum lengkap. Periksa file .env.'
  );
}

export const supabase = createClient(
  supabaseUrl,
  supabaseAnonKey,
  {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
  }
);

// ==============================
// OWNER AUTHENTICATION
// ==============================

export async function ownerLogin(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) throw error;

  const { data: role, error: roleError } =
    await supabase.rpc('current_user_role');

  if (roleError || role !== 'owner') {
    await supabase.auth.signOut();
    throw new Error('Akses ditolak. Akun ini bukan Owner.');
  }

  return data;
}

export async function getOwnerSession() {
  const { data, error } = await supabase.auth.getSession();

  if (error) throw error;

  const session = data.session;
  if (!session) return null;

  const { data: role, error: roleError } =
    await supabase.rpc('current_user_role');

  if (roleError) throw roleError;

  if (role !== 'owner') {
    await supabase.auth.signOut();
    return null;
  }

  return session;
}

export async function ownerLogout() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

// ==============================
// DASHBOARD DATA
// ==============================

export async function getDashboardData() {
  const results = await Promise.all([
  // DATA KARYAWAN AI
  supabase
    .from('ai_employees')
    .select(`
      id,
      employee_number,
      name,
      position,
      department,
      description,
      skills,
      status,
      created_at
    `)
    .order('employee_number'),

  // DATA TUGAS AI
  supabase
    .from('ai_tasks')
    .select(`
      id,
      title,
      task_type,
      instructions,
      input_data,
      output_data,
      priority,
      status,
      assigned_employee_id,
      project_id,
      order_id,
      due_at,
      started_at,
      completed_at,
      created_at
    `)
    .order('created_at', { ascending: false })
    .limit(100),

  // DATA PERSETUJUAN
  supabase
    .from('approvals')
    .select(`
      id,
      order_id,
      task_id,
      requested_by_employee_id,
      approval_type,
      description,
      payload,
      status,
      reviewed_by,
      reviewed_at,
      decision_note,
      created_at
    `)
    .order('created_at', { ascending: false })
    .limit(100),

  // DATA AKTIVITAS
  supabase
    .from('activity_logs')
    .select(`
      id,
      actor_type,
      actor_profile_id,
      ai_employee_id,
      action,
      entity_type,
      entity_id,
      details,
      created_at
    `)
    .order('created_at', { ascending: false })
    .limit(100),
]);

  const names = [
    'Karyawan',
    'Tugas',
    'Persetujuan',
    'Aktivitas',
  ];

  results.forEach((result, index) => {
    if (result.error) {
      throw new Error(
        `${names[index]}: ${result.error.message}`
      );
    }
  });

  return {
    employees: results[0].data,
    tasks: results[1].data,
    approvals: results[2].data,
    activities: results[3].data,
  };
}

// ==============================
// OWNER APPROVAL
// ==============================

export async function reviewTaskRequest(
  approvalId,
  decision,
  decisionNote = null
) {
  if (!['approved', 'rejected'].includes(decision)) {
    throw new Error('Keputusan tidak valid.');
  }

  const { data, error } = await supabase.rpc(
    'owner_review_task_request',
    {
      p_approval_id: approvalId,
      p_decision: decision,
      p_decision_note: decisionNote,
    }
  );

  if (error) throw error;

  return data;
}


// ==============================
// OWNER TASK MANAGEMENT
// ==============================

// Mulai mengerjakan tugas
export async function startTask(taskId) {
  const { data, error } = await supabase.rpc(
    'owner_start_task',
    {
      p_task_id: taskId,
    }
  );

  if (error) throw error;
  return data;
}

// Tandai tugas gagal
export async function failTask(taskId, reason = null) {
  const { data, error } = await supabase.rpc(
    'owner_fail_task',
    {
      p_task_id: taskId,
      p_reason: reason,
    }
  );

  if (error) throw error;
  return data;
}

// Batalkan tugas
export async function cancelTask(taskId, reason = null) {
  const { data, error } = await supabase.rpc(
    'owner_cancel_task',
    {
      p_task_id: taskId,
      p_reason: reason,
    }
  );

  if (error) throw error;
  return data;
}


// ==============================
// OWNER REVIEW & REVISION CENTER
// ==============================

// Menyetujui hasil pekerjaan AI
export async function approveTaskResult(
  taskId,
  decisionNote = null
) {
  const { data, error } = await supabase.rpc(
    'owner_approve_task_result',
    {
      p_task_id: taskId,
      p_decision_note: decisionNote,
    }
  );

  if (error) throw error;
  return data;
}

// Meminta revisi hasil pekerjaan AI
export async function requestTaskRevision(
  taskId,
  decisionNote
) {
  if (!decisionNote || !decisionNote.trim()) {
    throw new Error('Catatan revisi wajib diisi.');
  }

  const { data, error } = await supabase.rpc(
    'owner_request_task_revision',
    {
      p_task_id: taskId,
      p_decision_note: decisionNote.trim(),
    }
  );

  if (error) throw error;
  return data;
}

// Mengambil riwayat review sebuah tugas
export async function getTaskReviewHistory(taskId) {
  const { data, error } = await supabase
    .from('ai_task_reviews')
    .select(`
      id,
      task_id,
      review_number,
      decision,
      decision_note,
      output_snapshot,
      reviewed_by,
      reviewed_at
    `)
    .eq('task_id', taskId)
    .order('review_number', { ascending: true });

  if (error) throw error;
  return data;
}

// ==============================
// AI WORKER EXECUTION
// ==============================
export async function runAIWorker(taskId) {
  const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

if (typeof taskId !== 'string' || !uuidPattern.test(taskId)) {
  throw new Error('Task ID tidak valid.');
}

  const { data, error } = await supabase.functions.invoke(
    'ai-worker',
    {
      body: { taskId },
    }
  );

  if (error) {
    let message = error.message || 'AI Worker gagal dijalankan.';

    // Ambil pesan asli dari respons Edge Function.
    try {
      const response = error.context;

      if (response && typeof response.clone === 'function') {
        const payload = await response.clone().json();

        message =
          payload?.error ||
          payload?.message ||
          message;
      }
    } catch (parseError) {
      console.warn(
        'Tidak dapat membaca detail error AI Worker:',
        parseError
      );
    }

    throw new Error(message);
  }

  if (data?.success === false) {
    throw new Error(
      data.error ||
      data.message ||
      'AI Worker gagal dijalankan.'
    );
  }

  if (data?.success !== true) {
  throw new Error(
    'Respons AI Worker tidak valid.'
  );
}

  return data;
}

