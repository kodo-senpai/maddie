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
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.animation.AccelerateDecelerateInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.hypot
import kotlin.random.Random

// Floating pet: foreground service with overlay bubble. Works when Maddie is closed,
// shows Shadow Mode check-ins + sulky reminders, and long-press toggles soft ambient hum.
class FloatingPetService : Service() {

    companion object {
        const val ACTION_SHOW = "com.kodo.maddie.action.SHOW_PET"
        const val ACTION_HIDE = "com.kodo.maddie.action.HIDE_PET"
        const val ACTION_STOP = "com.kodo.maddie.action.STOP_PET"
        const val ACTION_UPDATE_CONFIG = "com.kodo.maddie.action.UPDATE_CONFIG"
        private const val CHANNEL_ID = "maddie_floating"
        private const val SHADOW_CHANNEL_ID = "maddie_shadow"
        private const val NOTIFICATION_ID = 8821
        private const val SHADOW_NOTIFICATION_ID = 8822
        private const val PREFS = "maddie_prefs"
        private const val KEY_FLOATING = "floating_pet"
        private const val KEY_SHADOW_CONFIG = "shadow_config"
        private const val TAG = "MaddieFloating"

        @Volatile
        var isRunning: Boolean = false
    }

    private var windowManager: WindowManager? = null
    private var overlay: View? = null
    private var petImage: ImageView? = null
    private var bubbleText: TextView? = null
    private var params: WindowManager.LayoutParams? = null
    private var pulseAnim: ObjectAnimator? = null
    private var ambientPlayer: MediaPlayer? = null
    private val handler = Handler(Looper.getMainLooper())
    private var bubbleHideRunnable: Runnable? = null
    private var sulkyShownFor = -1L

    private data class ShadowConfig(
        val enabled: Boolean = true,
        val persona: String = "maddie",
        val personaName: String = "Maddie",
        val intervalMs: Long = 15 * 60_000L,
        val lastSeen: Long = System.currentTimeMillis(),
        val sulkyAfterMs: Long = 14 * 60 * 60_000L,
        val lines: List<String> = emptyList(),
        val sulkyLines: List<String> = emptyList()
    )

