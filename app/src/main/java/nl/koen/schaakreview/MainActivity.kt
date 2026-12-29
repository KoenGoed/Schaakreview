package nl.koen.schaakreview

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.Settings
import android.webkit.WebView
import android.widget.Toast
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/** Schil om de app: toont de schermen uit assets/www en haalt de partijen bij chess.com op. */
class MainActivity : Activity() {
    companion object {
        private const val START = "https://${Scherm.HOST}/index.html"
        private const val RELEASES_URL = "https://api.github.com/repos/KoenGoed/Schaakreview/releases/latest"
    }

    private lateinit var web: WebView
    private var downloadId = -1L

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val (view, nieuw) = Scherm.koppel(this)
        web = view
        setContentView(web)
        if (savedInstanceState == null) onthoudGedeeld(intent)
        if (nieuw) {
            if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) web.loadUrl(START + scherm(intent))
        } else if (savedInstanceState == null) naarScherm(intent)

        val filter = IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE)
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(downloadKlaar, filter, Context.RECEIVER_EXPORTED)
        else registerReceiver(downloadKlaar, filter)
        zoekUpdate()
    }

    var zichtbaar = false
        private set

    override fun onStart() { super.onStart(); zichtbaar = true }
    override fun onStop() { zichtbaar = false; super.onStop() }

    /** Een tik op een melding opent meteen het juiste scherm. */
    private fun scherm(i: Intent?) = when (val s = i?.getStringExtra("scherm")) {
        "oefenen", "partijen", "vastefouten" -> "#/$s"
        else -> ""
    }

    private fun naarScherm(i: Intent) {
        if (Scherm.gedeeldeTekst != null) Scherm.js("window.haalGedeeld && haalGedeeld()")
        else scherm(i).let { if (it.isNotEmpty()) Scherm.js("location.hash='$it'") }
    }

    /** Tekst die vanuit een andere app met Schaakreview is gedeeld. */
    private fun onthoudGedeeld(i: Intent?) {
        if (i?.action == Intent.ACTION_SEND) Scherm.gedeeldeTekst = i.getStringExtra(Intent.EXTRA_TEXT)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        onthoudGedeeld(intent)
        naarScherm(intent)
    }

    fun vraagMeldingen(code: Int) {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), code)
    }

    /** Voor de voortgang van reviews vragen we het één keer. Zonder toestemming loopt de review ook door. */
    fun vraagMeldingenEenmalig() {
        val p = getSharedPreferences("app", MODE_PRIVATE)
        if (p.getBoolean("meldingenGevraagd", false) || !zichtbaar) return
        p.edit().putBoolean("meldingenGevraagd", true).apply()
        vraagMeldingen(8)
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
        Scherm.ontkoppel(this)
        super.onDestroy()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        // De app weet zelf waar terug naartoe gaat; op het beginscherm sluit hij.
        web.evaluateJavascript("window.terugknop ? terugknop() : false") {
            // Loopt er nog een review, dan blijft de app op de achtergrond staan.
            if (it != "true") { if (ReviewService.loopt) moveTaskToBack(true) else finish() }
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
