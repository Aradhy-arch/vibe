# NewPipeExtractor keep & warn suppression for R8 full mode
-keep class org.schabi.newpipe.** { *; }
-keep interface org.schabi.newpipe.** { *; }
-dontwarn org.schabi.newpipe.**

# Mozilla Rhino + rhino-engine (JavaScript signature cipher deciphering)
-keep class org.mozilla.javascript.* { *; }
-keep class org.mozilla.javascript.** { *; }
-keep class org.mozilla.javascript.engine.** { *; }
-keep class org.mozilla.classfile.ClassFileWriter
-dontwarn org.mozilla.javascript.JavaToJSONConverters
-dontwarn org.mozilla.javascript.tools.**
-dontwarn org.mozilla.javascript.**
-dontwarn org.mozilla.classfile.**

# JVM script / dynalink references inside rhino-engine (absent on Android bootclasspath)
-keep class javax.script.** { *; }
-dontwarn javax.script.**
-keep class jdk.dynalink.** { *; }
-dontwarn jdk.dynalink.**

# Parsing & serialization dependencies of NewPipeExtractor
-keep class com.grack.nanojson.** { *; }
-keep class org.jsoup.** { *; }
-dontwarn org.jsoup.**
-dontwarn javax.annotation.**

# Media3 & OkHttp
-keep class androidx.media3.** { *; }
-dontwarn androidx.media3.**
-keep class okhttp3.** { *; }
-dontwarn okhttp3.**

# Keep VibeAudio native module & service
-keep class app.vibe.audio.** { *; }
