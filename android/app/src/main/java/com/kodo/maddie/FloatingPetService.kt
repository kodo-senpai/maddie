package com.kodo.maddie

import android.animation.ObjectAnimator
import android.animation.PropertyValuesHolder
import android.animation.ValueAnimator
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.PixelFormat
import android.os.Build
import android.os.IBinder
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.animation.AccelerateDecelerateInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import kotlin.math.hypot

// Floating Maddie: stays on top of other apps while Maddie is closed/backgrounded.
class FloatingPetService : Service() {

    companion object {
        const val ACTION_SHOW = "com.kodo.maddie.action.SHOW_PET"
        const val ACTION_HIDE = "com.kodo.maddie.action.HIDE_PET"
        const val ACTION_STOP = "com.kodo.maddie.action.STOP_PET"
        private const val CHANNEL_ID = "maddie_floating"
        private const val NOTIFICATION_ID = 8821
    }

    private var windowManager: WindowManager? = null
    private var overlay: View? = null
    private var params: WindowManager.LayoutParams? = null
    private var pulseAnim: ObjectAnimator? = null

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action ?: ACTION_SHOW
        if (action == ACTION_STOP) {
            hideOverlay()
            stopSelf()
            return START_NOT_STICKY
        }
        startForegroundCompat()
        when (action) {
            ACTION_SHOW -> showOverlay()
            ACTION_HIDE -> hideOverlay()
        }
        return START_STICKY
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java)
            val channel = NotificationChannel(
                CHANNEL_ID,
                getString(R.string.floating_channel_name),
                NotificationManager.IMPORTANCE_LOW
            )
            channel.description = getString(R.string.floating_channel_desc)
            channel.setShowBadge(false)
            manager.createNotificationChannel(channel)
        }
    }

    private fun startForegroundCompat() {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val contentIntent = PendingIntent.getActivity(this, 0, openIntent, flags)
        val hideIntent = PendingIntent.getService(
            this, 1,
            Intent(this, FloatingPetService::class.java).setAction(ACTION_STOP),
            flags
        )
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        val notification = builder
            .setContentTitle(getString(R.string.floating_notif_title))
            .setContentText(getString(R.string.floating_notif_text))
            .setSmallIcon(R.drawable.ic_stat_maddie)
            .setContentIntent(contentIntent)
            .addAction(0, getString(R.string.floating_notif_hide), hideIntent)
            .setOngoing(true)
            .build()
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun showOverlay() {
        if (overlay != null) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) return
        val wm = windowManager ?: return
        val size = dp(76)
        val metrics = resources.displayMetrics

        val container = FrameLayout(this)
        container.setBackgroundResource(R.drawable.bg_floating_pet)
        container.elevation = dp(8).toFloat()

        val pet = ImageView(this)
        val imgParams = FrameLayout.LayoutParams(size, size)
        pet.layoutParams = imgParams
        pet.setImageResource(R.drawable.pet_floating)
        pet.scaleType = ImageView.ScaleType.FIT_CENTER
        val pad = dp(4)
        pet.setPadding(pad, pad, pad, pad)
        container.addView(pet)

        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }
        val p = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = metrics.widthPixels - size - dp(10)
            y = (metrics.heightPixels * 0.62f).toInt()
        }

        container.setOnTouchListener(object : View.OnTouchListener {
            var startX = 0
            var startY = 0
            var downX = 0f
            var downY = 0f
            var moved = false
            var downTime = 0L

            override fun onTouch(v: View, event: MotionEvent): Boolean {
                when (event.actionMasked) {
                    MotionEvent.ACTION_DOWN -> {
                        startX = p.x
                        startY = p.y
                        downX = event.rawX
                        downY = event.rawY
                        downTime = System.currentTimeMillis()
                        moved = false
                        container.alpha = 0.92f
                        return true
                    }
                    MotionEvent.ACTION_MOVE -> {
                        val dx = event.rawX - downX
                        val dy = event.rawY - downY
                        if (hypot(dx.toDouble(), dy.toDouble()) > dp(6)) moved = true
                        p.x = startX + dx.toInt()
                        p.y = startY + dy.toInt()
                        try { wm.updateViewLayout(v, p) } catch (_: Exception) { }
                        return true
                    }
                    MotionEvent.ACTION_UP -> {
                        container.alpha = 1f
                        if (!moved && System.currentTimeMillis() - downTime < 600) {
                            openApp()
                        } else {
                            snapToEdge(wm, v, p, size, metrics.widthPixels, metrics.heightPixels)
                        }
                        return true
                    }
                    MotionEvent.ACTION_CANCEL -> {
                        container.alpha = 1f
                        return true
                    }
                }
                return false
            }
        })

        val anim = ObjectAnimator.ofPropertyValuesHolder(
            container,
            PropertyValuesHolder.ofFloat(View.SCALE_X, 1f, 1.07f, 1f),
            PropertyValuesHolder.ofFloat(View.SCALE_Y, 1f, 1.07f, 1f),
            PropertyValuesHolder.ofFloat(View.TRANSLATION_Y, 0f, -dp(4).toFloat(), 0f)
        )
        anim.duration = 1800
        anim.repeatCount = ValueAnimator.INFINITE
        anim.interpolator = AccelerateDecelerateInterpolator()
        anim.start()
        pulseAnim = anim

        try {
            wm.addView(container, p)
            overlay = container
            params = p
        } catch (_: Exception) {
            anim.cancel()
            pulseAnim = null
        }
    }

    private fun snapToEdge(wm: WindowManager, view: View, p: WindowManager.LayoutParams, size: Int, screenW: Int, screenH: Int) {
        val margin = dp(6)
        p.x = if (p.x + size / 2 < screenW / 2) margin else screenW - size - margin
        val topMin = dp(28)
        val bottomMax = screenH - size - dp(36)
        p.y = Math.max(topMin, Math.min(bottomMax, p.y))
        try { wm.updateViewLayout(view, p) } catch (_: Exception) { }
    }

    private fun openApp() {
        val intent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
        }
        try { startActivity(intent) } catch (_: Exception) { }
    }

    private fun hideOverlay() {
        pulseAnim?.cancel()
        pulseAnim = null
        overlay?.let { view ->
            try { windowManager?.removeView(view) } catch (_: Exception) { }
        }
        overlay = null
        params = null
    }

    override fun onDestroy() {
        hideOverlay()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
