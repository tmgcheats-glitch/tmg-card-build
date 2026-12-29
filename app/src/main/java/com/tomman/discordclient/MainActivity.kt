package com.tomman.discordclient

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.animation.AccelerateDecelerateInterpolator
import android.view.animation.AlphaAnimation
import android.view.animation.Animation
import android.webkit.*
import android.widget.*
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private val keyAuthApiUrl = "https://keyauth.win/api/1.3/"
    private val keyAuthName = "Saibanny323's Application"
    private val keyAuthOwnerId = "FjLydCYb6G"
    private val keyAuthSecret = "de7ef320c083f5fe6efc329bbb39c3aac0d4d221d9d05260e7b5f9cd949fd1f1"
    private val keyAuthVersion = "1.0"

    private var discordAcc1: WebView? = null
    private var discordAcc2: WebView? = null
    private var whatsappView: WebView? = null
    private var callPopupContainer: FrameLayout? = null
    private var callPopupView: WebView? = null

    private var section = 0
    private var discordSub = 0

    private var injectedJsCode = ""
    private var contentJsCode = ""
    private val io = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())

    private val mediaPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { _ ->
            currentWebView()?.reload()
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        setupAudio()
        ensureMediaPermissions()

        loadAssetsOnce()
        playWelcomeAnimation()
        setupKeyGate()
    }

    private fun ensureMediaPermissions() {
        val needed = mutableListOf(Manifest.permission.RECORD_AUDIO)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            needed.add(Manifest.permission.CAMERA)
        }
        val missing = needed.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) {
            mediaPermissionLauncher.launch(missing.toTypedArray())
        }
    }

    private fun playWelcomeAnimation() {
        val title = findViewById<TextView?>(R.id.welcomeTitle)
        val sub = findViewById<TextView?>(R.id.welcomeSub)
        val keyBox = findViewById<View?>(R.id.keyBox)

        keyBox?.alpha = 0f
        val fadeIn = AlphaAnimation(0f, 1f).apply {
            duration = 550
            interpolator = AccelerateDecelerateInterpolator()
            fillAfter = true
        }
        title?.startAnimation(fadeIn)
        sub?.startAnimation(fadeIn)

        mainHandler.postDelayed({
            keyBox?.animate()?.alpha(1f)?.setDuration(350)?.start()
        }, 600)
    }

    private fun setupKeyGate() {
        val prefs = getSharedPreferences("tmg_auth", MODE_PRIVATE)
        val etKey = findViewById<EditText>(R.id.etLicenseKey)
        val btnVerify = findViewById<Button>(R.id.btnVerifyKey)
        val tvStatus = findViewById<TextView>(R.id.tvKeyStatus)

        etKey.hint = "Enter User/Pass (e.g. 1)"
        btnVerify.text = "Login"

        val savedCred = prefs.getString("cred", "") ?: ""
        if (savedCred.isNotEmpty()) {
            etKey.setText(savedCred)
            verifyUserLogin(savedCred, savedCred, tvStatus, btnVerify, auto = true)
        }

        btnVerify.setOnClickListener {
            val cred = etKey.text.toString().trim()
            if (cred.isEmpty()) {
                tvStatus.text = "Enter User/Pass first"
                return@setOnClickListener
            }
            verifyUserLogin(cred, cred, tvStatus, btnVerify, auto = false)
        }
    }

    private fun formPost(params: Map<String, String>): JSONObject {
        val body = params.entries.joinToString("&") { (k, v) ->
            URLEncoder.encode(k, "UTF-8") + "=" + URLEncoder.encode(v, "UTF-8")
        }
        val conn = (URL(keyAuthApiUrl).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 8000
            readTimeout = 8000
            doOutput = true
            setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
        }
        OutputStreamWriter(conn.outputStream).use { it.write(body) }
        val code = conn.responseCode
        val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
            ?.bufferedReader()?.use { it.readText() }.orEmpty()
        return JSONObject(text)
    }

    @SuppressLint("HardwareIds")
    private fun verifyUserLogin(
        username: String,
        password: String,
        tvStatus: TextView,
        btnVerify: Button,
        auto: Boolean
    ) {
        btnVerify.isEnabled = false
        tvStatus.text = if (auto) "Checking user..." else "Logging in..."
        val rawId = Settings.Secure.getString(contentResolver, Settings.Secure.ANDROID_ID)
            ?: "unknown0000000000"
        val hwid = "TMG_ANDROID_${rawId}_DEVICE_LOCK_2026"

        io.execute {
            var allowed = false
            var message = "Invalid user or password"

            try {
                val initRes = formPost(
                    mapOf(
                        "type" to "init",
                        "ver" to keyAuthVersion,
                        "name" to keyAuthName,
                        "ownerid" to keyAuthOwnerId
                    )
                )
                if (!initRes.optBoolean("success", false)) {
                    message = initRes.optString("message", "KeyAuth init failed") +
                        " (len=${keyAuthOwnerId.trim().length})"
                } else {
                    val sessionId = initRes.optString("sessionid", "")
                    val loginRes = formPost(
                        mapOf(
                            "type" to "login",
                            "username" to username,
                            "pass" to password,
                            "hwid" to hwid,
                            "sessionid" to sessionId,
                            "name" to keyAuthName,
                            "ownerid" to keyAuthOwnerId
                        )
                    )
                    allowed = loginRes.optBoolean("success", false)
                    message = loginRes.optString("message", if (allowed) "OK" else "Login failed")
                }
            } catch (_: Exception) {
                message = "Network error"
            }

            mainHandler.post {
                btnVerify.isEnabled = true
                if (allowed) {
                    getSharedPreferences("tmg_auth", MODE_PRIVATE).edit().putString("cred", username).apply()
                    unlockApp()
                } else {
                    tvStatus.text = message
                }
            }
        }
    }

    private fun unlockApp() {
        val gate = findViewById<View>(R.id.keyGateOverlay)
        val main = findViewById<View>(R.id.mainAppContainer)

        main.visibility = View.VISIBLE
        setupTabsAndButtons()
        updateUiAndViews()

        val fadeOut = AlphaAnimation(1f, 0f).apply {
            duration = 300
            setAnimationListener(object : Animation.AnimationListener {
                override fun onAnimationStart(animation: Animation?) {}
                override fun onAnimationRepeat(animation: Animation?) {}
                override fun onAnimationEnd(animation: Animation?) {
                    gate.visibility = View.GONE
                }
            })
        }
        gate.startAnimation(fadeOut)
    }

    private fun loadAssetsOnce() {
        io.execute {
            val inj = runCatching {
                assets.open("tmg_loud/injected.js").bufferedReader().use { it.readText() }
            }.getOrDefault("")
            val cnt = runCatching {
                assets.open("tmg_loud/content.js").bufferedReader().use { it.readText() }
            }.getOrDefault("")
            mainHandler.post {
                injectedJsCode = inj
                contentJsCode = cnt
                listOfNotNull(discordAcc1, discordAcc2, whatsappView, callPopupView).forEach {
                    injectScripts(it)
                }
            }
        }
    }

    private fun setupTabsAndButtons() {
        findViewById<View>(R.id.navDiscord).setOnClickListener {
            section = 0
            closeCallPopup()
            updateUiAndViews()
        }
        findViewById<View>(R.id.navWhatsApp).setOnClickListener {
            section = 1
            setupAudio()
            ensureMediaPermissions()
            updateUiAndViews()
        }
        findViewById<Button>(R.id.btnAcc1).setOnClickListener {
            section = 0
            discordSub = 0
            closeCallPopup()
            updateUiAndViews()
        }
        findViewById<Button>(R.id.btnAcc2).setOnClickListener {
            section = 0
            discordSub = 1
            closeCallPopup()
            updateUiAndViews()
        }
    }

    private fun closeCallPopup() {
        val holder = findViewById<FrameLayout>(R.id.webContainer)
        callPopupView?.let { popup ->
            popup.stopLoading()
            popup.removeAllViews()
            popup.destroy()
        }
        callPopupContainer?.let { holder.removeView(it) }
        callPopupView = null
        callPopupContainer = null
    }

    private fun openCallPopup(parent: WebView, isWa: Boolean, resultMsg: Message?) {
        val holder = findViewById<FrameLayout>(R.id.webContainer)
        closeCallPopup()

        val overlay = FrameLayout(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.parseColor("#0B0D12"))
        }

        val popup = WebView(parent.context).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            configureWebSettings(this, isWa)
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(v: WebView?, u: String?) {
                    injectScripts(v)
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest?) {
                    grantMediaRequest(request)
                }

                override fun onCloseWindow(window: WebView?) {
                    closeCallPopup()
                }
            }
        }

        val closeBtn = Button(this).apply {
            text = "Close Call"
            textSize = 12f
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.parseColor("#CC1F2937"))
            val lp = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                gravity = Gravity.TOP or Gravity.END
                topMargin = 18
                marginEnd = 18
            }
            layoutParams = lp
            setOnClickListener { closeCallPopup() }
        }

        overlay.addView(popup)
        overlay.addView(closeBtn)
        holder.addView(overlay)

        callPopupContainer = overlay
        callPopupView = popup

        val transport = resultMsg?.obj as? WebView.WebViewTransport
        transport?.webView = popup
        resultMsg?.sendToTarget()
    }

    private fun updateUiAndViews() {
        val subBar = findViewById<View>(R.id.discordSubTabs)
        val navDiscord = findViewById<View>(R.id.navDiscord)
        val navWhatsApp = findViewById<View>(R.id.navWhatsApp)
        val btnAcc1 = findViewById<Button>(R.id.btnAcc1)
        val btnAcc2 = findViewById<Button>(R.id.btnAcc2)

        if (section == 0) {
            subBar.visibility = View.VISIBLE
            navDiscord.setBackgroundResource(R.drawable.glass_btn_active)
            navWhatsApp.setBackgroundResource(R.drawable.glass_btn_idle)

            if (discordSub == 0) {
                btnAcc1.setBackgroundResource(R.drawable.glass_btn_active)
                btnAcc2.setBackgroundResource(R.drawable.glass_btn_idle)
                ensureDiscord1().visibility = View.VISIBLE
                discordAcc2?.visibility = View.GONE
            } else {
                btnAcc1.setBackgroundResource(R.drawable.glass_btn_idle)
                btnAcc2.setBackgroundResource(R.drawable.glass_btn_active)
                ensureDiscord2().visibility = View.VISIBLE
                discordAcc1?.visibility = View.GONE
            }
            whatsappView?.visibility = View.GONE
        } else {
            subBar.visibility = View.GONE
            navDiscord.setBackgroundResource(R.drawable.glass_btn_idle)
            navWhatsApp.setBackgroundResource(R.drawable.glass_btn_active)

            discordAcc1?.visibility = View.GONE
            discordAcc2?.visibility = View.GONE
            ensureWhatsApp().visibility = View.VISIBLE
        }
    }

    private fun ensureDiscord1(): WebView {
        if (discordAcc1 == null) discordAcc1 = createWebView("https://discord.com/app", "d1")
        return discordAcc1!!
    }

    private fun ensureDiscord2(): WebView {
        if (discordAcc2 == null) discordAcc2 = createWebView("https://discord.com/app", "d2")
        return discordAcc2!!
    }

    private fun ensureWhatsApp(): WebView {
        if (whatsappView == null) whatsappView = createWebView("https://web.whatsapp.com", "wa")
        return whatsappView!!
    }

    private fun grantMediaRequest(request: PermissionRequest?) {
        request ?: return
        if (!hasMic()) {
            ensureMediaPermissions()
            request.deny()
            return
        }
        val allowed = request.resources.filter {
            it == PermissionRequest.RESOURCE_AUDIO_CAPTURE ||
                it == PermissionRequest.RESOURCE_VIDEO_CAPTURE
        }.toTypedArray()
        if (allowed.isNotEmpty()) request.grant(allowed) else request.deny()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebSettings(wv: WebView, isWa: Boolean) {
        wv.setLayerType(View.LAYER_TYPE_NONE, null)
        wv.overScrollMode = View.OVER_SCROLL_NEVER
        wv.settings.javaScriptEnabled = true
        wv.settings.domStorageEnabled = true
        wv.settings.databaseEnabled = true
        wv.settings.mediaPlaybackRequiresUserGesture = false
        wv.settings.setSupportMultipleWindows(true)
        wv.settings.javaScriptCanOpenWindowsAutomatically = true
        wv.settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        wv.settings.cacheMode = WebSettings.LOAD_DEFAULT
        if (isWa) {
            wv.settings.useWideViewPort = true
            wv.settings.loadWithOverviewMode = true
            wv.setInitialScale(75)
            wv.settings.userAgentString =
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        } else {
            wv.settings.useWideViewPort = false
            wv.settings.loadWithOverviewMode = false
            wv.setInitialScale(0)
            wv.settings.userAgentString =
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView(url: String, tag: String): WebView {
        val holder = findViewById<FrameLayout>(R.id.webContainer)
        val isWa = tag == "wa"
        val wv = WebView(this).apply {
            setTag(tag)
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            configureWebSettings(this, isWa)

            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                    val u = request?.url ?: return false
                    val scheme = u.scheme.orEmpty()
                    if (scheme == "tel" || scheme == "whatsapp") {
                        runCatching { startActivity(Intent(Intent.ACTION_VIEW, u)) }
                        return true
                    }
                    return false
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    injectScripts(view)
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onCreateWindow(
                    view: WebView?,
                    isDialog: Boolean,
                    isUserGesture: Boolean,
                    resultMsg: Message?
                ): Boolean {
                    val parent = view ?: return false
                    openCallPopup(parent, isWa, resultMsg)
                    return true
                }

                override fun onPermissionRequest(request: PermissionRequest?) {
                    grantMediaRequest(request)
                }
            }
            loadUrl(url)
        }
        holder.addView(wv)
        return wv
    }

    private fun injectScripts(view: WebView?) {
        if (view == null) return
        if (injectedJsCode.isNotEmpty()) {
            view.evaluateJavascript(
                "if(!window.__TMG_INJ_DONE__){window.__TMG_INJ_DONE__=true;$injectedJsCode}",
                null
            )
        }
        if (contentJsCode.isNotEmpty()) {
            view.evaluateJavascript(contentJsCode, null)
        }
    }

    private fun currentWebView(): WebView? = when {
        callPopupView != null -> callPopupView
        section == 1 -> whatsappView
        discordSub == 0 -> discordAcc1
        else -> discordAcc2
    }

    private fun hasMic(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

    private fun setupAudio() {
        val am = getSystemService(AUDIO_SERVICE) as AudioManager
        am.mode = AudioManager.MODE_IN_COMMUNICATION
        am.isSpeakerphoneOn = true
    }

    override fun onDestroy() {
        mainHandler.removeCallbacksAndMessages(null)
        closeCallPopup()
        listOfNotNull(discordAcc1, discordAcc2, whatsappView).forEach {
            it.stopLoading()
            it.removeAllViews()
            it.destroy()
        }
        io.shutdownNow()
        super.onDestroy()
    }
}
