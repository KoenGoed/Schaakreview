plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Elke bouw op GitHub krijgt een hoger versienummer, zodat de app updates herkent.
val buildNumber = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1

android {
    namespace = "nl.koen.schaakreview"
    compileSdk = 34

    defaultConfig {
        applicationId = "nl.koen.schaakreview"
        minSdk = 26
        targetSdk = 34
        versionCode = buildNumber
        versionName = "1.$buildNumber"
    }

    // Vaste sleutel: elke update moet met dezelfde sleutel ondertekend zijn,
    // anders weigert Android hem over de oude versie heen te installeren.
    signingConfigs {
        create("schaakreview") {
            storeFile = file("schaakreview.keystore")
            storePassword = "schaakreview"
            keyAlias = "schaakreview"
            keyPassword = "schaakreview"
        }
    }

    buildTypes {
        getByName("debug") {
            signingConfig = signingConfigs.getByName("schaakreview")
        }
        getByName("release") {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("schaakreview")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    lint { abortOnError = false }
}

