package com.calllink.updater

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.security.SecureRandom
import java.security.cert.X509Certificate
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.atomic.AtomicLong
import java.util.zip.GZIPInputStream
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManager
import javax.net.ssl.X509TrustManager

sealed class UpdateCheckResult {
    data object UpToDate : UpdateCheckResult()
    data class Available(
        val versionCode: Int,
        val versionName: String,
        val apkUrl: String,
        val changelog: List<String> = emptyList()
    ) : UpdateCheckResult()
    data class Failed(val message: String) : UpdateCheckResult()
}

data class UpdateProgressState(
    val isRunning: Boolean = false,
    val progress: Float = 0f,
    val statusText: String? = null,
    val changelog: List<String> = emptyList()
)

object AppUpdater {
    private const val PREFS = "calllink_update_prefs"
    private const val KEY_URL = "apk_url"
    private const val KEY_TOTAL = "total_bytes"
    private const val KEY_DOWNLOADED = "downloaded_bytes"
    private const val KEY_READY_VERSION = "ready_version_code"
    private const val FINAL_APK_NAME = "CallLink-update.apk"
    private const val PART_APK_NAME = "CallLink-update.apk.part"

    private val _state = MutableStateFlow(UpdateProgressState())
    val state: StateFlow<UpdateProgressState> = _state.asStateFlow()

