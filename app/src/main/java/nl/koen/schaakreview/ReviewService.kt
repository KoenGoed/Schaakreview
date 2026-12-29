package nl.koen.schaakreview

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

/** Houdt de app wakker zolang er reviews lopen, met de voortgang in een melding. */
class ReviewService : Service() {
    private var wakker: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // Android eist dat dit altijd eerst gebeurt, ook als de dienst meteen weer stopt.
        val melding = maak(this, intent?.getStringExtra("tekst") ?: "Bezig", intent?.getIntExtra("deel", 0) ?: 0)
        if (Build.VERSION.SDK_INT >= 34) startForeground(ID, melding, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        else startForeground(ID, melding)
        when (intent?.action) {
            STOP -> Scherm.js("window.stopReviews && stopReviews()")
            BEZIG -> {
                val slot = wakker ?: getSystemService(PowerManager::class.java)
                    .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "schaakreview:reviews")
                    .apply { setReferenceCounted(false) }.also { wakker = it }
                slot.acquire(10 * 60_000L)
            }
            else -> {
                wakker?.let { if (it.isHeld) it.release() }
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
            }
        }
        return START_NOT_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) = pauze(this)

    override fun onDestroy() {
        wakker?.let { if (it.isHeld) it.release() }
        super.onDestroy()
    }

    companion object {
        private const val ID = 2
        private const val KANAAL = "reviews"
        private const val BEZIG = "nl.koen.schaakreview.BEZIG"
        private const val KLAAR = "nl.koen.schaakreview.KLAAR"
        private const val STOP = "nl.koen.schaakreview.STOP"
        @Volatile var loopt = false
            private set

        private fun opdracht(c: Context, actie: String) = Intent(c, ReviewService::class.java).setAction(actie)

        private fun open(c: Context, scherm: String) = PendingIntent.getActivity(
            c, scherm.hashCode(), Intent(c, MainActivity::class.java).putExtra("scherm", scherm),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        private fun kanaal(c: Context) = c.getSystemService(NotificationManager::class.java).also {
            it.createNotificationChannel(NotificationChannel(KANAAL, "Reviews", NotificationManager.IMPORTANCE_LOW))
        }

        private fun maak(c: Context, tekst: String, deel: Int): Notification {
            kanaal(c)
            val stop = PendingIntent.getService(
                c, 3, opdracht(c, STOP).putExtra("tekst", "Stoppen…"),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            return Notification.Builder(c, KANAAL)
                .setSmallIcon(R.drawable.ic_melding)
                .setColor(0xFF66806F.toInt())
                .setContentTitle("Partijen reviewen")
                .setContentText(tekst)
                .setProgress(100, deel, false)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(open(c, "partijen"))
                .addAction(Notification.Action.Builder(null, "Stoppen", stop).build())
                .build()
        }

        fun bezig(c: Context, tekst: String, deel: Int) {
            try {
                c.startForegroundService(opdracht(c, BEZIG).putExtra("tekst", tekst).putExtra("deel", deel))
                if (!loopt) c.getSystemService(NotificationManager::class.java).cancel(3)
                loopt = true
            } catch (ignored: Exception) { }   // vanaf de achtergrond niet altijd toegestaan: dan loopt de review gewoon in de app
        }

        fun klaar(c: Context, aantal: Int, zichtbaar: Boolean) {
            if (loopt) try { c.startForegroundService(opdracht(c, KLAAR)) } catch (e: Exception) { c.stopService(Intent(c, ReviewService::class.java)) }
            loopt = false
            if (aantal < 1 || zichtbaar) return
            meld(c, "Reviews klaar", if (aantal == 1) "Je partij is gereviewd." else "$aantal partijen zijn gereviewd.", if (aantal == 1) "partijen" else "vastefouten")
        }

        /** De app is weggeveegd terwijl er nog partijen in de wachtrij staan. */
        fun pauze(c: Context) {
            if (!loopt) return
            loopt = false
            c.stopService(Intent(c, ReviewService::class.java))
            meld(c, "Reviews gepauzeerd", "Tik om verder te gaan.", "partijen")
        }

        private fun meld(c: Context, titel: String, tekst: String, scherm: String) {
            try {
                kanaal(c).notify(
                    3,
                    Notification.Builder(c, KANAAL)
                        .setSmallIcon(R.drawable.ic_melding)
                        .setColor(0xFF66806F.toInt())
                        .setContentTitle(titel)
                        .setContentText(tekst)
                        .setContentIntent(open(c, scherm))
                        .setAutoCancel(true)
                        .build()
                )
            } catch (ignored: SecurityException) { }
        }
    }
}
