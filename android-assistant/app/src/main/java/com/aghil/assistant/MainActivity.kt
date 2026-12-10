package com.aghil.assistant

import android.Manifest
import android.app.Activity
import android.app.role.RoleManager
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.speech.RecognizerIntent
import android.speech.tts.TextToSpeech
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.UUID
import java.util.concurrent.Executors

class MainActivity : Activity(), TextToSpeech.OnInitListener {
    private lateinit var status: TextView
    private lateinit var answer: TextView
    private var tts: TextToSpeech? = null
    private val io = Executors.newSingleThreadExecutor()
    private val prefs by lazy { getSharedPreferences("assistant", MODE_PRIVATE) }
    private val workerUrl = "https://ai-voice-worker.aghilechresh83.workers.dev/"
    private val clientId by lazy { prefs.getString("client_id", null) ?: UUID.randomUUID().toString().replace("-", "").also { prefs.edit().putString("client_id", it).apply() } }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        tts = TextToSpeech(this, this)
        buildUi()
        if (intent.getBooleanExtra("start_voice", false)) requestMicAndListen()
    }

    private fun buildUi() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(28, 36, 28, 28)
            setBackgroundColor(0xFFF4F7F5.toInt())
        }
        val title = TextView(this).apply { text = "دستیار هوشمند"; textSize = 28f; gravity = Gravity.CENTER; setTextColor(0xFF173D35.toInt()) }
        status = TextView(this).apply { text = "آماده‌ام. برای صحبت دکمه را بزن."; textSize = 16f; gravity = Gravity.CENTER; setPadding(8, 24, 8, 18) }
        answer = TextView(this).apply { textSize = 18f; gravity = Gravity.CENTER; setTextColor(0xFF202820.toInt()); setPadding(8, 18, 8, 24) }
        val listen = Button(this).apply { text = "🎙 صحبت با دستیار"; setOnClickListener { requestMicAndListen() } }
        val role = Button(this).apply { text = "انتخاب به‌عنوان دستیار پیش‌فرض"; setOnClickListener { requestAssistantRole() } }
        val whatsapp = Button(this).apply { text = "باز کردن واتساپ"; setOnClickListener { launchPackage("com.whatsapp") } }
        val settings = Button(this).apply { text = "باز کردن تنظیمات"; setOnClickListener { startActivity(Intent(android.provider.Settings.ACTION_SETTINGS)) } }
        root.addView(title); root.addView(status); root.addView(answer)
        root.addView(listen); root.addView(role); root.addView(whatsapp); root.addView(settings)
        setContentView(root)
    }

    private fun requestAssistantRole() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val rm = getSystemService(RoleManager::class.java)
            if (rm.isRoleAvailable(RoleManager.ROLE_ASSISTANT)) {
                if (!rm.isRoleHeld(RoleManager.ROLE_ASSISTANT)) startActivityForResult(rm.createRequestRoleIntent(RoleManager.ROLE_ASSISTANT), 42)
                else status.text = "این برنامه دستیار پیش‌فرض است."
            } else status.text = "نقش دستیار در این نسخه از سیستم در دسترس نیست."
        } else status.text = "برای انتخاب دستیار پیش‌فرض به اندروید ۱۰ یا بالاتر نیاز است."
    }

    private fun requestMicAndListen() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), 41)
            return
        }
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "fa-IR")
            putExtra(RecognizerIntent.EXTRA_PROMPT, "فرمانت را بگو")
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        }
        try { startActivityForResult(intent, 43) }
        catch (_: Exception) { status.text = "سرویس تشخیص گفتار روی گوشی در دسترس نیست." }
    }

    @Deprecated("Android activity result compatibility")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 43 && resultCode == RESULT_OK) {
            val spoken = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull().orEmpty()
            if (spoken.isNotBlank()) handleCommand(spoken)
        }
        if (requestCode == 42 && resultCode == RESULT_OK) status.text = "درخواست دستیار پیش‌فرض پذیرفته شد."
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 41 && grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) requestMicAndListen()
        else if (requestCode == 41) status.text = "برای فرمان صوتی باید اجازه میکروفون بدهی."
    }

    private fun handleCommand(raw: String) {
        val text = raw.trim()
        status.text = "شنیدم: $text"
        val lower = text.lowercase(Locale.ROOT)
        val packages = listOf(
            listOf("واتساپ", "whatsapp") to "com.whatsapp",
            listOf("تلگرام", "telegram") to "org.telegram.messenger",
            listOf("کروم", "مرورگر", "chrome") to "com.android.chrome",
            listOf("یوتیوب", "youtube") to "com.google.android.youtube",
            listOf("گالری", "عکس‌ها", "photos") to "com.google.android.apps.photos",
            listOf("پیامک", "پیام‌ها", "messages") to "com.google.android.apps.messaging",
            listOf("جیمیل", "gmail") to "com.google.android.gm"
        )
        if (lower.contains("تنظیمات")) {
            startActivity(Intent(android.provider.Settings.ACTION_SETTINGS)); speak("تنظیمات را باز کردم."); return
        }
        if (lower.contains("دوربین")) {
            runCatching { startActivity(Intent("android.media.action.IMAGE_CAPTURE")); speak("دوربین را باز کردم.") }
                .onFailure { speak("نتوانستم دوربین را باز کنم.") }
            return
        }
        val match = packages.firstOrNull { (words, _) -> words.any { lower.contains(it) } }
        if (match != null) { launchPackage(match.second); return }
        askWorker(text)
    }

    private fun launchPackage(packageName: String) {
        val launch = packageManager.getLaunchIntentForPackage(packageName)
        if (launch != null) { startActivity(launch); speak("برنامه را باز کردم.") }
        else speak("این برنامه روی گوشی نصب نیست یا قابل اجرا نیست.")
    }

    private fun askWorker(message: String) {
        status.text = "در حال دریافت پاسخ..."
        io.execute {
            try {
                val conn = (URL(workerUrl).openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"; connectTimeout = 15000; readTimeout = 30000
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json; charset=utf-8")
                }
                val body = JSONObject().put("clientId", clientId).put("message", message).put("history", JSONArray()).toString()
                conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                val payload = (if (conn.responseCode in 200..299) conn.inputStream else conn.errorStream).bufferedReader().use { it.readText() }
                val json = JSONObject(payload)
                val result = if (json.optBoolean("ok")) json.optString("answer") else "اتصال هوش مصنوعی مشکل دارد: " + json.optString("error")
                runOnUiThread { answer.text = result; status.text = "پاسخ آماده است."; speak(result) }
                conn.disconnect()
            } catch (_: Exception) {
                runOnUiThread { answer.text = "ارتباط با سرویس هوش مصنوعی برقرار نشد."; status.text = "خطای اتصال" }
            }
        }
    }

    private fun speak(text: String) { tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "assistant_reply") }

    override fun onInit(statusCode: Int) {
        if (statusCode == TextToSpeech.SUCCESS) {
            val result = tts?.setLanguage(Locale("fa", "IR"))
            if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
                status.text = "صدای فارسی در موتور گفتار گوشی نصب نیست؛ بسته زبان فارسی را نصب کن."
            }
        }
    }

    override fun onDestroy() {
        tts?.stop(); tts?.shutdown(); io.shutdown()
        super.onDestroy()
    }
}
