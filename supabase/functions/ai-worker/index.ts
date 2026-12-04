
import { createClient } from "@supabase/supabase-js";



const allowedOrigins = new Set([
  "http://localhost:5173",
  "https://wealdonedesign.github.io",
]);

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");

  const corsHeaders: Record<string, string> = {
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };

  if (origin && allowedOrigins.has(origin)) {
    corsHeaders["Access-Control-Allow-Origin"] = origin;
  }

  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });

  // Tolak origin browser yang tidak diizinkan.
  if (origin && !allowedOrigins.has(origin)) {
    return json({
      success: false,
      error: "Origin tidak diizinkan.",
    }, 403);
  }

  // Tangani CORS preflight request.
if (req.method === "OPTIONS") {
  return new Response(null, {
    status: 204,
    headers: corsHeaders,
  });
}
     
  let releaseWorkerLock: (() => Promise<void>) | null = null;

  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let heartbeatInFlight: Promise<void> | null = null;
  let heartbeatLost = false;

  const heartbeatAbortController = new AbortController();

  if (req.method !== "POST") {
    return json({ success: false, error: "Method tidak diizinkan." }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");

    if (!authHeader) {
      return json({ success: false, error: "Token autentikasi tidak ditemukan." }, 401);
    }

    
const supabaseUrl = Deno.env.get("SUPABASE_URL");
const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
const geminiKey = Deno.env.get("GEMINI_API_KEY");

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error("Konfigurasi Supabase belum lengkap.");
}

if (!geminiKey) {
  throw new Error("Secret GEMINI_API_KEY belum tersedia.");
}


    // Gunakan sesi Owner, bukan service-role key.
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        headers: { Authorization: authHeader },
      },
    });

    // Verifikasi identitas pengguna.
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return json({ success: false, error: "Sesi pengguna tidak valid." }, 401);
    }

    // Hanya Owner yang boleh menjalankan AI Worker.
    const { data: role, error: roleError } =
      await supabase.rpc("current_user_role");

    if (roleError || role !== "owner") {
      return json({ success: false, error: "Akses hanya untuk Owner." }, 403);
    }

    let requestBody: { taskId?: string };

try {
  requestBody = await req.json();
} catch {
  return json({
    success: false,
    error: "Format request JSON tidak valid.",
  }, 400);
}

const taskId = requestBody?.taskId;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

if (typeof taskId !== "string" || !uuidPattern.test(taskId)) {
  return json({
    success: false,
    error: "taskId tidak valid. Format UUID diperlukan.",
  }, 400);
}

    // Ambil tugas melalui RPC khusus Owner.
    const { data: taskData, error: taskError } = await supabase
      .rpc("owner_get_task", {
        p_task_id: taskId,
      });

    const task = taskData?.[0] ?? null;

    if (taskError) {
  console.error("AI WORKER TASK QUERY ERROR:", {
    task_id: taskId,
    code: taskError.code,
    message: taskError.message,
    details: taskError.details,
    hint: taskError.hint,
  });

  return json({
    success: false,
    error: "Gagal mengambil data tugas. Periksa log AI Worker.",
  }, 500);
}

if (!task) {
  return json({
    success: false,
    error: "Data tugas tidak ditemukan.",
    taskId,
  }, 404);
}

    if (task.status !== "in_progress") {
      return json({
        success: false,
        error: `Tugas harus berstatus in_progress. Status sekarang: ${task.status}`,
      }, 409);
    }

    if (!task.assigned_employee_id) {
      throw new Error("Tugas belum memiliki AI Employee.");
    }

    // Ambil kunci eksklusif untuk AI Worker.
const { data: lockToken, error: lockError } =
  await supabase.rpc("owner_claim_ai_worker", {
    p_task_id: taskId,
  });

if (lockError) {
  throw new Error(
    `Gagal mengunci tugas: ${lockError.message}`
  );
}


if (!lockToken) {
  return json({
    success: false,
    error: "Tugas sedang diproses oleh AI Worker lain. Silakan coba lagi nanti.",
  }, 409);
}

