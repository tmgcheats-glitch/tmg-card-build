package com.tomman.discordclient

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.media.AudioManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.animation.AccelerateDecelerateInterpolator
import android.view.animation.AlphaAnimation
import android.view.animation.Animation
import android.webkit.*
import android.widget.*
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

class MainActivity : AppCompatActivity() {

    private val tabUrls = arrayOf(
        "https://discord.com/app",
        "https://web.whatsapp.com"
    )
    private var webView: WebView? = null
    private var activeTab = 0
    private var jsLoaded = false
    private var injectedJsCode = ""
    private var contentJsCode = ""

    private val mainHandler = Handler(Looper.getMainLooper())

    private val micPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { _ ->
            webView?.reload()
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        setupAudio()
        if (!hasMic()) micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)

        loadAssetsOnce()
        setupWebViewOnce()

        findViewById<Button?>(R.id.tabDiscord)?.setOnClickListener { switchTab(0) }
        findViewById<Button?>(R.id.tabWhatsApp)?.setOnClickListener { switchTab(1) }

        setupVcButtons()
        playWelcomeAndOpenDiscord()
    }

    private fun loadAssetsOnce() {
        Thread {
            val inj = runCatching {
                assets.open("tmg_loud/injected.js").bufferedReader().use { it.readText() }
            }.getOrDefault("")
            val cnt = runCatching {
                assets.open("tmg_loud/content.js").bufferedReader().use { it.readText() }
            }.getOrDefault("")
            mainHandler.post {
                injectedJsCode = inj
                contentJsCode = cnt
                jsLoaded = true
                if (webView?.progress == 100) injectScripts(webView)
            }
        }.start()
    }

    private fun playWelcomeAndOpenDiscord() {
        val overlay = findViewById<View?>(R.id.welcomeOverlay)
        val title = findViewById<TextView?>(R.id.welcomeTitle)
        val sub = findViewById<TextView?>(R.id.welcomeSub)
        title?.text = "Welcome to TMG Discord"
        sub?.text = "Developed by Rapper"

        if (overlay != null) {
            overlay.visibility = View.VISIBLE
            val fadeIn = AlphaAnimation(0f, 1f).apply {
                duration = 500
                interpolator = AccelerateDecelerateInterpolator()
                fillAfter = true
            }
            title?.startAnimation(fadeIn)
            sub?.startAnimation(fadeIn)

            mainHandler.postDelayed({
                val fadeOut = AlphaAnimation(1f, 0f).apply {
                    duration = 350
                    interpolator = AccelerateDecelerateInterpolator()
                    setAnimationListener(object : Animation.AnimationListener {
                        override fun onAnimationStart(animation: Animation?) {}
                        override fun onAnimationRepeat(animation: Animation?) {}
                        override fun onAnimationEnd(animation: Animation?) {
                            overlay.visibility = View.GONE
                        }
                    })
                }
                overlay.startAnimation(fadeOut)
            }, 1300)
        }
        switchTab(0)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebViewOnce() {
        val holder = findViewById<FrameLayout>(R.id.webContainer)
        val wv = WebView(this).apply {
            setLayerType(View.LAYER_TYPE_NONE, null)
            overScrollMode = View.OVER_SCROLL_NEVER
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false

            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.setSupportMultipleWindows(false)
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.userAgentString =
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    injectScripts(view)
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest?) {
                    request ?: return
                    val audioOnly = request.resources.filter {
                        it == PermissionRequest.RESOURCE_AUDIO_CAPTURE
                    }.toTypedArray()
                    if (audioOnly.isNotEmpty() && hasMic()) request.grant(audioOnly) else request.deny()
                }
            }
        }
        holder.addView(wv)
        webView = wv
    }

    private fun injectScripts(view: WebView?) {
        if (!jsLoaded || view == null) return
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

    private fun switchTab(index: Int) {
        activeTab = index.coerceIn(0, 1)
        updateTabButtonsUi()
        webView?.apply {
            stopLoading()
            loadUrl(tabUrls[activeTab])
        }
    }

    private fun updateTabButtonsUi() {
        val dBtn = findViewById<Button?>(R.id.tabDiscord)
        val wBtn = findViewById<Button?>(R.id.tabWhatsApp)
        dBtn?.alpha = if (activeTab == 0) 1f else 0.55f
        wBtn?.alpha = if (activeTab == 1) 1f else 0.55f
    }

    private fun setupVcButtons() {
        findViewById<Button?>(R.id.btnJoinAllVc)?.setOnClickListener {
            val js = "document.querySelector('[aria-label*=\"Voice\"], [aria-label*=\"Connect\"]')?.click();"
            webView?.evaluateJavascript(js, null)
        }
        findViewById<Button?>(R.id.btnToggleMicAll)?.setOnClickListener {
            val js = "document.querySelector('[aria-label*=\"Mute\"]')?.click();"
            webView?.evaluateJavascript(js, null)
        }
    }

    private fun hasMic(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

    private fun setupAudio() {
        val am = getSystemService(AUDIO_SERVICE) as AudioManager
        am.mode = AudioManager.MODE_IN_COMMUNICATION
        am.isSpeakerphoneOn = true
    }

    override fun onPause() {
        super.onPause()
        webView?.onPause()
    }

    override fun onResume() {
        super.onResume()
        webView?.onResume()
    }

    override fun onDestroy() {
        mainHandler.removeCallbacksAndMessages(null)
        webView?.apply {
            stopLoading()
            removeAllViews()
            destroy()
        }
        webView = null
        super.onDestroy()
    }
}
