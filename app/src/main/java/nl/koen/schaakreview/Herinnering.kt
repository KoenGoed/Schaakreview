package nl.koen.schaakreview

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/** Dagelijkse melding zolang de training van vandaag nog niet klaar is. */
class Herinnering : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        // Na opnieuw opstarten of een update zijn alarmen weg: dan alleen opnieuw inplannen.
        if (intent.action == ALARM) toon(context)
        plan(context)
    }

    companion object {
        private const val ALARM = "nl.koen.schaakreview.HERINNERING"
        private const val KANAAL = "training"

        private fun opslag(c: Context) = c.getSharedPreferences("herinnering", Context.MODE_PRIVATE)

        fun zet(c: Context, aan: Boolean, tijd: String) {
            opslag(c).edit().putBoolean("aan", aan).putString("tijd", tijd).apply()
            plan(c)
        }

        fun klaar(c: Context, dag: String) {
            opslag(c).edit().putString("klaar", dag).apply()
            c.getSystemService(NotificationManager::class.java).cancel(1)
        }

        fun plan(c: Context) {
            val alarm = c.getSystemService(AlarmManager::class.java)
            val doel = PendingIntent.getBroadcast(
                c, 1, Intent(c, Herinnering::class.java).setAction(ALARM),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            alarm.cancel(doel)
            if (!opslag(c).getBoolean("aan", false)) return
            val delen = (opslag(c).getString("tijd", null) ?: "19:00").split(":").mapNotNull { it.toIntOrNull() }
            val keer = Calendar.getInstance().apply {
                set(Calendar.HOUR_OF_DAY, delen.getOrElse(0) { 19 })
                set(Calendar.MINUTE, delen.getOrElse(1) { 0 })
                set(Calendar.SECOND, 0)
                if (timeInMillis <= System.currentTimeMillis() + 1000) add(Calendar.DAY_OF_YEAR, 1)
            }
            alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, keer.timeInMillis, doel)
        }

        private fun toon(c: Context) {
            val vandaag = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
            if (opslag(c).getString("klaar", null) == vandaag) return
            if (Build.VERSION.SDK_INT >= 33 &&
                c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
            val beheer = c.getSystemService(NotificationManager::class.java)
            beheer.createNotificationChannel(
                NotificationChannel(KANAAL, "Dagelijkse training", NotificationManager.IMPORTANCE_DEFAULT)
            )
            val open = PendingIntent.getActivity(
                c, 2, Intent(c, MainActivity::class.java).putExtra("scherm", "oefenen"),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            beheer.notify(
                1,
                Notification.Builder(c, KANAAL)
                    .setSmallIcon(R.drawable.ic_melding)
                    .setColor(0xFF66806F.toInt())
                    .setContentTitle("Je training staat klaar")
                    .setContentText("Je oefeningen van vandaag zijn nog niet af.")
                    .setContentIntent(open)
                    .setAutoCancel(true)
                    .build()
            )
        }
    }
}
