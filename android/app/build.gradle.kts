import java.util.Properties
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.ksp)
}

android {
    namespace = "com.chatoff.ai"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.chatoff.ai"
        minSdk = 26
        targetSdk = 35
        versionCode = 8
        versionName = "1.2.1"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        val configuredBackendUrl = (project.findProperty("chatoffBackendUrl") as? String)
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
            ?: "https://chatoff-ai-gemini-backend.onrender.com"
        buildConfigField("String", "GEMINI_BACKEND_URL", "\"$configuredBackendUrl\"")

        val configuredModel = (project.findProperty("chatoffGeminiModel") as? String)
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
            ?: "gemini-3.1-flash-lite"
        buildConfigField("String", "GEMINI_MODEL_NAME", "\"$configuredModel\"")

        val configuredLiveModel = (project.findProperty("chatoffGeminiLiveModel") as? String)
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
            ?: "gemini-2.5-flash-native-audio-preview-12-2025"
        buildConfigField("String", "GEMINI_LIVE_MODEL_NAME", "\"$configuredLiveModel\"")

        buildConfigField(
            "boolean",
            "FIREBASE_CONFIG_PRESENT",
            file("google-services.json").exists().toString()
        )
    }

    signingConfigs {
        create("release") {
            val keystoreProperties = Properties()
            val keystorePropertiesFile = rootProject.file("keystore.properties")
            require(keystorePropertiesFile.exists()) { "Missing android/keystore.properties" }
            keystorePropertiesFile.inputStream().use { keystoreProperties.load(it) }
            storeFile = file(keystoreProperties.getProperty("storeFile"))
            storePassword = keystoreProperties.getProperty("storePassword")
            keyAlias = keystoreProperties.getProperty("keyAlias")
            keyPassword = keystoreProperties.getProperty("keyPassword")
        }
    }
    buildTypes {
        debug {
            isDebuggable = true
            buildConfigField("String", "APP_CHECK_PROVIDER", "\"DEBUG\"")
        }
        release {
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            buildConfigField("String", "APP_CHECK_PROVIDER", "\"PLAY_INTEGRITY\"")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            // Configure release signing via local keystore.properties before Play Store upload.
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
        }
    }

    testOptions {
        unitTests.isIncludeAndroidResources = true
        unitTests.all {
            it.maxHeapSize = "512m"
            it.maxParallelForks = 1
            it.jvmArgs("-XX:+UseSerialGC")
            it.testLogging {
                events("passed", "skipped", "failed")
                showStandardStreams = false
                exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
            }
        }
    }
}

if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

composeCompiler {
    includeSourceInformation.set(false)
    includeTraceMarkers.set(false)
}


ksp {
    arg("room.schemaLocation", "$projectDir/schemas")
    arg("room.incremental", "true")
    arg("room.generateKotlin", "true")
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.ui)
    implementation(libs.androidx.ui.graphics)
    implementation(libs.androidx.ui.tooling.preview)
    implementation(libs.androidx.material3)
    implementation(libs.androidx.navigation.compose)

    // Firebase AI Logic (Gemini Developer API backend — Spark free tier) + App Check
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.ai)
    implementation(libs.firebase.appcheck)
    debugImplementation(libs.firebase.appcheck.debug)
    releaseImplementation(libs.firebase.appcheck.playintegrity)

    // Authoritative local SQLite database via Room
    implementation(libs.androidx.room.runtime)
    implementation(libs.androidx.room.ktx)
    ksp(libs.androidx.room.compiler)

    // Local preferences via DataStore
    implementation(libs.androidx.datastore.preferences)
    implementation(libs.kotlinx.coroutines.android)

    // Testing (includes Robolectric for real SQLite Room verification on JVM)
    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.androidx.test.core)
    testImplementation(libs.robolectric)
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.espresso.core)
    androidTestImplementation(libs.androidx.room.testing)
    androidTestImplementation(platform(libs.androidx.compose.bom))
    androidTestImplementation(libs.androidx.ui.test.junit4)
    debugImplementation(libs.androidx.ui.tooling)
    debugImplementation(libs.androidx.ui.test.manifest)
}
