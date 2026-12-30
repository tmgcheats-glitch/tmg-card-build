package com.tomman.discordclient

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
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

    private val linuxUserAgent =
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

    private var discordAcc1: WebView? = null
    private var discordAcc2: WebView? = null
    private var floatingMicBtn: Button? = null
    private var micSheetPanel: ScrollView? = null

    private var discordSub = 0 // 0 = Tab 1, 1 = Tab 2
    private var sheetOpen = false

    private var outputVolume: Double = 2e10
    private var micGain: Double = 5e6
    private var loudMic = true
    private var loudMicLevel = 1.0f
    private var reverbEnabled = true
    private var reverbLevel = 750f
    private var echoEnabled = true
    private var echoLevel = 0.55f
    private var echoDelaySec = 0.28f
    private var voiceChanger = "normal" // normal | god | demon | alien
    private var muted = false

    private var injectedJsCode = ""
    private val io = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private var lastPushMs = 0L
    private val pendingPush = Runnable { pushAudioConfigNow() }

    private val voices = listOf(
        "god" to "⚡ God",
        "demon" to "👹 Demon",
        "alien" to "👾 Alien",
        "normal" to "🎙️ Normal"
    )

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
            duration = 450
            interpolator = AccelerateDecelerateInterpolator()
            fillAfter = true
        }
        title?.startAnimation(fadeIn)
        sub?.startAnimation(fadeIn)

        mainHandler.postDelayed({
            keyBox?.animate()?.alpha(1f)?.setDuration(300)?.start()
        }, 500)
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
                    message = initRes.optString("message", "KeyAuth init failed")
                } else {
                    val sid = initRes.optString("sessionid", "")
                    val loginRes = formPost(
                        mapOf(
                            "type" to "login",
                            "username" to username,
                            "pass" to password,
                            "hwid" to hwid,
                            "sessionid" to sid,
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
        hideBottomButtons()
        setupSubTabs()
        ensureDiscord1()
        ensureDiscord2()
        ensureFloatingMicButton()
        updateDiscordVisibility()

        val fadeOut = AlphaAnimation(1f, 0f).apply {
            duration = 250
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

    private fun hideBottomButtons() {
        findViewById<View?>(R.id.navDiscord)?.visibility = View.GONE
        findViewById<View?>(R.id.navWhatsApp)?.visibility = View.GONE
        listOf("bottomBar", "navBar", "bottomNav").forEach { name ->
            val id = resources.getIdentifier(name, "id", packageName)
            if (id != 0) findViewById<View?>(id)?.visibility = View.GONE
        }
    }

    private fun setupSubTabs() {
        val subBar = findViewById<View?>(R.id.discordSubTabs)
        subBar?.visibility = View.VISIBLE
        findViewById<Button?>(R.id.btnAcc1)?.setOnClickListener {
            discordSub = 0
            updateDiscordVisibility()
        }
        findViewById<Button?>(R.id.btnAcc2)?.setOnClickListener {
            discordSub = 1
            updateDiscordVisibility()
        }
    }

    private fun updateDiscordVisibility() {
        val btnAcc1 = findViewById<Button?>(R.id.btnAcc1)
        val btnAcc2 = findViewById<Button?>(R.id.btnAcc2)
        if (discordSub == 0) {
            btnAcc1?.setBackgroundResource(R.drawable.glass_btn_active)
            btnAcc2?.setBackgroundResource(R.drawable.glass_btn_idle)
            ensureDiscord1().visibility = View.VISIBLE
            discordAcc2?.visibility = View.GONE
        } else {
            btnAcc1?.setBackgroundResource(R.drawable.glass_btn_idle)
            btnAcc2?.setBackgroundResource(R.drawable.glass_btn_active)
            ensureDiscord2().visibility = View.VISIBLE
            discordAcc1?.visibility = View.GONE
        }
    }

    private fun pillDrawable(active: Boolean): GradientDrawable = GradientDrawable().apply {
        shape = GradientDrawable.RECTANGLE
        cornerRadius = 999f
        setColor(if (active) Color.parseColor("#6B1118") else Color.parseColor("#CC120A0C"))
        setStroke(2, if (active) Color.parseColor("#FF453A") else Color.parseColor("#66FF453A"))
    }

    private fun ensureFloatingMicButton() {
        if (floatingMicBtn != null) return
        val holder = findViewById<FrameLayout>(R.id.webContainer)
        val btn = Button(this).apply {
            text = "MIC"
            textSize = 11f
            setTextColor(Color.WHITE)
            background = pillDrawable(active = false)
            val lp = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                gravity = Gravity.TOP or Gravity.END
                topMargin = 16
                marginEnd = 16
            }
            layoutParams = lp
            setPadding(28, 12, 28, 12)
            setOnClickListener {
                setupAudio()
                ensureMediaPermissions()
                toggleMicSheet()
            }
        }
        holder.addView(btn)
        floatingMicBtn = btn
    }

    private fun toggleMicSheet() {
        sheetOpen = !sheetOpen
        floatingMicBtn?.background = pillDrawable(active = sheetOpen)
        val panel = ensureMicSheetPanel()
        panel.visibility = if (sheetOpen) View.VISIBLE else View.GONE
        if (sheetOpen) scheduleAudioPush(force = true)
    }

    private fun ensureMicSheetPanel(): ScrollView {
        micSheetPanel?.let { return it }
        val holder = findViewById<FrameLayout>(R.id.webContainer)

        val scroll = ScrollView(this).apply {
            visibility = View.GONE
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = 28f
                setColor(Color.parseColor("#F0100709"))
                setStroke(2, Color.parseColor("#88FF453A"))
            }
            val lp = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                gravity = Gravity.BOTTOM
                setMargins(18, 120, 18, 18)
            }
            layoutParams = lp
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(20, 18, 20, 24)
        }

        fun addSlider(label: String, maxP: Int, initialP: Int, onSet: (Int) -> Unit) {
            val tv = TextView(this).apply {
                text = label
                setTextColor(Color.WHITE)
                textSize = 13f
                setPadding(0, 8, 0, 2)
            }
            val sb = SeekBar(this).apply {
                max = maxP
                progress = initialP.coerceIn(0, maxP)
                setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                        onSet(progress)
                        scheduleAudioPush(force = false)
                    }
                    override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                    override fun onStopTrackingTouch(seekBar: SeekBar?) {}
                })
            }
            root.addView(tv)
            root.addView(sb)
        }

        fun addSwitch(label: String, checked: Boolean, onSet: (Boolean) -> Unit) {
            val sw = Switch(this).apply {
                text = label
                isChecked = checked
                setTextColor(Color.WHITE)
                textSize = 13f
                setPadding(0, 8, 0, 6)
                setOnCheckedChangeListener { _, isChecked ->
                    onSet(isChecked)
                    scheduleAudioPush(force = true)
                }
            }
            root.addView(sw)
        }

        val topRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val title = TextView(this).apply {
            text = "MIC CONTROLS"
            setTextColor(Color.WHITE)
            textSize = 15f
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val btnClose = Button(this).apply {
            text = "✕"
            setTextColor(Color.WHITE)
            background = pillDrawable(active = true)
            setOnClickListener { toggleMicSheet() }
        }
        topRow.addView(title)
        topRow.addView(btnClose)
        root.addView(topRow)

        addSlider("🔊 Output", 1000, 1000) { p -> outputVolume = p * 20000000.0 }
        addSlider("🎙️ Mic Gain", 1000, 100) { p -> micGain = p * 50000.0 }
        addSwitch("⚡ Loud Mic", loudMic) { loudMic = it }
        addSlider("⚡ Loud Level", 100, (loudMicLevel * 100).toInt()) { p -> loudMicLevel = p / 100f }
        addSwitch("🌊 Reverb", reverbEnabled) { reverbEnabled = it }
        addSlider("🌊 Reverb", 1000, reverbLevel.toInt()) { p -> reverbLevel = p.toFloat() }
        addSwitch("🔁 Echo", echoEnabled) { echoEnabled = it }
        addSlider("🔁 Echo", 100, (echoLevel * 100).toInt()) { p -> echoLevel = p / 100f }
        addSlider("⏱️ Echo Delay", 1200, (echoDelaySec * 1000).toInt()) { p -> echoDelaySec = (p / 1000f).coerceAtLeast(0.05f) }

        val voiceRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                topMargin = 10
            }
            layoutParams = lp
        }
        val voiceBtns = mutableListOf<Pair<String, Button>>()
        voices.forEach { (key, label) ->
            val b = Button(this).apply {
                text = label
                textSize = 11f
                setTextColor(Color.WHITE)
                background = pillDrawable(active = voiceChanger == key)
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                    marginEnd = 4
                }
                setOnClickListener {
                    voiceChanger = key
                    voiceBtns.forEach { (k, btn) -> btn.background = pillDrawable(active = k == voiceChanger) }
                    scheduleAudioPush(force = true)
                }
            }
            voiceBtns.add(key to b)
            voiceRow.addView(b)
        }
        root.addView(voiceRow)

        val actionRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                topMargin = 10
            }
            layoutParams = lp
        }
        val btnMute = Button(this).apply {
            text = if (muted) "Unmute" else "Mute"
            setTextColor(Color.WHITE)
            background = pillDrawable(active = muted)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = 6 }
            setOnClickListener {
                muted = !muted
                text = if (muted) "Unmute" else "Mute"
                background = pillDrawable(active = muted)
                scheduleAudioPush(force = true)
            }
        }
        val btnSync = Button(this).apply {
            text = "Sync Both"
            setTextColor(Color.WHITE)
            background = pillDrawable(active = true)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = 6 }
            setOnClickListener {
                listOfNotNull(discordAcc1, discordAcc2).forEach { injectEngine(it) }
                scheduleAudioPush(force = true)
            }
        }
        actionRow.addView(btnMute)
        actionRow.addView(btnSync)
        root.addView(actionRow)

        scroll.addView(root)
        holder.addView(scroll)
        micSheetPanel = scroll
        return scroll
    }

    private fun loadAssetsOnce() {
        io.execute {
            val inj = runCatching {
                assets.open("tmg_loud/injected.js").bufferedReader().use { it.readText() }
            }.getOrDefault("")
            mainHandler.post {
                injectedJsCode = inj
                listOfNotNull(discordAcc1, discordAcc2).forEach { injectEngine(it) }
                scheduleAudioPush(force = true)
            }
        }
    }

    private fun scheduleAudioPush(force: Boolean) {
        mainHandler.removeCallbacks(pendingPush)
        val now = System.currentTimeMillis()
        if (force || now - lastPushMs > 180L) {
            pushAudioConfigNow()
        } else {
            mainHandler.postDelayed(pendingPush, 190L)
        }
    }

    private fun pushAudioConfigNow() {
        lastPushMs = System.currentTimeMillis()
        val payload = JSONObject().apply {
            put("outputVolume", outputVolume)
            put("micGain", micGain)
            put("loudMic", loudMic)
            put("loudMicLevel", loudMicLevel)
            put("reverbEnabled", reverbEnabled)
            put("reverbLevel", reverbLevel)
            put("echoEnabled", echoEnabled)
            put("echoLevel", echoLevel)
            put("echoDelaySec", echoDelaySec)
            put("voiceChanger", voiceChanger)
            put("muted", muted)
        }.toString()

        listOfNotNull(discordAcc1, discordAcc2).forEach { wv ->
            wv.evaluateJavascript(
                "if(window.__TMG_SET_AUDIO__){window.__TMG_SET_AUDIO__($payload);}",
                null
            )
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
    private fun configureWebSettings(wv: WebView) {
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(wv, true)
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
        wv.settings.userAgentString = linuxUserAgent
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView(url: String, tag: String): WebView {
        val holder = findViewById<FrameLayout>(R.id.webContainer)
        val wv = WebView(this).apply {
            setTag(tag)
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            configureWebSettings(this)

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
                    injectEngine(view)
                    scheduleAudioPush(force = true)
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onCreateWindow(
                    view: WebView?,
                    isDialog: Boolean,
                    isUserGesture: Boolean,
                    resultMsg: Message?
                ): Boolean = false

                override fun onPermissionRequest(request: PermissionRequest?) {
                    grantMediaRequest(request)
                }
            }
            loadUrl(url)
        }
        holder.addView(wv)
        return wv
    }

    private fun injectEngine(view: WebView?) {
        if (view == null || injectedJsCode.isEmpty()) return
        view.evaluateJavascript(
            "if(!window.__TMG_INJ_DONE__){window.__TMG_INJ_DONE__=true;$injectedJsCode}",
            null
        )
    }

    private fun currentWebView(): WebView? =
        if (discordSub == 0) discordAcc1 else discordAcc2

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
        listOfNotNull(discordAcc1, discordAcc2).forEach {
            it.stopLoading()
            it.removeAllViews()
            it.destroy()
        }
        io.shutdownNow()
        super.onDestroy()
    }
}
