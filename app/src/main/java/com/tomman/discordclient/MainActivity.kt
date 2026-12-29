package com.tomman.discordclient

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.media.AudioManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.animation.AlphaAnimation
import android.view.animation.Animation
import android.webkit.*
import android.widget.*
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private val discordUrl = "https://discord.com/app"
    private val maxTabs = 5
    private val webViews = arrayOfNulls<WebView>(maxTabs)
    private var activeTab = 0
    private val io = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())

    private var injectedJsCode: String = ""
    private var contentJsCode: String = ""

    private val micPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { _ ->
            webViews[activeTab]?.reload()
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        findViewById<View?>(R.id.keyInput)?.visibility = View.GONE
        findViewById<View?>(R.id.btnVerifyKey)?.visibility = View.GONE
        findViewById<View?>(R.id.btnOwnerPanel)?.visibility = View.GONE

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
            }
        }

        setupAudio()
        if (!hasMic()) micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)

        findViewById<View?>(R.id.tabStrip)?.visibility = View.VISIBLE
        findViewById<View?>(R.id.vcBar)?.visibility = View.VISIBLE

        setupTabButtons()
        setupVcButtons()
        showWelcomeAndStart()
    }

    private fun showWelcomeAndStart() {
        val welcome = findViewById<View?>(R.id.welcomeOverlay)
        val titleView = findViewById<TextView?>(R.id.welcomeTitle)
        val subView = findViewById<TextView?>(R.id.welcomeSub)

        titleView?.text = "Welcome to TMG Discord"
        subView?.text = "Developed by Rapper"

        if (welcome != null) {
            welcome.visibility = View.VISIBLE
            welcome.alpha = 1f
            val fadeIn = AlphaAnimation(0f, 1f).apply {
                duration = 650
                fillAfter = true
            }
            titleView?.startAnimation(fadeIn)

            mainHandler.postDelayed({
                val fadeOut = AlphaAnimation(1f, 0f).apply {
                    duration = 450
                    setAnimationListener(object : Animation.AnimationListener {
                        override fun onAnimationStart(animation: Animation?) {}
                        override fun onAnimationRepeat(animation: Animation?) {}
                        override fun onAnimationEnd(animation: Animation?) {
                            welcome.visibility = View.GONE
                        }
                    })
                }
                welcome.startAnimation(fadeOut)
            }, 1600)
        }

        switchTab(0)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun getOrCreateTab(index: Int): WebView {
        webViews[index]?.let { return it }

        val holder = findViewById<FrameLayout>(R.id.webContainer)
        val wv = WebView(this).apply {
            setLayerType(View.LAYER_TYPE_NONE, null)
            isNestedScrollingEnabled = true
            overScrollMode = View.OVER_SCROLL_NEVER
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.setSupportMultipleWindows(false)
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.userAgentString =
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                    val host = request?.url?.host ?: return true
                    return !(host == "discord.com" || host.endsWith(".discord.com"))
                }

                override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                    super.onPageStarted(view, url, favicon)
                    if (injectedJsCode.isNotEmpty()) {
                        view?.evaluateJavascript(injectedJsCode, null)
                    }
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    applyBlackAndWhiteDiscordCss(view)
                    if (contentJsCode.isNotEmpty()) {
                        view?.evaluateJavascript(contentJsCode, null)
                    }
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
            loadUrl(discordUrl)
        }

        webViews[index] = wv
        holder.addView(wv)
        return wv
    }

    private fun setupTabButtons() {
        val ids = listOf(R.id.tab1, R.id.tab2, R.id.tab3, R.id.tab4, R.id.tab5)
        ids.forEachIndexed { idx, id ->
            findViewById<Button?>(id)?.setOnClickListener { switchTab(idx) }
        }
    }

    private fun switchTab(index: Int) {
        activeTab = index.coerceIn(0, maxTabs - 1)
        val target = getOrCreateTab(activeTab)

        for (i in 0 until maxTabs) {
            val wv = webViews[i] ?: continue
            if (i == activeTab) {
                wv.visibility = View.VISIBLE
                wv.onResume()
                wv.resumeTimers()
            } else {
                wv.onPause()
                wv.visibility = View.GONE
            }
        }
        target.requestFocus()
    }

    private fun setupVcButtons() {
        findViewById<Button?>(R.id.btnJoinAllVc)?.setOnClickListener {
            val js = "document.querySelector('[aria-label*=\"Voice\"], [aria-label*=\"Connect\"]')?.click();"
            webViews[activeTab]?.evaluateJavascript(js, null)
        }

        findViewById<Button?>(R.id.btnToggleMicAll)?.setOnClickListener {
            val js = "document.querySelector('[aria-label*=\"Mute\"]')?.click();"
            webViews[activeTab]?.evaluateJavascript(js, null)
        }
    }

    private fun applyBlackAndWhiteDiscordCss(view: WebView?) {
        val cssJs = """
            (function(){
                if (document.getElementById('tomman-bw')) return;
                const s = document.createElement('style');
                s.id = 'tomman-bw';
                s.textContent = 'html, body, #app-mount { filter: grayscale(100%) contrast(115%) !important; background: #000 !important; color: #fff !important; }';
                document.head.appendChild(s);
            })();
        """.trimIndent()
        view?.evaluateJavascript(cssJs, null)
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
        webViews[activeTab]?.onPause()
    }

    override fun onResume() {
        super.onResume()
        webViews[activeTab]?.onResume()
    }

    override fun onDestroy() {
        mainHandler.removeCallbacksAndMessages(null)
        webViews.forEachIndexed { idx, wv ->
            wv?.apply {
                stopLoading()
                removeAllViews()
                destroy()
            }
            webViews[idx] = null
        }
        io.shutdownNow()
        super.onDestroy()
    }
}
