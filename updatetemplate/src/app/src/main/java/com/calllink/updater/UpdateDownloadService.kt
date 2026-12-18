package com.calllink.updater

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat

class UpdateDownloadService : Service() {
    companion object {
        const val EXTRA_APK_URL = "apk_url"
        const val EXTRA_VERSION_CODE = "version_code"
        const val EXTRA_THREADS = "threads"
        private const val CHANNEL_ID = "updater_channel"
        private const val NOTIF_ID = 2002
    }

    @Volatile
    private var downloading = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val apkUrl = intent?.getStringExtra(EXTRA_APK_URL)
        val targetVersionCode = intent?.getIntExtra(EXTRA_VERSION_CODE, 0) ?: 0
        val threads = intent?.getIntExtra(EXTRA_THREADS, 8) ?: 8
        if (apkUrl.isNullOrEmpty() || downloading) {
            if (!downloading) stopSelf()
            return START_NOT_STICKY
        }

        downloading = true
        startForeground(NOTIF_ID, buildNotification(0))

        Thread({
            try {
                AppUpdater.downloadResumableBlocking(this, apkUrl, targetVersionCode, threads) { pct ->
                    val nm = getSystemService(NotificationManager::class.java)
                    nm?.notify(NOTIF_ID, buildNotification(pct))
                }
            } finally {
                downloading = false
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
            }
        }, "BlankUpdater-Downloader").start()

        return START_NOT_STICKY
    }

    private fun buildNotification(pct: Int): Notification {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CHANNEL_ID, "Updates", NotificationManager.IMPORTANCE_LOW)
            getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
        }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("Updater")
            .setContentText("Downloading $pct%")
            .setProgress(100, pct, pct == 0)
            .setOngoing(true)
            .build()
    }
}

