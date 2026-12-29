package nl.koen.schaakreview

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.Settings
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

/** Schil om de app: toont de schermen uit assets/www en haalt de partijen bij chess.com op. */
class MainActivity : Activity() {
    companion object {
        private const val HOST = "appassets.androidplatform.net"
        private const val START = "https://$HOST/index.html"
        private const val RELEASES_URL = "https://api.github.com/repos/KoenGoed/Schaakreview/releases/latest"
        private const val AGENT = "Schaakreview/1.0 (persoonlijke app; github.com/KoenGoed/Schaakreview)"
    }

    private lateinit var web: WebView
    private var downloadId = -1L
    @Volatile private var gedeeldeTekst: String? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WebView.setWebContentsDebuggingEnabled(applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0)
        web = WebView(this)
        web.setBackgroundColor(0xFF15181B.toInt())
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.allowFileAccess = false
        web.settings.allowContentAccess = false
        web.settings.textZoom = 100
        web.isVerticalScrollBarEnabled = false
        web.addJavascriptInterface(Telefoon(), "Telefoon")
        web.webViewClient = Lader()
        setContentView(web)
        if (savedInstanceState == null) onthoudGedeeld(intent)
        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) web.loadUrl(START + scherm(intent))

        val filter = IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE)
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(downloadKlaar, filter, Context.RECEIVER_EXPORTED)
        else registerReceiver(downloadKlaar, filter)
        zoekUpdate()
    }

    /** Een tik op de melding opent meteen het oefenscherm. */
    private fun scherm(i: Intent?) = if (i?.getStringExtra("scherm") == "oefenen") "#/oefenen" else ""

    /** Tekst die vanuit een andere app met Schaakreview is gedeeld. */
    private fun onthoudGedeeld(i: Intent?) {
        if (i?.action == Intent.ACTION_SEND) gedeeldeTekst = i.getStringExtra(Intent.EXTRA_TEXT)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        onthoudGedeeld(intent)
        if (gedeeldeTekst != null) web.evaluateJavascript("window.haalGedeeld && haalGedeeld()", null)
        else if (scherm(intent).isNotEmpty()) web.evaluateJavascript("location.hash='#/oefenen'", null)
    }

    override fun onRequestPermissionsResult(code: Int, namen: Array<out String>, uitslag: IntArray) {
        super.onRequestPermissionsResult(code, namen, uitslag)
        if (code == 7 && uitslag.isNotEmpty() && uitslag[0] != PackageManager.PERMISSION_GRANTED) {
            Herinnering.zet(this, false, "19:00")
            web.evaluateJavascript("window.meldingGeweigerd && meldingGeweigerd()", null)
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onDestroy() {
        unregisterReceiver(downloadKlaar)
        web.destroy()
        super.onDestroy()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        // De app weet zelf waar terug naartoe gaat; op het beginscherm sluit hij.
        web.evaluateJavascript("window.terugknop ? terugknop() : false") { if (it != "true") finish() }
    }

    inner class Telefoon {
        /** Houdt het scherm aan zolang er een analyse loopt. */
        @JavascriptInterface
        fun wakker(aan: Boolean) = runOnUiThread {
            if (aan) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }

        @JavascriptInterface
        fun herinnering(aan: Boolean, tijd: String) = runOnUiThread {
            Herinnering.zet(this@MainActivity, aan, tijd)
            if (aan && Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 7)
        }

        @JavascriptInterface
        fun gedeeld(): String = (gedeeldeTekst ?: "").also { gedeeldeTekst = null }

        @JavascriptInterface
        fun klembord(): String = try {
            getSystemService(ClipboardManager::class.java).primaryClip
                ?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(this@MainActivity)?.toString() ?: ""
        } catch (e: Exception) { "" }

        @JavascriptInterface
        fun kopieer(tekst: String) = runOnUiThread {
            getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Schaakreview", tekst))
        }

        @JavascriptInterface
        fun trainingKlaar(dag: String) = Herinnering.klaar(this@MainActivity, dag)
    }

    private inner class Lader : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (request.url.host == HOST) return false
            try { startActivity(Intent(Intent.ACTION_VIEW, request.url)) } catch (ignored: Exception) { }
            return true
        }

        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
            if (request.url.host != HOST) return null
            val pad = (request.url.encodedPath ?: "/").trimStart('/')
            if (pad.startsWith("chesscom/")) return vanChessCom(pad.removePrefix("chesscom/"))
            return try {
                antwoord(200, "OK", soort(pad), assets.open("www/" + pad.ifEmpty { "index.html" }))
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

    // ---------- Updates (zelfde werkwijze als de Golf-app) ----------

    private val downloadKlaar = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1) == downloadId) installeer()
        }
    }

    private fun huidigeVersie(): Long {
        val info = packageManager.getPackageInfo(packageName, 0)
        return if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else {
            @Suppress("DEPRECATION")
            info.versionCode.toLong()
        }
    }

    private fun zoekUpdate() {
        Thread {
            try {
                val c = URL(RELEASES_URL).openConnection() as HttpURLConnection
                c.connectTimeout = 8000
                c.readTimeout = 8000
                c.setRequestProperty("Accept", "application/vnd.github+json")
                if (c.responseCode != 200) return@Thread
                val json = JSONObject(c.inputStream.bufferedReader().use { it.readText() })
                val nieuwste = json.optString("tag_name").trimStart('v').toLongOrNull() ?: return@Thread
                if (nieuwste <= huidigeVersie()) return@Thread
                val bestanden = json.optJSONArray("assets") ?: return@Thread
                for (i in 0 until bestanden.length()) {
                    val b = bestanden.getJSONObject(i)
                    if (!b.optString("name").endsWith(".apk")) continue
                    val url = b.optString("browser_download_url")
                    val tekst = json.optString("body").ifBlank { "Verbeteringen" }
                    runOnUiThread { if (!isFinishing && !isDestroyed) toonUpdate(nieuwste, url, tekst) }
                    return@Thread
                }
            } catch (ignored: Exception) { }
        }.start()
    }

    private fun toonUpdate(versie: Long, url: String, tekst: String) {
        AlertDialog.Builder(this)
            .setTitle("Nieuwe versie 1.$versie")
            .setMessage(tekst)
            .setPositiveButton("Installeren") { _, _ -> download(versie, url, tekst) }
            .setNegativeButton("Later", null)
            .show()
    }

    private fun download(versie: Long, url: String, tekst: String) {
        if (!packageManager.canRequestPackageInstalls()) {
            AlertDialog.Builder(this)
                .setTitle("Eenmalige toestemming")
                .setMessage("Zet hierna 'Toestaan van deze bron' aan en ga terug naar de app.")
                .setPositiveButton("Oké") { _, _ ->
                    startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
                    toonUpdate(versie, url, tekst)
                }
                .show()
            return
        }
        val naam = "schaakreview-update.apk"
        File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), naam).delete()
        downloadId = getSystemService(DownloadManager::class.java).enqueue(
            DownloadManager.Request(Uri.parse(url))
                .setTitle("Schaakreview update")
                .setMimeType("application/vnd.android.package-archive")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
                .setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, naam)
        )
        Toast.makeText(this, "Update wordt gedownload", Toast.LENGTH_SHORT).show()
    }

    private fun installeer() {
        val uri = getSystemService(DownloadManager::class.java).getUriForDownloadedFile(downloadId)
        if (uri == null) {
            Toast.makeText(this, "Downloaden mislukt", Toast.LENGTH_LONG).show()
            return
        }
        try {
            startActivity(
                Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            )
        } catch (e: Exception) {
            Toast.makeText(this, "Installeren lukte niet: ${e.message}", Toast.LENGTH_LONG).show()
        }
    }
}
