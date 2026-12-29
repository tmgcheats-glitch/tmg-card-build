package com.tomman.discordclient

import android.Manifest
import android.animation.ValueAnimator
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
import android.view.animation.LinearInterpolator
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

    private data class AudioPreset(
        val label: String,
        val outputVolume: Long,
        val micGain: Long,
        val loudMic: Boolean,
        val loudMicLevel: Float,
        val reverbEnabled: Boolean,
        val reverbLevel: Float,
        val echoEnabled: Boolean,
        val echoLevel: Float,
        val echoDelaySec: Float,
        val voiceChanger: String
    )

    private val keyAuthApiUrl = "https://keyauth.win/api/1.3/"
    private val keyAuthName = "Saibanny323's Application"
    private val keyAuthOwnerId = "FjLydCYb6G"
    private val keyAuthSecret = "de7ef320c083f5fe6efc329bbb39c3aac0d4d221d9d05260e7b5f9cd949fd1f1"
    private val keyAuthVersion = "1.0"

    private val linuxUserAgent =
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

    private var discordAcc1: WebView? = null
    private var discordAcc2: WebView? = null
    private var micPageView: ScrollView? = null
    private var animBarView: View? = null
    private var waveAnimator: ValueAnimator? = null

    private var section = 0 // 0 = Discord Tabs, 1 = MIC Studio
    private var discordSub = 0 // 0 = Tab 1, 1 = Tab 2

    private var outputVolume: Long = 20000000000L
    private var micGain: Long = 5000000L
    private var loudMic = true
    private var loudMicLevel = 1.0f
    private var reverbEnabled = true
    private var reverbLevel = 0.75f
    private var echoEnabled = true
    private var echoLevel = 0.55f
    private var echoDelaySec = 0.28f
    private var voiceChanger = "normal"
    private var muted = false

    private var injectedJsCode = ""
    private val io = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private var lastPushMs = 0L
    private val pendingPush = Runnable { pushAudioConfigNow() }

    private val presets = listOf(
        AudioPreset("Clean Studio", 2000000000L, 1200000L, false, 0.4f, true, 0.25f, false, 0.0f, 0.18f, "normal"),
        AudioPreset("Full Max Loud", 20000000000L, 50000000L, true, 1.0f, true, 0.85f, true, 0.75f, 0.32f, "megaphone"),
        AudioPreset("Demon Lobby", 14000000000L, 12000000L, true, 0.9f, true, 0.95f, true, 0.7f, 0.42f, "demon"),
        AudioPreset("Radio Comms", 10000000000L, 6000000L, true, 0.75f, false, 0.0f, true, 0.35f, 0.12f, "radio"),
        AudioPreset("Echo Hall", 16000000000L, 8000000L, true, 0.8f, true, 1.0f, true, 0.9f, 0.65f, "cave")
    )

    private val voices = listOf(
        "normal" to "Normal",
        "deep" to "Deep",
        "chip" to "Chipmunk",
        "robot" to "Robot",
        "demon" to "Demon",
        "god" to "God",
        "alien" to "Alien",
        "radio" to "Radio",
        "megaphone" to "Megaphone",
        "cave" to "Cave",
        "ghost" to "Ghost",
        "cyber" to "Cyber",
        "underwater" to "Underwater",
        "sith" to "Sith",
        "anime" to "Anime",
        "telephone" to "Telephone",
        "helium" to "Helium"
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

    private fun hideFloatingMicButtons() {
        listOf("fabMic", "micFab", "floatingMic", "btnFloatingMic", "micOverlayBtn").forEach { name ->
            val id = resources.getIdentifier(name, "id", packageName)
            if (id != 0) findViewById<View?>(id)?.visibility = View.GONE
        }
    }

    private fun unlockApp() {
        val gate = findViewById<View>(R.id.keyGateOverlay)
        val main = findViewById<View>(R.id.mainAppContainer)

        hideFloatingMicButtons()
        main.visibility = View.VISIBLE
        setupTabsAndButtons()
        ensureDiscord1()
        ensureDiscord2()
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
            mainHandler.post {
                injectedJsCode = inj
                listOfNotNull(discordAcc1, discordAcc2).forEach { injectEngine(it) }
                scheduleAudioPush(force = true)
            }
        }
    }

    private fun setupTabsAndButtons() {
        // Remove bottom Discord button as requested; keep only MIC
        findViewById<View?>(R.id.navDiscord)?.visibility = View.GONE

        val navMic = findViewById<View>(R.id.navWhatsApp)
        if (navMic is TextView) {
            navMic.text = "MIC"
            navMic.setTextColor(Color.WHITE)
            navMic.setCompoundDrawablesWithIntrinsicBounds(0, 0, 0, 0)
            navMic.background = glassDrawable(active = false, radius = 999f)
        }
        navMic.setOnClickListener {
            section = if (section == 1) 0 else 1
            setupAudio()
            ensureMediaPermissions()
            updateUiAndViews()
        }

        findViewById<Button>(R.id.btnAcc1).setOnClickListener {
            section = 0
            discordSub = 0
            updateUiAndViews()
        }
        findViewById<Button>(R.id.btnAcc2).setOnClickListener {
            section = 0
            discordSub = 1
            updateUiAndViews()
        }
    }

    private fun updateUiAndViews() {
        val subBar = findViewById<View>(R.id.discordSubTabs)
        val navMic = findViewById<View>(R.id.navWhatsApp)
        val btnAcc1 = findViewById<Button>(R.id.btnAcc1)
        val btnAcc2 = findViewById<Button>(R.id.btnAcc2)

        hideFloatingMicButtons()

        if (section == 0) {
            subBar.visibility = View.VISIBLE
            if (navMic is TextView) navMic.background = glassDrawable(active = false, radius = 999f)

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
            micPageView?.visibility = View.GONE
            stopWaveAnimation()
        } else {
            subBar.visibility = View.GONE
            if (navMic is TextView) navMic.background = glassDrawable(active = true, radius = 999f)

            discordAcc1?.visibility = View.GONE
            discordAcc2?.visibility = View.GONE
            ensureMicPage().visibility = View.VISIBLE
            startWaveAnimation()
        }
    }

    private fun glassDrawable(active: Boolean, radius: Float = 28f): GradientDrawable =
        GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = radius
            setColor(if (active) Color.parseColor("#33FFFFFF") else Color.parseColor("#14FFFFFF"))
            setStroke(
                if (active) 3 else 2,
                if (active) Color.parseColor("#FFFFFFFF") else Color.parseColor("#55FFFFFF")
            )
        }

    private fun startWaveAnimation() {
        val bar = animBarView ?: return
        if (waveAnimator?.isRunning == true) return
        waveAnimator = ValueAnimator.ofFloat(0.18f, 1.0f, 0.35f, 0.9f, 0.18f).apply {
            duration = 2200L
            repeatCount = ValueAnimator.INFINITE
            interpolator = LinearInterpolator()
            addUpdateListener { va ->
                val v = va.animatedValue as Float
                bar.scaleX = v
                bar.alpha = 0.4f + (v * 0.6f)
            }
            start()
        }
    }

    private fun stopWaveAnimation() {
        waveAnimator?.cancel()
        waveAnimator = null
    }

    private fun ensureMicPage(): ScrollView {
        micPageView?.let { return it }
        val holder = findViewById<FrameLayout>(R.id.webContainer)

        val scroll = ScrollView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.parseColor("#080808"))
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(24, 26, 24, 64)
        }

        // Animated B/W glass header
        val headerCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = glassDrawable(active = true, radius = 32f)
            setPadding(26, 24, 26, 24)
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { bottomMargin = 20 }
            layoutParams = lp
        }
        val tvTitle = TextView(this).apply {
            text = "MIC STUDIO · B/W GLASS"
            setTextColor(Color.WHITE)
            textSize = 20f
        }
        val tvSub = TextView(this).apply {
            text = "Synced across Tab 1 & Tab 2"
            setTextColor(Color.parseColor("#CFCFCF"))
            textSize = 13f
            setPadding(0, 4, 0, 14)
        }
        val animTrack = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 8)
            setBackgroundColor(Color.parseColor("#26FFFFFF"))
        }
        val animFill = View(this).apply {
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            setBackgroundColor(Color.WHITE)
        }
        animTrack.addView(animFill)
        animBarView = animFill
        headerCard.addView(tvTitle)
        headerCard.addView(tvSub)
        headerCard.addView(animTrack)
        root.addView(headerCard)

        fun sectionLabel(txt: String) = TextView(this).apply {
            text = txt
            setTextColor(Color.WHITE)
            textSize = 16f
            setPadding(4, 14, 4, 10)
        }

        val sliderUpdaters = mutableListOf<() -> Unit>()

        fun makeGlassSlider(label: String, maxP: Int, initialP: Int, onSet: (Int, TextView, SeekBar) -> Unit): LinearLayout {
            val box = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                background = glassDrawable(active = false, radius = 26f)
                setPadding(22, 18, 22, 18)
                val lp = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply { bottomMargin = 14 }
                layoutParams = lp
            }
            val tv = TextView(this).apply {
                text = "$label: $initialP"
                setTextColor(Color.WHITE)
                textSize = 14f
            }
            val sb = SeekBar(this).apply {
                max = maxP
                progress = initialP.coerceIn(0, maxP)
                setPadding(0, 14, 0, 4)
                setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                    override fun onProgressChanged(seekBar: SeekBar?, progress: Int, fromUser: Boolean) {
                        onSet(progress, tv, this@apply)
                        scheduleAudioPush(force = false)
                    }
                    override fun onStartTrackingTouch(seekBar: SeekBar?) {}
                    override fun onStopTrackingTouch(seekBar: SeekBar?) {}
                })
            }
            sliderUpdaters.add {
                val p = when (label) {
                    "Output Volume (100,000x)" -> (outputVolume / 20000000L).toInt().coerceIn(0, maxP)
                    "Mic Gain" -> (micGain / 50000L).toInt().coerceIn(0, maxP)
                    "Loud Mic Level" -> (loudMicLevel * 100).toInt().coerceIn(0, maxP)
                    "Reverb Amount" -> (reverbLevel * 100).toInt().coerceIn(0, maxP)
                    "Echo Amount" -> (echoLevel * 100).toInt().coerceIn(0, maxP)
                    "Echo Delay (ms)" -> (echoDelaySec * 1000).toInt().coerceIn(0, maxP)
                    else -> sb.progress
                }
                sb.progress = p
                onSet(p, tv, sb)
            }
            box.addView(tv)
            box.addView(sb)
            return box
        }

        val switchUpdaters = mutableListOf<() -> Unit>()
        fun makeGlassSwitch(label: String, getter: () -> Boolean, setter: (Boolean) -> Unit): Switch {
            val sw = Switch(this).apply {
                text = label
                isChecked = getter()
                setTextColor(Color.WHITE)
                textSize = 15f
                background = glassDrawable(active = getter(), radius = 26f)
                setPadding(24, 20, 24, 20)
                val lp = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply { bottomMargin = 12 }
                layoutParams = lp
                setOnCheckedChangeListener { _, isChecked ->
                    setter(isChecked)
                    background = glassDrawable(active = isChecked, radius = 26f)
                    scheduleAudioPush(force = true)
                }
            }
            switchUpdaters.add {
                val v = getter()
                sw.isChecked = v
                sw.background = glassDrawable(active = v, radius = 26f)
            }
            return sw
        }

        // Presets section (5 presets)
        root.addView(sectionLabel("PRESETS (LOAD & SYNC BOTH TABS)"))
        val presetGrid = GridLayout(this).apply {
            columnCount = 2
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        }
        presets.forEach { preset ->
            val btn = Button(this).apply {
                text = preset.label
                setTextColor(Color.WHITE)
                textSize = 13f
                minHeight = 112
                background = glassDrawable(active = false, radius = 24f)
                layoutParams = GridLayout.LayoutParams().apply {
                    width = 0
                    columnSpec = GridLayout.spec(GridLayout.UNDEFINED, 1f)
                    setMargins(8, 8, 8, 8)
                }
                setOnClickListener {
                    outputVolume = preset.outputVolume
                    micGain = preset.micGain
                    loudMic = preset.loudMic
                    loudMicLevel = preset.loudMicLevel
                    reverbEnabled = preset.reverbEnabled
                    reverbLevel = preset.reverbLevel
                    echoEnabled = preset.echoEnabled
                    echoLevel = preset.echoLevel
                    echoDelaySec = preset.echoDelaySec
                    voiceChanger = preset.voiceChanger
                    sliderUpdaters.forEach { it() }
                    switchUpdaters.forEach { it() }
                    scheduleAudioPush(force = true)
                    Toast.makeText(this@MainActivity, "Loaded ${preset.label}", Toast.LENGTH_SHORT).show()
                }
            }
            presetGrid.addView(btn)
        }
        root.addView(presetGrid)

        // Sliders & toggles
        root.addView(sectionLabel("DSP CONTROLS"))
        root.addView(
            makeGlassSlider("Output Volume (100,000x)", 1000, 1000) { p, tv, _ ->
                outputVolume = p.toLong() * 20000000L
                tv.text = "Output Volume (100,000x): ${p * 100}%"
            }
        )
        root.addView(
            makeGlassSlider("Mic Gain", 1000, 100) { p, tv, _ ->
                micGain = p.toLong() * 50000L
                tv.text = "Mic Gain: $micGain"
            }
        )
        root.addView(makeGlassSwitch("Loud Mic Boost", { loudMic }, { loudMic = it }))
        root.addView(
            makeGlassSlider("Loud Mic Level", 100, 100) { p, tv, _ ->
                loudMicLevel = p / 100f
                tv.text = "Loud Mic Level: ${p}%"
            }
        )
        root.addView(makeGlassSwitch("Reverb (Separate)", { reverbEnabled }, { reverbEnabled = it }))
        root.addView(
            makeGlassSlider("Reverb Amount", 100, 75) { p, tv, _ ->
                reverbLevel = p / 100f
                tv.text = "Reverb Amount: ${p}%"
            }
        )
        root.addView(makeGlassSwitch("Echo (Separate)", { echoEnabled }, { echoEnabled = it }))
        root.addView(
            makeGlassSlider("Echo Amount", 100, 55) { p, tv, _ ->
                echoLevel = p / 100f
                tv.text = "Echo Amount: ${p}%"
            }
        )
        root.addView(
            makeGlassSlider("Echo Delay (ms)", 1200, 280) { p, tv, _ ->
                echoDelaySec = (p / 1000f).coerceAtLeast(0.05f)
                tv.text = "Echo Delay: ${p} ms"
            }
        )

        // Mute + Sync row
        val actionRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            val lp = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
                topMargin = 8
                bottomMargin = 14
            }
            layoutParams = lp
        }
        val btnMute = Button(this).apply {
            text = if (muted) "UNMUTE" else "MUTE"
            setTextColor(Color.WHITE)
            textSize = 14f
            minHeight = 120
            background = glassDrawable(active = muted, radius = 26f)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginEnd = 10 }
            setOnClickListener {
                muted = !muted
                text = if (muted) "UNMUTE" else "MUTE"
                background = glassDrawable(active = muted, radius = 26f)
                scheduleAudioPush(force = true)
            }
        }
        val btnSync = Button(this).apply {
            text = "SYNC BOTH TABS"
            setTextColor(Color.WHITE)
            textSize = 14f
            minHeight = 120
            background = glassDrawable(active = true, radius = 26f)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = 10 }
            setOnClickListener {
                listOfNotNull(discordAcc1, discordAcc2).forEach { injectEngine(it) }
                scheduleAudioPush(force = true)
                Toast.makeText(this@MainActivity, "Synced to Tab 1 & Tab 2", Toast.LENGTH_SHORT).show()
            }
        }
        actionRow.addView(btnMute)
        actionRow.addView(btnSync)
        root.addView(actionRow)

        // 17 Voice Changers
        root.addView(sectionLabel("VOICE CHANGERS (17)"))
        val voiceGrid = GridLayout(this).apply {
            columnCount = 2
            layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
        }
        val voiceButtons = mutableListOf<Pair<String, Button>>()
        voices.forEach { (key, title) ->
            val b = Button(this).apply {
                text = title
                setTextColor(Color.WHITE)
                textSize = 13f
                minHeight = 110
                background = glassDrawable(active = voiceChanger == key, radius = 24f)
                layoutParams = GridLayout.LayoutParams().apply {
                    width = 0
                    columnSpec = GridLayout.spec(GridLayout.UNDEFINED, 1f)
                    setMargins(8, 8, 8, 8)
                }
                setOnClickListener {
                    voiceChanger = key
                    voiceButtons.forEach { (k, btn) ->
                        btn.background = glassDrawable(active = k == voiceChanger, radius = 24f)
                    }
                    scheduleAudioPush(force = true)
                }
            }
            voiceButtons.add(key to b)
            voiceGrid.addView(b)
        }
        root.addView(voiceGrid)

        scroll.addView(root)
        holder.addView(scroll)
        micPageView = scroll
        return scroll
    }

    private fun scheduleAudioPush(force: Boolean) {
        mainHandler.removeCallbacks(pendingPush)
        val now = System.currentTimeMillis()
        if (force || now - lastPushMs > 110L) {
            pushAudioConfigNow()
        } else {
            mainHandler.postDelayed(pendingPush, 120L)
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
        stopWaveAnimation()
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
