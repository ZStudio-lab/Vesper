package com.vesper.android

import android.app.Application
import com.vesper.android.data.VesperStore
import okhttp3.OkHttpClient
import org.conscrypt.Conscrypt
import java.security.Security
import java.util.concurrent.TimeUnit

class VesperApplication : Application() {
    lateinit var store: VesperStore
        private set

    lateinit var httpClient: OkHttpClient
        private set

    override fun onCreate() {
        super.onCreate()
        instance = this

        // Install Conscrypt so Android 6.0 (API 23) devices get modern TLS 1.3 and root CAs
        try {
            Security.insertProviderAt(Conscrypt.newProvider(), 1)
        } catch (_: Throwable) {
        }

        httpClient = OkHttpClient.Builder()
            .connectTimeout(25, TimeUnit.SECONDS)
            .readTimeout(120, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build()

        store = VesperStore(this)
    }

    companion object {
        @Volatile
        lateinit var instance: VesperApplication
            private set
    }
}