// Simpan identitas lock untuk seluruh proses.
const claimedLockToken = lockToken;
const claimedTaskId = taskId;

// Siapkan pelepasan kunci otomatis.

releaseWorkerLock = async () => {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  try {
    const releaseRequest = supabase.rpc(
      "owner_release_ai_worker",
      {
        p_task_id: claimedTaskId,
        p_lock_token: claimedLockToken,
      }
    );

    const timeoutRequest = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error("Worker Lock release RPC timeout."));
      }, 10_000);
    });

    const { data, error } = await Promise.race([
      releaseRequest,
      timeoutRequest,
    ]);

    if (error) {
      throw new Error(error.message);
    }

    if (!data) {
      console.warn(
        "Worker Lock tidak dilepaskan karena token sudah berubah."
      );
    } else {
      console.info(
        "Worker Lock berhasil dilepaskan:",
        claimedTaskId
      );
    }

  } catch (releaseError) {
    console.error("GAGAL MELEPASKAN WORKER LOCK:", {
      task_id: claimedTaskId,
      error: releaseError instanceof Error
        ? releaseError.message
        : "Kesalahan tidak diketahui.",
    });

  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
};



// =====================================================
// AI WORKER HEARTBEAT
// Interval 30 detik, timeout RPC 10 detik
// =====================================================

heartbeatTimer = setInterval(() => {
  if (heartbeatInFlight || heartbeatLost) {
    return;
  }

  heartbeatInFlight = (async () => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    try {
      const heartbeatRequest = supabase.rpc(
        "owner_heartbeat_ai_worker",
        {
          p_task_id: claimedTaskId,
          p_lock_token: claimedLockToken,
        }
      );

      const timeoutRequest = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error("Heartbeat RPC timeout."));
        }, 10_000);
      });

      const { data, error } = await Promise.race([
        heartbeatRequest,
        timeoutRequest,
      ]);

      if (error || data !== true) {
        throw new Error(
          error?.message || "Worker Lock sudah tidak valid."
        );
      }

    } catch (error) {
      heartbeatLost = true;

      console.error("AI WORKER HEARTBEAT LOST:", {
        task_id: claimedTaskId,
        error: error instanceof Error
          ? error.message
          : "Kesalahan heartbeat.",
      });

      heartbeatAbortController.abort();

    } finally {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    }
  })().finally(() => {
    heartbeatInFlight = null;
  });

}, 30_000);


// Ambil riwayat revisi terakhir jika tersedia.
const {
  data: previousReview,
  error: previousReviewError,
} = await supabase
  .from("ai_task_reviews")
  .select(`
    review_number,
    decision,
    decision_note,
    output_snapshot
  `)
  .eq("task_id", taskId)
  .eq("decision", "revision_requested")
  .order("review_number", { ascending: false })
  .limit(1)
  .maybeSingle();

if (previousReviewError) {
  throw new Error(
    `Gagal mengambil riwayat revisi: ${previousReviewError.message}`
  );
}

const isRevision = !!previousReview;


const revisionContext = isRevision
  ? `
RIWAYAT REVISI PEKERJAAN

Ini adalah revisi ke-${previousReview.review_number}.

CATATAN OWNER:
Catatan revisi terbaru sudah disertakan dalam Instruksi Owner di atas.
Pastikan seluruh arahan tersebut ditindaklanjuti.

HASIL PEKERJAAN SEBELUMNYA:
${JSON.stringify(previousReview.output_snapshot, null, 2)}

PETUNJUK:
Periksa hasil pekerjaan sebelumnya.
Perbaiki seluruh bagian yang diminta Owner.
Pertahankan bagian yang sudah benar.
Hasilkan versi pekerjaan terbaru secara lengkap.
Jangan hanya memberikan daftar perubahan.
`
  : `
Ini adalah pengerjaan awal.
Belum ada riwayat revisi dari Owner.
`;



    // Ambil profil AI Employee.
    const { data: employee, error: employeeError } = await supabase
      .from("ai_employees")
      .select("*")
      .eq("id", task.assigned_employee_id)
      .single();

    if (employeeError || !employee) {
      throw new Error("Profil AI Employee tidak ditemukan.");
    }

    const systemPrompt = [
      employee.system_prompt || "",
      `Kamu adalah ${employee.name}, dengan posisi ${employee.position}.`,
      `Departemen: ${employee.department || "Umum"}.`,
      `Keahlian: ${(employee.skills || []).join(", ")}.`,
      "Kerjakan tugas sesuai tanggung jawab dan keahlian jabatanmu.",
      "Jangan mengaku telah melakukan tindakan eksternal yang tidak benar-benar dilakukan.",
      "Berikan hasil kerja yang jelas, lengkap, terstruktur, dan siap diperiksa Owner.",
      "Jika ada informasi yang kurang, jelaskan asumsi dan keterbatasannya.",
    ].filter(Boolean).join("\n\n");

    
