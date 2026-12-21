import java.util.Base64

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

val zhuojiVersion = (project.findProperty("zhuojiVersion") as String?) ?: "1.0.1"
val zhuojiVersionCode = (project.findProperty("zhuojiVersionCode") as String?)?.toIntOrNull() ?: 1
val releaseKeystoreB64 = System.getenv("ANDROID_KEYSTORE_BASE64")

android {
    namespace = "cloud.aiyz.zhuoji.nativeapp"
    compileSdk = 35

    defaultConfig {
        applicationId = "cloud.aiyz.zhuoji.nativeapp"
        minSdk = 26
        targetSdk = 35
        versionCode = zhuojiVersionCode
        versionName = zhuojiVersion
    }

    signingConfigs {
        if (!releaseKeystoreB64.isNullOrBlank()) {
            create("release") {
                val ksFile = layout.buildDirectory.file("signing/zhuoji-release.jks").get().asFile
                ksFile.parentFile.mkdirs()
                ksFile.writeBytes(Base64.getDecoder().decode(releaseKeystoreB64))
                storeFile = ksFile
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD") ?: ""
                keyAlias = System.getenv("ANDROID_KEY_ALIAS") ?: "zhuoji"
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD") ?: System.getenv("ANDROID_KEYSTORE_PASSWORD") ?: ""
            }
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            if (!releaseKeystoreB64.isNullOrBlank()) signingConfig = signingConfigs.getByName("release")
        }
        if (!releaseKeystoreB64.isNullOrBlank()) {
            getByName("debug") { signingConfig = signingConfigs.getByName("release") }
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
    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("io.coil-kt:coil-compose:2.7.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}
