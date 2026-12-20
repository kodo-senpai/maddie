package com.kodo.maddie

import android.animation.ObjectAnimator
import android.animation.PropertyValuesHolder
import android.animation.ValueAnimator
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.PixelFormat
import android.os.Build
import android.os.IBinder
import android.provider.Settings
import android.util.Log
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.animation.AccelerateDecelerateInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import kotlin.math.hypot

// Floating Maddie: a foreground service with an overlay bubble. It stays on top of
// other apps while Maddie is closed/backgrounded, and hides while Maddie is open.
class FloatingPetService : Service() {

    companion object {
        const val ACTION_SHOW = "com.kodo.maddie.action.SHOW_PET"
        const val ACTION_HIDE = "com.kodo.maddie.action.HIDE_PET"
        const val ACTION_STOP = "com.kodo.maddie.action.STOP_PET"
        private const val CHANNEL_ID = "maddie_floating"
        private const val NOTIFICATION_ID = 8821
        private const val PREFS = "maddie_prefs"
        private const val KEY_FLOATING = "floating_pet"
        private const val TAG = "MaddieFloating"

        @Volatile
        var isRunning: Boolean = false
    }

    private var windowManager: WindowManager? = null
    private var overlay: View? = null
    private var params: WindowManager.LayoutParams? = null
    private var pulseAnim: ObjectAnimator? = null

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val wanted = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_FLOATING, false)
        val action = intent?.action ?: run {
            if (!wanted) {
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_SHOW
        }
        if (action == ACTION_STOP) {
            hideOverlay()
            stopSelf()
            return START_NOT_STICKY
        }
        if (!wanted) {
            hideOverlay()
            stopSelf()
            return START_NOT_STICKY
        }
        try {
            startForegroundCompat()
        } catch (e: Exception) {
            Log.e(TAG, "startForeground failed: ${e.message}", e)
            stopSelf()
            return START_NOT_STICKY
        }
        when (action) {
            ACTION_SHOW -> showOverlay()
            ACTION_HIDE -> hideOverlay()
        }
        return START_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Task removed from recents: keep the foreground service and bubble alive.
        val wanted = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_FLOATING, false)
        if (!wanted) {
            stopSelf()
        } else if (overlay == null) {
            showOverlay()
        }
        super.onTaskRemoved(rootIntent)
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
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            Log.w(TAG, "overlay permission missing, cannot show bubble")
            return
        }
        val wm = windowManager ?: return
        val size = dp(84)
        val metrics = resources.displayMetrics
        val screenW = metrics.widthPixels
        val screenH = metrics.heightPixels

        val container = FrameLayout(this)
        container.setBackgroundResource(R.drawable.bg_floating_pet)
        container.elevation = dp(8).toFloat()
        container.contentDescription = getString(R.string.app_name)

        val pet = ImageView(this)
        pet.layoutParams = FrameLayout.LayoutParams(size, size)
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
            x = (screenW - size - dp(8)).coerceAtLeast(0)
            y = (screenH * 0.6f).toInt().coerceIn(dp(28), (screenH - size - dp(36)).coerceAtLeast(dp(28)))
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
                        container.alpha = 0.9f
                        return true
                    }
                    MotionEvent.ACTION_MOVE -> {
                        val dx = event.rawX - downX
                        val dy = event.rawY - downY
                        if (hypot(dx.toDouble(), dy.toDouble()) > dp(7)) moved = true
                        p.x = (startX + dx.toInt()).coerceIn(0, (screenW - size).coerceAtLeast(0))
                        p.y = (startY + dy.toInt()).coerceIn(0, (screenH - size).coerceAtLeast(0))
                        try { wm.updateViewLayout(v, p) } catch (_: Exception) { }
                        return true
                    }
                    MotionEvent.ACTION_UP -> {
                        container.alpha = 1f
                        if (!moved && System.currentTimeMillis() - downTime < 700) {
                            container.animate()
                                .scaleX(0.88f).scaleY(0.88f).setDuration(90)
                                .withEndAction {
                                    container.scaleX = 1f
                                    container.scaleY = 1f
                                    openApp()
                                }
                                .start()
                        } else {
                            snapToEdge(wm, v, p, size, screenW, screenH)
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
        } catch (e: Exception) {
            Log.e(TAG, "addView overlay failed: ${e.message}", e)
            anim.cancel()
            pulseAnim = null
        }
    }

    private fun snapToEdge(wm: WindowManager, view: View, p: WindowManager.LayoutParams, size: Int, screenW: Int, screenH: Int) {
        val margin = dp(6)
        p.x = if (p.x + size / 2 < screenW / 2) margin else (screenW - size - margin).coerceAtLeast(margin)
        val topMin = dp(28)
        val bottomMax = (screenH - size - dp(36)).coerceAtLeast(topMin)
        p.y = p.y.coerceIn(topMin, bottomMax)
        try { wm.updateViewLayout(view, p) } catch (_: Exception) { }
    }

    private fun openApp() {
        val intent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
        }
        try { startActivity(intent) } catch (e: Exception) { Log.w(TAG, "open app failed: ${e.message}") }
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
        isRunning = false
        hideOverlay()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