const userPrompt = `
TUGAS AI EMPLOYEE

Nama Employee: ${employee.name}
Jabatan: ${employee.position}

Judul Tugas:
${task.title}

Jenis Tugas:
${task.task_type || "Umum"}

Prioritas:
${task.priority}

Instruksi Owner:
${task.instructions || "Tidak ada instruksi tambahan."}

Data Input:
${JSON.stringify(task.input_data || {}, null, 2)}

${revisionContext}

HASIL YANG DIMINTA:
Kerjakan tugas tersebut secara profesional.
Berikan hasil akhir dengan judul, penjelasan, dan bagian-bagian yang relevan.
Jangan hanya menjelaskan cara mengerjakan tugas; berikan hasil pekerjaannya.

Jika ini revisi, pastikan seluruh catatan Owner sudah ditindaklanjuti.
`;


// =====================================================
// VALIDASI UKURAN INPUT AI WORKER
// =====================================================

const encoder = new TextEncoder();

const systemPromptBytes =
  encoder.encode(systemPrompt).byteLength;

const userPromptBytes =
  encoder.encode(userPrompt).byteLength;

const totalPromptBytes =
  systemPromptBytes + userPromptBytes;

// Batas system prompt: 20 KB
if (systemPromptBytes > 20_000) {
  console.error("SYSTEM PROMPT TERLALU BESAR:", {
    bytes: systemPromptBytes,
  });

  return json({
    success: false,
    error: "System prompt AI Employee melebihi batas 20 KB.",
  }, 413);
}

// Batas user prompt: 80 KB
if (userPromptBytes > 80_000) {
  console.error("USER PROMPT TERLALU BESAR:", {
    bytes: userPromptBytes,
  });

  return json({
    success: false,
    error: "Instruksi dan data tugas melebihi batas 80 KB.",
  }, 413);
}

// Batas gabungan: 100 KB
if (totalPromptBytes > 100_000) {
  console.error("TOTAL PROMPT TERLALU BESAR:", {
    system_prompt_bytes: systemPromptBytes,
    user_prompt_bytes: userPromptBytes,
    total_bytes: totalPromptBytes,
  });

  return json({
    success: false,
    error: "Total input AI Worker melebihi batas 100 KB.",
  }, 413);
}



    // Kirim pekerjaan ke Google Gemini.
    if (heartbeatLost) {
  throw new Error(
    "AI Worker kehilangan lock. Proses Gemini dibatalkan."
    );
  }

  const geminiResponse = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      {
        method: "POST",
        signal: AbortSignal.any([
          heartbeatAbortController.signal,
          AbortSignal.timeout(120_000),
        ]),
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": geminiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [
            {
              role: "user",
              parts: [{ text: userPrompt }],
            },
          ],
          generationConfig: {
            maxOutputTokens: 3500,
          },
        }),
      }
    );

    
// =====================================================
// VALIDASI RESPONS GOOGLE GEMINI
// =====================================================

