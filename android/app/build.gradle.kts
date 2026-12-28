import java.util.Properties
import java.io.FileInputStream

plugins {
    id("com.android.application")
    id("kotlin-android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
    id("com.google.gms.google-services")
}

val keystoreProperties = Properties()
val keystorePropertiesFile = rootProject.file("key.properties")
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(FileInputStream(keystorePropertiesFile))
}

android {
    namespace = "com.akeko.app"
    compileSdk = 36
    ndkVersion = "27.2.12479018"

    compileOptions {
        // AGP 8.x requires Java 17
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
        // Enable desugaring for flutter_local_notifications
        isCoreLibraryDesugaringEnabled = true
    }

    packaging {
        jniLibs {
            useLegacyPackaging = true
        }
        // Exclude permissions from merged manifest
        resources {
            excludes += setOf(
                "**/AndroidManifest.xml"
            )
        }
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_17.toString()
    }

    defaultConfig {
        applicationId = "com.akeko.app"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        // Raise minSdk to 26 to satisfy Jitsi Meet SDK requirements
        minSdk = 26
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
        
        // Explicitly remove storage permissions from all dependencies
        manifestPlaceholders["excludeReadExternalStorage"] = "true"
        manifestPlaceholders["excludeWriteExternalStorage"] = "true"
        manifestPlaceholders["excludeReadMediaImages"] = "true"
        manifestPlaceholders["excludeReadMediaVideo"] = "true"
        manifestPlaceholders["excludeReadMediaAudio"] = "true"
    }

    flavorDimensions += "app"

    productFlavors {
        create("user") {
            dimension = "app"
            applicationId = "com.akeko.app"
            resValue("string", "app_name", "Akeko+")
        }
        create("admin") {
            dimension = "app"
            // Same applicationId as user to match Firebase google-services.json
            // Admin app will be installed on a dedicated tablet
            applicationId = "com.akeko.app"
            resValue("string", "app_name", "Akeko Admin")
        }
    }

    signingConfigs {
        if (keystorePropertiesFile.exists()) {
            create("release") {
                val alias = keystoreProperties.getProperty("keyAlias") ?: error("keyAlias not found in key.properties")
                val keyPass = keystoreProperties.getProperty("keyPassword") ?: error("keyPassword not found in key.properties")
                val storePass = keystoreProperties.getProperty("storePassword") ?: error("storePassword not found in key.properties")
                val store = keystoreProperties.getProperty("storeFile") ?: error("storeFile not found in key.properties")

                keyAlias = alias
                keyPassword = keyPass
                storePassword = storePass
                storeFile = store.let { file(it) }
            }
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
            // Enable R8 code shrinking and obfuscation for release
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            // Debug build type uses debug signing
            isMinifyEnabled = false
        }
    }
    
    // Configure manifest merger to remove storage permissions
    packagingOptions {
        resources {
            // Exclude manifest files from dependencies that declare storage permissions
            pickFirsts += setOf(
                "AndroidManifest.xml"
            )
        }
    }
}

flutter {
    source = "../.."
}

dependencies {
    // Firebase BOM for consistent versions
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    
    // Firebase App Check - debug provider only for debug builds
    // Production uses Play Integrity configured in Dart code
    debugImplementation("com.google.firebase:firebase-appcheck-debug")
    
    // Core library desugaring for flutter_local_notifications
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")

    // Android 15 Edge-to-Edge support
    implementation("androidx.activity:activity-ktx:1.9.3")
}
