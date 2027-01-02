import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import java.util.Properties

val localProps = Properties().apply {
    val propsFile = rootProject.file("local.properties")
    if (propsFile.exists()) {
        propsFile.inputStream().use { load(it) }
    }
}
val releaseStorePassword = localProps.getProperty("intra.store.password")
    ?: System.getenv("INTRA_STORE_PASSWORD").orEmpty()
val releaseKeyAlias = localProps.getProperty("intra.key.alias")
    ?: System.getenv("INTRA_KEY_ALIAS")
    ?: "intra_release"
val releaseKeyPassword = localProps.getProperty("intra.key.password")
    ?: System.getenv("INTRA_KEY_PASSWORD").orEmpty()
val intraFallbackIpv4 = (localProps.getProperty("intra.fallback.ipv4")
    ?: System.getenv("INTRA_FALLBACK_IPV4")
    ?: "").trim().replace("\\", "").replace("\"", "")
val hasReleaseSigning = file("intra-release.jks").exists() &&
    releaseStorePassword.isNotBlank() &&
    releaseKeyPassword.isNotBlank()

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

android {
    namespace = "com.lantaservice.intra"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.lantaservice.intra"
        minSdk = 26
        targetSdk = 36
        versionCode = 61
        versionName = "2.20.0"

        ndk {
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        buildConfigField("String", "FIXED_BASE_URL", "\"https://intra.lantaservice.com\"")
        buildConfigField("String", "DEFAULT_PORTAL_BASE_URL", "\"https://intraservice-mobile.lantaservice.ru\"")
        buildConfigField("String", "GITHUB_REPO", "\"LantaService/IntraService_Mobile\"")
        buildConfigField("String", "INTRA_FALLBACK_IPV4", "\"$intraFallbackIpv4\"")
    }

    androidResources {
        localeFilters += listOf("ru", "en")
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = file("intra-release.jks")
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.findByName("release")
            }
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

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
            excludes += "/META-INF/versions/9/OSGI-INF/MANIFEST.MF"
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

gradle.taskGraph.whenReady {
    val requestsReleaseArtifact = allTasks.any { task ->
        val name = task.name
        name.contains("assembleRelease", ignoreCase = true) ||
            name.contains("bundleRelease", ignoreCase = true) ||
            name.contains("packageRelease", ignoreCase = true)
    }
    if (requestsReleaseArtifact && !hasReleaseSigning) {
        throw GradleException(
            "Release signing credentials missing: configure intra.store.password / intra.key.password in local.properties or INTRA_STORE_PASSWORD / INTRA_KEY_PASSWORD env vars."
        )
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.18.0")
    implementation("androidx.core:core-splashscreen:1.2.0")
    implementation("androidx.activity:activity-compose:1.13.0")

    implementation("androidx.compose.ui:ui:1.11.1")
    implementation("androidx.compose.ui:ui-graphics:1.11.1")
    implementation("androidx.compose.ui:ui-tooling-preview:1.11.1")
    implementation("androidx.compose.foundation:foundation:1.11.1")
    implementation("androidx.compose.animation:animation:1.11.1")
    implementation("androidx.compose.material3:material3:1.4.0")
    implementation("androidx.compose.material:material-icons-core:1.7.8")
    implementation("androidx.compose.material:material-icons-extended:1.7.8")

    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.10.0")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.10.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.10.0")
    implementation("androidx.navigation:navigation-compose:2.9.8")

    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.11.0")

    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("com.squareup.retrofit2:retrofit:3.0.0")
    implementation("com.squareup.retrofit2:converter-kotlinx-serialization:3.0.0")
    implementation("io.coil-kt:coil-compose:2.7.0")

    implementation("androidx.camera:camera-core:1.6.1")
    implementation("androidx.camera:camera-camera2:1.6.1")
    implementation("androidx.camera:camera-lifecycle:1.6.1")
    implementation("androidx.camera:camera-view:1.6.1")

    implementation("com.google.mlkit:text-recognition:16.0.1")
    implementation("com.google.mlkit:barcode-scanning:17.3.0")
    implementation("androidx.work:work-runtime-ktx:2.10.1")

    testImplementation("junit:junit:4.13.2")
    testImplementation("com.squareup.okhttp3:mockwebserver:4.12.0")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.compose.ui:ui-test-junit4:1.11.1")
    debugImplementation("androidx.compose.ui:ui-tooling:1.11.1")
    debugImplementation("androidx.compose.ui:ui-test-manifest:1.11.1")
}