type GeminiResponse = {
  error?: {
    message?: string;
  };

  promptFeedback?: {
    blockReason?: string;
  };

  candidates?: Array<{
    finishReason?: string;

    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
};

// Ambil respons sebagai teks terlebih dahulu.
const geminiBody = await geminiResponse.text();

let geminiData: GeminiResponse;

try {
  geminiData = JSON.parse(geminiBody) as GeminiResponse;
} catch {
  throw new Error(
    `Respons Gemini bukan JSON yang valid. HTTP ${geminiResponse.status}.`
  );
}

// Periksa status HTTP dari Gemini.
if (!geminiResponse.ok) {
  console.error("GEMINI API ERROR:", {
    status: geminiResponse.status,
    message: geminiData.error?.message,
  });

  throw new Error(
    geminiData.error?.message ||
    `Gemini gagal memproses tugas. HTTP ${geminiResponse.status}.`
  );
}

// Periksa apakah kandidat jawaban tersedia.
const candidate = geminiData.candidates?.[0];

if (!candidate) {
  const blockReason =
    geminiData.promptFeedback?.blockReason;

  throw new Error(
    blockReason
      ? `Permintaan Gemini diblokir: ${blockReason}.`
      : "Gemini tidak menghasilkan kandidat jawaban."
  );
}

// Hanya terima jawaban yang selesai secara normal.
if (candidate.finishReason !== "STOP") {
  console.error("GEMINI FINISH REASON:", {
    finishReason: candidate.finishReason || "UNSPECIFIED",
  });

  throw new Error(
    `Jawaban Gemini tidak selesai secara normal. Alasan: ${
      candidate.finishReason || "UNSPECIFIED"
    }. Hasil tidak disimpan.`
  );
}

// Gabungkan seluruh bagian teks.
const outputText = candidate.content?.parts
  ?.map((part) =>
    typeof part.text === "string" ? part.text : ""
  )
  .join("\n")
  .trim();

// Pastikan hasil tidak kosong.
if (!outputText) {
  throw new Error(
    "Gemini tidak menghasilkan teks pekerjaan yang valid."
  );
}

// Pastikan Worker belum kehilangan lock.
if (heartbeatLost) {
  throw new Error(
    "AI Worker kehilangan lock. Hasil Gemini tidak disimpan."
  );
}


    const outputData = {
      result: outputText,
      provider: "Google Gemini",
      model: "gemini-3.5-flash-lite",
      employee_id: employee.id,
      employee_name: employee.name,
      generated_at: new Date().toISOString(),
    };
        
    // Simpan hasil melalui RPC khusus AI Worker.
    // Validasi lock, update tugas, dan pencatatan aktivitas
    // dilakukan secara atomik di database.

    if (heartbeatLost) {
      throw new Error(
        "Hasil tidak disimpan karena AI Worker kehilangan lock."
      );
    }

    const { data: updatedTask, error: updateError } =
      await supabase.rpc("owner_save_ai_worker_result", {
        p_task_id: taskId,
        p_lock_token: claimedLockToken,
        p_output_data: outputData,
        p_employee_id: employee.id,
      });

    if (updateError) {
      throw new Error(
        `Gagal menyimpan hasil AI Worker: ${updateError.message}`
      );
    }

    if (!updatedTask?.success) {
      throw new Error(
        updatedTask?.error ||
        "Gagal menyimpan hasil AI Worker."
      );
    }

    return json({
      success: true,
      message: "AI Employee berhasil menyelesaikan pekerjaan.",
      task: updatedTask,
    });

  } catch (error) {
    console.error("AI Worker Error:", error);

    return json({
      success: false,
      error: error instanceof Error
        ? error.message
        : "Terjadi kesalahan.",
    }, 500);

  
} finally {
  // Hentikan timer heartbeat.
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }

  // Tunggu heartbeat aktif maksimal 10 detik.
  if (heartbeatInFlight) {
    let waitTimeout: ReturnType<typeof setTimeout> | null = null;

    await Promise.race([
      heartbeatInFlight,
      new Promise<void>((resolve) => {
        waitTimeout = setTimeout(resolve, 10_000);
      }),
    ]);

    if (waitTimeout) {
      clearTimeout(waitTimeout);
    }
  }

  // Lepaskan lock dengan token milik Worker ini.
  if (releaseWorkerLock) {
    await releaseWorkerLock();
  }
}
});

