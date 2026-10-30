# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# react-native-reanimated
-keep class com.swmansion.reanimated.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# =====================================================================
# Security Hardening & Anti-Reverse-Engineering Rules (CampusMate)
# =====================================================================

# 1. Strip debug and verbose logging from release APK/AAB to prevent data leaks via logcat
-assumenosideeffects class android.util.Log {
    public static boolean isLoggable(java.lang.String, int);
    public static int v(...);
    public static int d(...);
    public static int i(...);
}

# 2. Obfuscate source file names and line numbers to impede static reverse engineering
-renamesourcefileattribute SourceFile
-keepattributes SourceFile,LineNumberTable

# 3. Protect security and crypto native modules
-keep class expo.modules.securestore.** { *; }
-keep class com.campusmate.** { *; }

# 4. Strip unused attributes that give away internal architecture to decompilers
-dontnote **
-dontwarn **
