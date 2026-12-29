package nl.koen.schaakreview

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.MutableContextWrapper
import android.content.pm.ApplicationInfo
import android.os.Handler
import android.os.Looper
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.ByteArrayInputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

/**
 * Het scherm van de app (WebView) staat los van de Activity.
 * Bij het draaien of opnieuw opbouwen van het venster lopen reviews daardoor gewoon door.
 */
@SuppressLint("StaticFieldLeak")
object Scherm {
    const val HOST = "appassets.androidplatform.net"
    private const val AGENT = "Schaakreview/1.0 (persoonlijke app; github.com/KoenGoed/Schaakreview)"
    private val hoofd = Handler(Looper.getMainLooper())
    private lateinit var app: Context
    private var omhulsel: MutableContextWrapper? = null
    private var web: WebView? = null
    @Volatile var activiteit: MainActivity? = null
        private set
    @Volatile var gedeeldeTekst: String? = null

    private fun opHoofd(f: () -> Unit) { hoofd.post(f) }

    /** Geeft het scherm aan deze Activity. Het tweede deel is true als het nieuw gemaakt is. */
    @SuppressLint("SetJavaScriptEnabled")
    fun koppel(a: MainActivity): Pair<WebView, Boolean> {
        app = a.applicationContext
        activiteit = a
        web?.let {
            (it.parent as? ViewGroup)?.removeView(it)
            omhulsel?.baseContext = a
            return it to false
        }
        WebView.setWebContentsDebuggingEnabled(app.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0)
        val c = MutableContextWrapper(a).also { omhulsel = it }
        val w = WebView(c)
        w.setBackgroundColor(0xFF15181B.toInt())
        w.settings.javaScriptEnabled = true
        w.settings.domStorageEnabled = true
        w.settings.allowFileAccess = false
        w.settings.allowContentAccess = false
        w.settings.textZoom = 100
        w.isVerticalScrollBarEnabled = false
        w.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        w.addJavascriptInterface(Telefoon(), "Telefoon")
        w.webViewClient = Lader()
        web = w
        return w to true
    }

    /**
     * De Activity verdwijnt. Zonder venster zet Android het rekenwerk stil, dus na wegvegen pauzeren de reviews.
     * De wachtrij is bewaard: bij het openen gaat hij verder.
     */
    fun ontkoppel(a: MainActivity) {
        if (activiteit !== a) return
        activiteit = null
        (web?.parent as? ViewGroup)?.removeView(web)
        omhulsel?.baseContext = app
        if (a.isChangingConfigurations) return
        ReviewService.pauze(app)
        sluit()
    }

    private fun sluit() {
        web?.destroy()
        web = null
        omhulsel = null
    }

    fun js(code: String) = opHoofd { web?.evaluateJavascript(code, null) }

    class Telefoon {
        /** Houdt het scherm aan zolang er een analyse loopt. */
        @JavascriptInterface
        fun wakker(aan: Boolean) = opHoofd {
            if (aan) activiteit?.window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else activiteit?.window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }

        @JavascriptInterface
        fun herinnering(aan: Boolean, tijd: String) = opHoofd {
            Herinnering.zet(app, aan, tijd)
            if (aan) activiteit?.vraagMeldingen(7)
        }

        @JavascriptInterface
        fun gedeeld(): String = (gedeeldeTekst ?: "").also { gedeeldeTekst = null }

        @JavascriptInterface
        fun klembord(): String = try {
            app.getSystemService(ClipboardManager::class.java).primaryClip
                ?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(app)?.toString() ?: ""
        } catch (e: Exception) { "" }

        @JavascriptInterface
        fun kopieer(tekst: String) = opHoofd {
            app.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Schaakreview", tekst))
        }

        @JavascriptInterface
        fun trainingKlaar(dag: String) = Herinnering.klaar(app, dag)

        /** Er loopt een review: blijf bezig, ook als de app niet in beeld is. */
        @JavascriptInterface
        fun reviews(tekst: String, deel: Int) = opHoofd {
            if (web != null) ReviewService.bezig(app, tekst, deel)
            activiteit?.vraagMeldingenEenmalig()
        }

        @JavascriptInterface
        fun reviewsKlaar(aantal: Int) = opHoofd {
            ReviewService.klaar(app, aantal, activiteit?.zichtbaar == true)
        }
    }

    private class Lader : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (request.url.host == HOST) return false
            try { app.startActivity(Intent(Intent.ACTION_VIEW, request.url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (ignored: Exception) { }
            return true
        }

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            if (request.url.host != HOST) return null
            val pad = (request.url.encodedPath ?: "/").trimStart('/')
            if (pad.startsWith("chesscom/")) return vanChessCom(pad.removePrefix("chesscom/"))
            return try {
                antwoord(200, "OK", soort(pad), app.assets.open("www/" + pad.ifEmpty { "index.html" }))
            } catch (e: Exception) {
                leeg(404, "Not Found")
            }
        }
    }

    private fun soort(pad: String) = when (pad.substringAfterLast('.')) {
        "html", "" -> "text/html"
        "js" -> "text/javascript"
        "css" -> "text/css"
        "json" -> "application/json"
        "wasm" -> "application/wasm"
        "svg" -> "image/svg+xml"
        else -> "application/octet-stream"
    }

    private fun antwoord(code: Int, reden: String, type: String, data: InputStream) = WebResourceResponse(
        type, if (type.startsWith("text/") || type == "application/json") "utf-8" else null,
        code, reden, mapOf("Cache-Control" to "no-cache"), data
    )

    private fun leeg(code: Int, reden: String) =
        antwoord(code, reden, "application/json", ByteArrayInputStream("{}".toByteArray()))

    /** Draait op een achtergrondthread van de WebView. */
    private fun vanChessCom(pad: String): WebResourceResponse {
        if (!pad.startsWith("pub/player/")) return leeg(403, "Forbidden")
        return try {
            val c = URL("https://api.chess.com/$pad").openConnection() as HttpURLConnection
            c.connectTimeout = 15000
            c.readTimeout = 30000
            c.setRequestProperty("User-Agent", AGENT)
            c.setRequestProperty("Accept", "application/json")
            val code = c.responseCode
            if (code == 200) antwoord(200, "OK", "application/json", c.inputStream)
            else { c.disconnect(); leeg(if (code in 400..599) code else 502, "Fout") }
        } catch (e: Exception) {
            leeg(503, "Geen verbinding")
        }
    }
}