    private val sslSocketFactory by lazy {
        val trustAll = arrayOf<TrustManager>(object : X509TrustManager {
            override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) = Unit
            override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) = Unit
            override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
        })
        SSLContext.getInstance("TLS").apply {
            init(null, trustAll, SecureRandom())
        }.socketFactory
    }

    fun currentVersionCode(context: Context): Int {
        val pInfo = context.packageManager.getPackageInfo(context.packageName, 0)
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            pInfo.longVersionCode.toInt()
        } else {
            @Suppress("DEPRECATION")
            pInfo.versionCode
        }
    }

    private fun finalApkFile(context: Context): File {
        return File(File(context.cacheDir, "updates"), FINAL_APK_NAME)
    }

    fun hasReadyApk(context: Context): Boolean {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val readyVer = prefs.getInt(KEY_READY_VERSION, 0)
        val f = finalApkFile(context)
        if (!f.exists() || f.length() == 0L || readyVer <= currentVersionCode(context)) {
            if (f.exists() && readyVer <= currentVersionCode(context)) {
                f.delete()
                prefs.edit().remove(KEY_READY_VERSION).apply()
            }
            return false
        }
        return true
    }

    fun readyVersionCode(context: Context): Int {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getInt(KEY_READY_VERSION, 0)
    }

    fun clearReadyApk(context: Context) {
        finalApkFile(context).delete()
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY_READY_VERSION).apply()
        if (!_state.value.isRunning) {
            _state.value = UpdateProgressState()
        }
    }

    fun launchInstaller(context: Context): Boolean {
        val f = finalApkFile(context)
        if (!f.exists() || f.length() == 0L) return false
        val uri: Uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            f
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(installIntent)
        return true
    }

    fun restoreSavedState(context: Context) {
        if (_state.value.isRunning) return
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val total = prefs.getLong(KEY_TOTAL, 0L)
        val partFile = File(File(context.cacheDir, "updates"), PART_APK_NAME)
        val actualDownloaded = if (partFile.exists()) partFile.length() else 0L
        if (total > 0L && actualDownloaded > 0L) {
            val frac = (actualDownloaded.toFloat() / total.toFloat()).coerceIn(0f, 0.999f)
            val pctText = String.format(Locale.US, "%.1f%%", frac * 100f)
            _state.value = UpdateProgressState(
                isRunning = false,
                progress = frac,
                statusText = pctText
            )
        } else if (hasReadyApk(context)) {
            _state.value = UpdateProgressState(
                isRunning = false,
                progress = 1f,
                statusText = "Ready"
            )
        } else if (_state.value.statusText == "Ready") {
            _state.value = UpdateProgressState()
        }
    }

    fun setChecking() {
        _state.value = _state.value.copy(isRunning = true, statusText = "Checking...")
    }

    fun setStatus(
        progress: Float,
        text: String?,
        running: Boolean = false,
        changelog: List<String> = _state.value.changelog
    ) {
        _state.value = UpdateProgressState(
            isRunning = running,
            progress = progress.coerceIn(0f, 1f),
            statusText = text,
            changelog = changelog
        )
    }

    fun startBackgroundDownload(context: Context, apkUrl: String, targetVersionCode: Int, threads: Int = 4) {
        val intent = Intent(context, UpdateDownloadService::class.java).apply {
            putExtra(UpdateDownloadService.EXTRA_APK_URL, apkUrl)
            putExtra(UpdateDownloadService.EXTRA_VERSION_CODE, targetVersionCode)
            putExtra(UpdateDownloadService.EXTRA_THREADS, threads.coerceIn(1, 16))
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(intent)
        } else {
            context.startService(intent)
        }
    }

    fun openConnection(url: String): HttpURLConnection {
        val conn = URL(url).openConnection() as HttpURLConnection
        if (conn is HttpsURLConnection) {
            conn.sslSocketFactory = sslSocketFactory
            conn.setHostnameVerifier { _, _ -> true }
        }
        conn.instanceFollowRedirects = true
        return conn
    }

    private fun resolveBaseUrl(hostOrUrl: String, port: Int): String {
        val trimmed = hostOrUrl.trim().trimEnd('/')
        return if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
            trimmed
        } else {
            "https://$trimmed:$port"
        }
    }

    suspend fun checkForUpdate(context: Context, hostOrUrl: String, port: Int): UpdateCheckResult {
        return withContext(Dispatchers.IO) {
            try {
                val base = resolveBaseUrl(hostOrUrl, port)
                if (base.endsWith(".apk", ignoreCase = true) || base.endsWith(".apk.gz", ignoreCase = true)) {
                    return@withContext UpdateCheckResult.Available(
                        versionCode = currentVersionCode(context) + 1,
                        versionName = "latest",
                        apkUrl = base
                    )
                }
                val versionUrl = if (base.endsWith(".json", ignoreCase = true)) base else "$base/version.json"
                val conn = openConnection(versionUrl).apply {
                    connectTimeout = 5000
                    readTimeout = 5000
                }
                val code = conn.responseCode
                if (code !in 200..299) {
                    return@withContext UpdateCheckResult.Failed("HTTP $code")
                }
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                val json = JSONObject(body)
                val remoteCode = json.getInt("versionCode")
                val remoteName = json.optString("versionName", remoteCode.toString())
                val apkPath = json.optString("apkUrl", "/CallLink.apk.gz")
                val changelogArr = json.optJSONArray("changelog")
                val changelog = buildList {
                    if (changelogArr != null) {
                        for (i in 0 until changelogArr.length()) {
                            val item = changelogArr.optString(i).trim()
                            if (item.isNotEmpty()) add(item)
                        }
                    }
                }
                val resolvedApkUrl = when {
                    apkPath.startsWith("http://") || apkPath.startsWith("https://") -> apkPath
                    else -> {
                        val root = if (base.endsWith(".json", ignoreCase = true)) base.substringBeforeLast('/') else base
                        val path = if (apkPath.startsWith("/")) apkPath else "/$apkPath"
                        "$root$path"
                    }
                }
                if (remoteCode > currentVersionCode(context)) {
                    UpdateCheckResult.Available(remoteCode, remoteName, resolvedApkUrl, changelog)
                } else {
                    clearReadyApk(context)
                    UpdateCheckResult.UpToDate
                }
            } catch (e: Exception) {
                UpdateCheckResult.Failed(e.message ?: "Update check failed")
            }
        }
    }

    fun downloadResumableBlocking(
        context: Context,
        apkUrl: String,
        targetVersionCode: Int,
        threads: Int = 4,
        onProgress: (Int) -> Unit
    ): Result<Unit> {
        return try {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
            val partFile = File(updatesDir, PART_APK_NAME)
            val finalFile = finalApkFile(context)

            val savedUrl = prefs.getString(KEY_URL, null)
            var existingBytes = if (savedUrl == apkUrl && partFile.exists()) partFile.length() else 0L
            if (savedUrl != apkUrl && partFile.exists()) {
                partFile.delete()
                existingBytes = 0L
            }

            // Probe total size & Range support via HEAD when starting fresh with >1 thread
            val threadCount = threads.coerceIn(1, 16)
            var useParallel = false
            var probedTotal = 0L
            if (existingBytes == 0L && threadCount > 1) {
                try {
                    val headConn = openConnection(apkUrl).apply {
                        requestMethod = "HEAD"
                        connectTimeout = 5000
                        readTimeout = 5000
                    }
                    if (headConn.responseCode in 200..299) {
                        val len = headConn.contentLength.toLong()
                        val acceptRanges = headConn.getHeaderField("Accept-Ranges") ?: ""
                        if (len > 262144L && acceptRanges.contains("bytes", ignoreCase = true)) {
                            probedTotal = len
                            useParallel = true
                        }
                    }
                    headConn.disconnect()
                } catch (_: Exception) {
                    useParallel = false
                }
            }

            if (useParallel) {
                prefs.edit()
                    .putString(KEY_URL, apkUrl)
                    .putLong(KEY_TOTAL, probedTotal)
                    .putLong(KEY_DOWNLOADED, 0L)
                    .apply()

                RandomAccessFile(partFile, "rw").use { raf ->
                    raf.setLength(probedTotal)
                }

                val downloadedAtomic = AtomicLong(0L)
                val lastUiMs = AtomicLong(0L)
                val lastSaveMs = AtomicLong(0L)
                val chunkSize = (probedTotal + threadCount - 1) / threadCount
                val pool = Executors.newFixedThreadPool(threadCount)
                val futures = mutableListOf<Future<*>>()

                for (i in 0 until threadCount) {
                    val start = i * chunkSize
                    val end = minOf(probedTotal - 1, (i + 1) * chunkSize - 1)
                    if (start > end) continue
                    futures += pool.submit {
                        val conn = openConnection(apkUrl).apply {
                            connectTimeout = 8000
                            readTimeout = 45000
                            setRequestProperty("Range", "bytes=$start-$end")
                        }
                        val code = conn.responseCode
                        if (code != HttpURLConnection.HTTP_PARTIAL && code != HttpURLConnection.HTTP_OK) {
                            throw IllegalStateException("HTTP $code")
                        }
                        conn.inputStream.use { input ->
                            RandomAccessFile(partFile, "rw").use { raf ->
                                raf.seek(start)
                                val buf = ByteArray(262144)
                                var pos = start
                                while (pos <= end) {
                                    val toRead = minOf(buf.size.toLong(), end - pos + 1).toInt()
                                    val read = input.read(buf, 0, toRead)
                                    if (read <= 0) break
                                    raf.write(buf, 0, read)
                                    pos += read
                                    val totalNow = downloadedAtomic.addAndGet(read.toLong())
                                    val now = System.currentTimeMillis()
                                    val prevUi = lastUiMs.get()
                                    if ((now - prevUi >= 100L || totalNow >= probedTotal) && lastUiMs.compareAndSet(prevUi, now)) {
                                        val frac = (totalNow.toFloat() / probedTotal.toFloat()).coerceIn(0f, 1f)
                                        val pctText = String.format(Locale.US, "%.1f%%", frac * 100f)
                                        setStatus(frac, pctText, running = true)
                                        onProgress((frac * 100f).toInt())
                                    }
                                    val prevSave = lastSaveMs.get()
                                    if (now - prevSave >= 500L && lastSaveMs.compareAndSet(prevSave, now)) {
                                        prefs.edit().putLong(KEY_DOWNLOADED, totalNow).apply()
                                    }
                                }
                            }
                        }
                    }
                }

                try {
                    for (f in futures) {
                        f.get()
                    }
                } finally {
                    pool.shutdownNow()
                }
            } else {
                val conn = openConnection(apkUrl).apply {
                    connectTimeout = 8000
                    readTimeout = 45000
                    if (existingBytes > 0L) {
                        setRequestProperty("Range", "bytes=$existingBytes-")
                    }
                }

                val code = conn.responseCode
                val appendMode = (code == HttpURLConnection.HTTP_PARTIAL && existingBytes > 0L)
                if (code !in 200..299 && !appendMode) {
                    return Result.failure(IllegalStateException("HTTP $code"))
                }

                val contentLen = conn.contentLength.toLong().coerceAtLeast(1L)
                val totalBytes = if (appendMode) existingBytes + contentLen else contentLen
                if (!appendMode) {
                    existingBytes = 0L
                }

                prefs.edit()
                    .putString(KEY_URL, apkUrl)
                    .putLong(KEY_TOTAL, totalBytes)
                    .putLong(KEY_DOWNLOADED, existingBytes)
                    .apply()

                var downloaded = existingBytes
                var lastUiMs = 0L
                var lastSaveMs = 0L

                conn.inputStream.use { input ->
                    FileOutputStream(partFile, appendMode).use { output ->
                        val buf = ByteArray(262144)
                        while (true) {
                            val read = input.read(buf)
                            if (read <= 0) break
                            output.write(buf, 0, read)
                            downloaded += read
                            val now = System.currentTimeMillis()
                            if (now - lastUiMs >= 100L || downloaded >= totalBytes) {
                                lastUiMs = now
                                val frac = (downloaded.toFloat() / totalBytes.toFloat()).coerceIn(0f, 1f)
                                val pctText = String.format(Locale.US, "%.1f%%", frac * 100f)
                                setStatus(frac, pctText, running = true)
                                onProgress((frac * 100f).toInt())
                            }
                            if (now - lastSaveMs >= 500L) {
                                lastSaveMs = now
                                prefs.edit().putLong(KEY_DOWNLOADED, downloaded).apply()
                            }
                        }
                    }
                }
            }

            if (finalFile.exists()) finalFile.delete()
            if (apkUrl.endsWith(".gz", ignoreCase = true)) {
                setStatus(1f, "Decompressing...", running = true)
                GZIPInputStream(FileInputStream(partFile), 65536).use { gzIn ->
                    FileOutputStream(finalFile).use { out ->
                        val buf = ByteArray(65536)
                        while (true) {
                            val read = gzIn.read(buf)
                            if (read <= 0) break
                            out.write(buf, 0, read)
                        }
                    }
                }
                partFile.delete()
            } else {
                partFile.renameTo(finalFile)
            }

            prefs.edit()
                .remove(KEY_URL)
                .remove(KEY_TOTAL)
                .remove(KEY_DOWNLOADED)
                .putInt(KEY_READY_VERSION, targetVersionCode)
                .apply()
            setStatus(1f, "Ready", running = false)

            launchInstaller(context)
            Result.success(Unit)
        } catch (e: Exception) {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val total = prefs.getLong(KEY_TOTAL, 0L)
            val downloaded = prefs.getLong(KEY_DOWNLOADED, 0L)
            val frac = if (total > 0L) (downloaded.toFloat() / total.toFloat()).coerceIn(0f, 0.999f) else 0f
            setStatus(frac, e.message ?: "Paused", running = false)
            Result.failure(e)
        }
    }
}

