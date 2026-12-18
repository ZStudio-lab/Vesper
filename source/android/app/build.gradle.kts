plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.serialization")
}

android {
    namespace = "com.vesper.android"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.vesper.android"
        minSdk = 23
        targetSdk = 35
        versionCode = 6
        versionName = "1.2.4"

        vectorDrawables {
            useSupportLibrary = true
        }
    }

    // Signing credentials are never committed. Set VESPER_KEYSTORE_PATH,
    // VESPER_KEYSTORE_PASSWORD, VESPER_KEY_ALIAS and VESPER_KEY_PASSWORD to
    // build a release signed with your own key. Without them, release builds
    // fall back to the local debug signing key for testing.
    val releaseKeystorePath = System.getenv("VESPER_KEYSTORE_PATH")?.trim().orEmpty()
    signingConfigs {
        create("release") {
            if (releaseKeystorePath.isNotEmpty()) {
                storeFile = file(releaseKeystorePath)
                storePassword = System.getenv("VESPER_KEYSTORE_PASSWORD").orEmpty()
                keyAlias = System.getenv("VESPER_KEY_ALIAS")?.ifBlank { "vesper" } ?: "vesper"
                keyPassword = System.getenv("VESPER_KEY_PASSWORD").orEmpty()
            }
        }
    }

    buildTypes {
        release {
            signingConfig = if (releaseKeystorePath.isNotEmpty()) {
                signingConfigs.getByName("release")
            } else {
                signingConfigs.getByName("debug")
            }
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
    }

    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.14"
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2024.09.03")
    implementation(composeBom)

    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-compose:1.9.2")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.6")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.6")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.6")

    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")

    implementation("androidx.browser:browser:1.8.0")
    implementation("androidx.security:security-crypto:1.1.0-alpha06")

    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.conscrypt:conscrypt-android:2.5.3")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.6.3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")

    debugImplementation("androidx.compose.ui:ui-tooling")
}
