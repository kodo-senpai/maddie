package com.kodo.maddie

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.speech.RecognizerIntent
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
        private const val VOICE_REQUEST = 77
        private const val AUDIO_PERMISSION_REQUEST = 55
        private const val NOTIFICATION_REQUEST = 66
        private const val PREFS = "maddie_prefs"
        private const val KEY_FLOATING = "floating_pet"
        private var pendingVoiceStart = false
        private var pendingPermissionRequest: PermissionRequest? = null
    }

    private var pendingFloatingPermission = false
    private val prefs by lazy { getSharedPreferences(PREFS, MODE_PRIVATE) }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        applyWarmSystemBars()
        web = WebView(this)
        setContentView(web)
        web.setBackgroundColor(0xFFFFE7D1.toInt())
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.mediaPlaybackRequiresUserGesture = false
        web.settings.allowFileAccess = false
        web.settings.databaseEnabled = true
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

    private fun applyWarmSystemBars() {
        window.statusBarColor = 0xFFFFE7D1.toInt()
        window.navigationBarColor = 0xFFFFE7D1.toInt()
        var flags = window.decorView.systemUiVisibility
        flags = flags or View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            flags = flags or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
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
                    stopFloatingService()
                    return@runOnUiThread
                }
                if (!canDrawOverlay()) {
                    pendingFloatingPermission = true
                    try {
                        val intent = Intent(
                            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                            Uri.parse("package:$packageName")
                        )
                        startActivity(intent)
                    } catch (_: Exception) {
                        pendingFloatingPermission = false
                        prefs.edit().putBoolean(KEY_FLOATING, false).apply()
                        notifyFloating(false)
                    }
                } else {
                    requestNotificationPermissionIfNeeded()
                    startFloatingService(hideOverlayNow = true)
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
    }

    private fun canDrawOverlay(): Boolean {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this)
    }

    private fun notifyFloating(on: Boolean) {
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

    private fun startFloatingService(hideOverlayNow: Boolean) {
        val intent = Intent(this, FloatingPetService::class.java)
        intent.action = if (hideOverlayNow) FloatingPetService.ACTION_HIDE else FloatingPetService.ACTION_SHOW
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(intent) else startService(intent)
        } catch (_: Exception) { }
    }

    private fun stopFloatingService() {
        try {
            stopService(Intent(this, FloatingPetService::class.java))
        } catch (_: Exception) { }
    }

    override fun onStart() {
        super.onStart()
        // Keep the foreground service alive, but hide the bubble while the app is open.
        if (prefs.getBoolean(KEY_FLOATING, false) && canDrawOverlay()) {
            startFloatingService(hideOverlayNow = true)
        }
    }

    override fun onResume() {
        super.onResume()
        if (pendingFloatingPermission) {
            pendingFloatingPermission = false
            val allowed = canDrawOverlay()
            val wanted = prefs.getBoolean(KEY_FLOATING, false)
            if (allowed && wanted) {
                requestNotificationPermissionIfNeeded()
                startFloatingService(hideOverlayNow = true)
                notifyFloating(true)
            } else {
                prefs.edit().putBoolean(KEY_FLOATING, false).apply()
                notifyFloating(false)
            }
        }
    }

    override fun onStop() {
        super.onStop()
        // App went to background or was closed: show the floating pet.
        if (prefs.getBoolean(KEY_FLOATING, false) && canDrawOverlay()) {
            startFloatingService(hideOverlayNow = false)
        }
    }

    override fun onDestroy() {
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