    private val shadowRunnable = object : Runnable {
        override fun run() {
            val wanted = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_FLOATING, false)
            if (!wanted || overlay == null) {
                handler.postDelayed(this, 45_000L)
                return
            }
            val cfg = readShadowConfig()
            if (cfg.enabled && cfg.lines.isNotEmpty()) {
                val now = System.currentTimeMillis()
                val away = now - cfg.lastSeen
                val sulky = cfg.sulkyAfterMs > 0 && away > cfg.sulkyAfterMs && sulkyShownFor != cfg.lastSeen
                val line = if (sulky && cfg.sulkyLines.isNotEmpty()) {
                    sulkyShownFor = cfg.lastSeen
                    cfg.sulkyLines.randomOrNull() ?: cfg.lines.random()
                } else {
                    cfg.lines.random()
                }
                showBubbleLine(line, sulky)
                postShadowNotification(cfg.personaName, line)
            }
            val base = cfg.intervalMs.coerceAtLeast(30_000L)
            val jitter = Random.nextDouble(0.85, 1.3)
            handler.postDelayed(this, (base * jitter).toLong())
        }
    }

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        createNotificationChannel()
        createShadowChannel()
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
            stopAmbient()
            stopSelf()
            return START_NOT_STICKY
        }
        if (!wanted) {
            hideOverlay()
            stopAmbient()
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
            ACTION_SHOW -> {
                showOverlay()
                scheduleShadow(1500L)
            }
            ACTION_HIDE -> hideOverlay()
            ACTION_UPDATE_CONFIG -> {
                scheduleShadow(2500L)
                refreshIconFromConfig()
            }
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
        scheduleShadow(2500L)
        super.onTaskRemoved(rootIntent)
    }

    private fun readShadowConfig(): ShadowConfig {
        val raw = getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_SHADOW_CONFIG, null)
        if (raw.isNullOrBlank()) return ShadowConfig()
        return try {
            val o = JSONObject(raw)
            fun list(key: String): List<String> {
                val arr = o.optJSONArray(key) ?: return emptyList()
                val out = ArrayList<String>()
                for (i in 0 until arr.length()) {
                    val s = arr.optString(i, "").trim()
                    if (s.isNotEmpty()) out.add(s)
                }
                return out
            }
            ShadowConfig(
                enabled = o.optBoolean("enabled", true),
                persona = o.optString("persona", "maddie"),
                personaName = o.optString("personaName", "Maddie"),
                intervalMs = o.optLong("intervalMs", 15 * 60_000L),
                lastSeen = o.optLong("lastSeen", System.currentTimeMillis()),
                sulkyAfterMs = o.optLong("sulkyAfterMs", 14 * 60 * 60_000L),
                lines = list("lines"),
                sulkyLines = list("sulkyLines")
            )
        } catch (_: Exception) {
            ShadowConfig()
        }
    }

    private fun scheduleShadow(delayMs: Long) {
        handler.removeCallbacks(shadowRunnable)
        handler.postDelayed(shadowRunnable, delayMs.coerceAtLeast(1000L))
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

    private fun createShadowChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java)
            val channel = NotificationChannel(
                SHADOW_CHANNEL_ID,
                getString(R.string.shadow_channel_name),
                NotificationManager.IMPORTANCE_DEFAULT
            )
            channel.description = getString(R.string.shadow_channel_desc)
            channel.setShowBadge(true)
            manager.createNotificationChannel(channel)
        }
    }

    private fun openIntent(): PendingIntent {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        return PendingIntent.getActivity(this, 0, openIntent, flags)
    }

    private fun postShadowNotification(personaName: String, line: String) {
        try {
            val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Notification.Builder(this, SHADOW_CHANNEL_ID)
            } else {
                @Suppress("DEPRECATION")
                Notification.Builder(this)
            }
            val notif = builder
                .setContentTitle(personaName)
                .setContentText(line)
                .setStyle(Notification.BigTextStyle().bigText(line))
                .setSmallIcon(R.drawable.ic_stat_maddie)
                .setContentIntent(openIntent())
                .setAutoCancel(true)
                .build()
            val nm = getSystemService(NotificationManager::class.java)
            nm.notify(SHADOW_NOTIFICATION_ID + (System.currentTimeMillis() % 1000).toInt(), notif)
        } catch (e: Exception) {
            Log.w(TAG, "shadow notification failed: ${e.message}")
        }
    }

    private fun startForegroundCompat() {
        val hideIntent = PendingIntent.getService(
            this, 1,
            Intent(this, FloatingPetService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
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
            .setContentIntent(openIntent())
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

    private fun normalPetDrawable(): Int {
        val cfg = readShadowConfig()
        return if (cfg.persona == "raven") R.drawable.pet_floating_raven else R.drawable.pet_floating
    }

    private fun sulkyPetDrawable(): Int {
        val cfg = readShadowConfig()
        return if (cfg.persona == "raven") R.drawable.pet_floating_raven else R.drawable.pet_floating_sulky
    }

    private fun refreshIconFromConfig() {
        val cfg = readShadowConfig()
        val pet = petImage ?: return
        if (cfg.persona == "raven" && pet.tag != "sulky") {
            pet.setImageResource(R.drawable.pet_floating_raven)
        } else if (pet.tag != "sulky") {
            pet.setImageResource(R.drawable.pet_floating)
        }
    }

    private fun showBubbleLine(line: String, sulky: Boolean) {
        val root = overlay ?: return
        val bubble = bubbleText ?: return
        val pet = petImage ?: return
        bubble.text = line
        bubble.visibility = View.VISIBLE
        bubble.alpha = 0f
        bubble.scaleX = 0.85f
        bubble.scaleY = 0.85f
        bubble.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(220).start()
        if (sulky) {
            pet.tag = "sulky"
            pet.setImageResource(sulkyPetDrawable())
        } else {
            pet.tag = null
            pet.setImageResource(normalPetDrawable())
        }
        root.animate().cancel()
        val baseY = root.translationY
        root.animate()
            .translationY(baseY - dp(5).toFloat())
            .setDuration(180)
            .withEndAction {
                root.animate().translationY(0f).setDuration(320).start()
            }
            .start()
        bubbleHideRunnable?.let { handler.removeCallbacks(it) }
        val hide = Runnable {
            bubble.animate().alpha(0f).setDuration(220).withEndAction {
                bubble.visibility = View.GONE
                pet.tag = null
                pet.setImageResource(normalPetDrawable())
            }.start()
        }
        bubbleHideRunnable = hide
        handler.postDelayed(hide, 6500L)
    }

    private fun toggleAmbient() {
        val playing = ambientPlayer?.isPlaying == true
        if (playing) {
            stopAmbient()
            showBubbleLine("Chup ho gayi. Phir bulao.", false)
            return
        }
        try {
            val mp = MediaPlayer.create(this, R.raw.ambient_loop) ?: return
            mp.isLooping = true
            mp.setVolume(0.42f, 0.42f)
            mp.start()
            ambientPlayer = mp
            showBubbleLine("Shh... bas saans lo. Main paas hoon.", false)
        } catch (e: Exception) {
            Log.w(TAG, "ambient failed: ${e.message}")
        }
    }

    private fun stopAmbient() {
        try {
            ambientPlayer?.let { if (it.isPlaying) it.stop(); it.release() }
        } catch (_: Exception) { }
        ambientPlayer = null
    }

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

        val root = LinearLayout(this)
        root.orientation = LinearLayout.VERTICAL
        root.gravity = Gravity.CENTER_HORIZONTAL

        val bubble = TextView(this)
        bubble.visibility = View.GONE
        bubble.setTextColor(Color.parseColor("#3C2A54"))
        bubble.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f)
        bubble.setTypeface(Typeface.DEFAULT_BOLD)
        bubble.maxWidth = dp(185)
        bubble.setBackgroundResource(R.drawable.bg_floating_bubble)
        bubble.elevation = dp(10).toFloat()
        bubble.setPadding(dp(9), dp(5), dp(9), dp(5))
        val bParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        )
        bParams.bottomMargin = dp(3)
        root.addView(bubble, bParams)

        val container = FrameLayout(this)
        container.setBackgroundResource(R.drawable.bg_floating_pet)
        container.elevation = dp(8).toFloat()
        container.contentDescription = getString(R.string.app_name)
        val cParams = LinearLayout.LayoutParams(size, size)
        root.addView(container, cParams)

        val pet = ImageView(this)
        pet.layoutParams = FrameLayout.LayoutParams(size, size)
        pet.setImageResource(normalPetDrawable())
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

        root.setOnTouchListener(object : View.OnTouchListener {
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
                        val held = System.currentTimeMillis() - downTime
                        if (!moved && held < 500) {
                            container.animate()
                                .scaleX(0.88f).scaleY(0.88f).setDuration(90)
                                .withEndAction {
                                    container.scaleX = 1f
                                    container.scaleY = 1f
                                    openApp()
                                }
                                .start()
                        } else if (!moved && held >= 500) {
                            // Long-press: toggle soft ambient hum / breathing loop.
                            toggleAmbient()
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
            wm.addView(root, p)
            overlay = root
            petImage = pet
            bubbleText = bubble
            params = p
        } catch (e: Exception) {
            Log.e(TAG, "addView overlay failed: ${e.message}")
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
        bubbleHideRunnable?.let { handler.removeCallbacks(it) }
        bubbleHideRunnable = null
        overlay?.let { view ->
            try { windowManager?.removeView(view) } catch (_: Exception) { }
        }
        overlay = null
        petImage = null
        bubbleText = null
        params = null
    }

    override fun onDestroy() {
        isRunning = false
        handler.removeCallbacksAndMessages(null)
        hideOverlay()
        stopAmbient()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
