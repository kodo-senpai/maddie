package com.kodo.maddie

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.ContactsContract
import android.provider.Settings
import android.speech.RecognizerIntent
import android.util.Log
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject

// Thin wrapper around the live PWA. All UI and updates come from the live URL.
class MainActivity : Activity() {

    private lateinit var web: WebView

    companion object {
        private const val TAG = "MaddieMain"
        private const val VOICE_REQUEST = 77
        private const val AUDIO_PERMISSION_REQUEST = 55
        private const val NOTIFICATION_REQUEST = 66
        private const val PREFS = "maddie_prefs"
        private val APP_BG = 0xFF141133.toInt()
        private const val KEY_FLOATING = "floating_pet"
        private const val KEY_SHADOW_CONFIG = "shadow_config"
        private const val CALL_REQUEST = 88
        private var pendingVoiceStart = false
        private var pendingPermissionRequest: PermissionRequest? = null
    }

    private var pendingFloatingPermission = false
    private var pendingCallQuery = ""
    private var permissionChecks = 0
    private val handler = Handler(Looper.getMainLooper())
    private val prefs by lazy { getSharedPreferences(PREFS, MODE_PRIVATE) }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        applyDarkSystemBars()
        web = WebView(this)
        setContentView(web)
        web.setBackgroundColor(APP_BG)
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null)
        web.overScrollMode = View.OVER_SCROLL_NEVER
        web.isScrollbarFadingEnabled = true
        web.alpha = 0f
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.mediaPlaybackRequiresUserGesture = false
        web.settings.allowFileAccess = false
        web.settings.databaseEnabled = true
        web.settings.setSupportZoom(false)
        web.settings.builtInZoomControls = false
        web.settings.displayZoomControls = false
        web.settings.javaScriptCanOpenWindowsAutomatically = false
        web.settings.cacheMode = android.webkit.WebSettings.LOAD_DEFAULT
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                pendingPermissionRequest = request
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(request.resources)
                } else {
                    requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), AUDIO_PERMISSION_REQUEST + 100)
                }
            }
        }
        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (web.alpha < 1f) web.animate().alpha(1f).setDuration(180).start()
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                val appHost = Uri.parse(BuildConfig.APP_URL).host
                if (uri.host == appHost) return false
                if (uri.scheme == "http" || uri.scheme == "https") {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    } catch (_: Exception) { }
                    return true
                }
                return false
            }
        }
        web.addJavascriptInterface(Bridge(), "AndroidApp")
        if (savedInstanceState == null) {
            web.loadUrl(BuildConfig.APP_URL)
        } else {
            web.restoreState(savedInstanceState)
        }
    }

    private fun applyDarkSystemBars() {
        window.statusBarColor = APP_BG
        window.navigationBarColor = APP_BG
        var flags = window.decorView.systemUiVisibility
        flags = flags and View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR.inv()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            flags = flags and View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR.inv()
        }
        window.decorView.systemUiVisibility = flags
    }

    inner class Bridge {
        @JavascriptInterface
        fun getVersionCode(): Int = BuildConfig.VERSION_CODE

        @JavascriptInterface
        fun getVersionName(): String = BuildConfig.VERSION_NAME

        @JavascriptInterface
        fun openUrl(url: String) {
            runOnUiThread {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                } catch (_: Exception) { }
            }
        }

        @JavascriptInterface
        fun isFloatingEnabled(): Boolean = prefs.getBoolean(KEY_FLOATING, false)

        @JavascriptInterface
        fun hasOverlayPermission(): Boolean = canDrawOverlay()

        @JavascriptInterface
        fun setFloatingEnabled(enabled: Boolean): Boolean {
            prefs.edit().putBoolean(KEY_FLOATING, enabled).apply()
            runOnUiThread {
                if (!enabled) {
                    pendingFloatingPermission = false
                    permissionChecks = 0
                    stopFloatingService()
                    notifyFloating(false)
                    return@runOnUiThread
                }
                if (!canDrawOverlay()) {
                    pendingFloatingPermission = true
                    permissionChecks = 0
                    try {
                        val intent = Intent(
                            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                            Uri.parse("package:$packageName")
                        )
                        startActivity(intent)
                    } catch (e: Exception) {
                        Log.w(TAG, "overlay settings failed: ${e.message}")
                        pendingFloatingPermission = false
                        prefs.edit().putBoolean(KEY_FLOATING, false).apply()
                        notifyFloating(false)
                    }
                } else {
                    pendingFloatingPermission = false
                    requestNotificationPermissionIfNeeded()
                    startFloatingService(hideOverlayNow = true)
                    notifyFloating(true)
                }
            }
            return enabled
        }

        @JavascriptInterface
        fun startVoice() {
            runOnUiThread {
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    pendingVoiceStart = true
                    requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), AUDIO_PERMISSION_REQUEST)
                } else {
                    launchVoice()
                }
            }
        }

        // User bole "call mom" / "9876543210 ko call karo" -> direct call without touching dialer.
        @JavascriptInterface
        fun makeCall(query: String) {
            val q = query.trim()
            if (q.isEmpty()) return
            runOnUiThread {
                pendingCallQuery = q
                startCallFlow(q)
            }
        }

        @JavascriptInterface
        fun getBatteryInfo(): String {
            val out = JSONObject()
            try {
                val bm = getSystemService(BATTERY_SERVICE) as? BatteryManager
                var level = bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
                var charging = false
                try {
                    val intent = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
                    if (intent != null) {
                        if (level < 0) {
                            val raw = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
                            val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
                            if (raw >= 0 && scale > 0) level = Math.round(raw * 100f / scale)
                        }
                        val status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
                        charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
                    }
                } catch (_: Exception) { }
                out.put("level", level.coerceIn(0, 100))
                out.put("charging", charging)
            } catch (_: Exception) {
                out.put("level", -1)
                out.put("charging", false)
            }
            return out.toString()
        }

        @JavascriptInterface
        fun updateShadowConfig(json: String) {
            prefs.edit().putString(KEY_SHADOW_CONFIG, json).apply()
            if (prefs.getBoolean(KEY_FLOATING, false) && FloatingPetService.isRunning) {
                runOnUiThread {
                    val intent = Intent(this@MainActivity, FloatingPetService::class.java)
                        .setAction(FloatingPetService.ACTION_UPDATE_CONFIG)
                    try { startService(intent) } catch (_: Exception) { }
                }
            }
        }
    }

    private fun looksLikeNumber(q: String): Boolean {
        val t = q.trim()
        val digits = t.count { it.isDigit() }
        return digits >= 3 && t.all { it.isDigit() || it == '+' || it == ' ' || it == '-' || it == '(' || it == ')' }
    }

    private fun startCallFlow(query: String) {
        val needed = ArrayList<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
            checkSelfPermission(Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.CALL_PHONE)
        }
        if (!looksLikeNumber(query) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
            checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.READ_CONTACTS)
        }
        if (needed.isNotEmpty()) {
            requestPermissions(needed.toTypedArray(), CALL_REQUEST)
            return
        }
        performCall(query)
    }

    private fun findContactNumber(query: String): Pair<String, String?>? {
        val q = query.trim()
        if (q.isEmpty()) return null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
            checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED
        ) return null
        var exact: Pair<String, String?>? = null
        var partial: Pair<String, String?>? = null
        try {
            val projection = arrayOf(
                ContactsContract.CommonDataKinds.Phone.NUMBER,
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME
            )
            val cursor = contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                projection,
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " LIKE ?",
                arrayOf("%$q%"),
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " COLLATE NOCASE ASC"
            )
            cursor?.use { c ->
                val numIdx = c.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                val nameIdx = c.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                while (c.moveToNext()) {
                    val number = c.getString(numIdx) ?: continue
                    val name = c.getString(nameIdx)
                    val pair = Pair(number, name)
                    if (name != null && name.equals(q, ignoreCase = true)) { exact = pair; break }
                    if (partial == null) partial = pair
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "contacts lookup failed: ${e.message}")
        }
        return exact ?: partial
    }

    private fun performCall(query: String) {
        val pair = findContactNumber(query)
        val rawNumber = pair?.first ?: query
        if (!looksLikeNumber(rawNumber)) {
            val msg = if (looksLikeNumber(query)) "Number theek nahi lag raha." else "Contact nahi mila. Naam poora bolo ya number bolo. Contacts permission bhi check karo."
            notifyCallResult(false, msg, null)
            return
        }
        val digits = rawNumber.filter { it.isDigit() || it == '+' }
        try {
            val intent = Intent(Intent.ACTION_CALL, Uri.parse("tel:" + Uri.encode(digits)))
            startActivity(intent)
            notifyCallResult(true, "Calling " + (pair?.second ?: digits), pair?.second)
        } catch (e: Exception) {
            Log.w(TAG, "call failed: ${e.message}")
            notifyCallResult(false, "Call nahi lag payi. CALL_PHONE permission allow karo.", null)
        }
    }

    private fun notifyCallResult(ok: Boolean, message: String, name: String?) {
        if (isFinishing || isDestroyed) return
        val js = "window.onCallResult && window.onCallResult(${if (ok) "true" else "false"}, ${JSONObject.quote(message)}, ${if (name != null) JSONObject.quote(name) else "null"})"
        runOnUiThread { web.evaluateJavascript(js, null) }
    }

    private fun canDrawOverlay(): Boolean {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this)
    }

    private fun notifyFloating(on: Boolean) {
        if (isFinishing || isDestroyed) return
        web.evaluateJavascript(
            "window.onFloatingChange && window.onFloatingChange(${if (on) "true" else "false"})",
            null
        )
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), NOTIFICATION_REQUEST)
        }
    }

    // Start the foreground service while the app is in foreground (allowed on Android 12+).
    // Later show/hide commands go to the already-running service via startService().
    private fun startFloatingService(hideOverlayNow: Boolean) {
        val action = if (hideOverlayNow) FloatingPetService.ACTION_HIDE else FloatingPetService.ACTION_SHOW
        val intent = Intent(this, FloatingPetService::class.java).setAction(action)
        try {
            if (FloatingPetService.isRunning) {
                startService(intent)
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent)
            } else {
                startService(intent)
            }
        } catch (e: Exception) {
            Log.w(TAG, "floating command $action failed: ${e.message}")
            if (!FloatingPetService.isRunning) {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(intent) else startService(intent)
                } catch (e2: Exception) {
                    Log.e(TAG, "floating service start failed: ${e2.message}")
                }
            }
        }
    }

    private fun stopFloatingService() {
        try {
            stopService(Intent(this, FloatingPetService::class.java))
        } catch (_: Exception) { }
    }

    private fun showFloatingIfEnabled() {
        if (prefs.getBoolean(KEY_FLOATING, false) && canDrawOverlay()) {
            startFloatingService(hideOverlayNow = false)
        }
    }

    // Called while activity is resumed/focused: if the user just came back from overlay
    // settings, wait a moment for the permission to settle, then start the service.
    private fun syncFloatingState() {
        val wanted = prefs.getBoolean(KEY_FLOATING, false)
        if (!wanted) {
            notifyFloating(false)
            return
        }
        if (canDrawOverlay()) {
            pendingFloatingPermission = false
            permissionChecks = 0
            requestNotificationPermissionIfNeeded()
            startFloatingService(hideOverlayNow = true)
            notifyFloating(true)
            return
        }
        if (pendingFloatingPermission) {
            if (permissionChecks < 3) {
                permissionChecks += 1
                handler.postDelayed({
                    if (!isFinishing && !isDestroyed) syncFloatingState()
                }, 700)
            } else {
                pendingFloatingPermission = false
                permissionChecks = 0
                prefs.edit().putBoolean(KEY_FLOATING, false).apply()
                notifyFloating(false)
            }
        } else {
            prefs.edit().putBoolean(KEY_FLOATING, false).apply()
            notifyFloating(false)
        }
    }

    override fun onStart() {
        super.onStart()
        // Keep the foreground service alive while enabled, but hide the bubble in app.
        if (prefs.getBoolean(KEY_FLOATING, false) && canDrawOverlay()) {
            startFloatingService(hideOverlayNow = true)
        }
    }

    override fun onResume() {
        super.onResume()
        syncFloatingState()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) syncFloatingState()
    }

    override fun onStop() {
        super.onStop()
        // App went to background or was closed: show the floating pet.
        showFloatingIfEnabled()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        web.destroy()
        super.onDestroy()
    }

    private fun launchVoice() {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "hi-IN")
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "hi-IN")
        intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Maddie sun rahi hai...")
        try {
            startActivityForResult(intent, VOICE_REQUEST)
        } catch (_: Exception) {
            web.evaluateJavascript("window.onNativeVoiceError && window.onNativeVoiceError('no_speech_service')", null)
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == CALL_REQUEST) {
            val callOk = Build.VERSION.SDK_INT < Build.VERSION_CODES.M ||
                checkSelfPermission(Manifest.permission.CALL_PHONE) == PackageManager.PERMISSION_GRANTED
            val contactsOk = Build.VERSION.SDK_INT < Build.VERSION_CODES.M ||
                checkSelfPermission(Manifest.permission.READ_CONTACTS) == PackageManager.PERMISSION_GRANTED
            val q = pendingCallQuery
            pendingCallQuery = ""
            if (!callOk) {
                notifyCallResult(false, "Call permission nahi mili. Settings me Phone permission allow karo.", null)
            } else if (!looksLikeNumber(q) && !contactsOk) {
                // Retry with contacts allowed only if user granted; otherwise ask for number.
                val pair = findContactNumber(q)
                if (pair != null) performCall(q) else notifyCallResult(false, "Contacts permission ke bina naam se call nahi ho sakti. Number bolo ya Contacts allow karo.", null)
            } else {
                performCall(q)
            }
            return
        }
        if (requestCode == AUDIO_PERMISSION_REQUEST + 100) {
            val req = pendingPermissionRequest
            pendingPermissionRequest = null
            if (req != null) {
                if (grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) req.grant(req.resources) else req.deny()
            }
        }
        if (requestCode == AUDIO_PERMISSION_REQUEST && pendingVoiceStart) {
            pendingVoiceStart = false
            if (grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                launchVoice()
            } else {
                web.evaluateJavascript("window.onNativeVoiceError && window.onNativeVoiceError('mic_denied')", null)
            }
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != VOICE_REQUEST) return
        if (resultCode == Activity.RESULT_OK) {
            val list = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
            val text = list?.firstOrNull() ?: ""
            if (text.isNotEmpty()) {
                web.evaluateJavascript("window.onNativeVoice && window.onNativeVoice(${JSONObject.quote(text)})", null)
            } else {
                web.evaluateJavascript("window.onNativeVoiceCancel && window.onNativeVoiceCancel()", null)
            }
        } else {
            web.evaluateJavascript("window.onNativeVoiceCancel && window.onNativeVoiceCancel()", null)
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else {
            @Suppress("DEPRECATION")
            super.onBackPressed()
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }
}
