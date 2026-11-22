-keep class org.schabi.newpipe.** { *; }
-keep interface org.schabi.newpipe.** { *; }
-dontwarn org.schabi.newpipe.**

-keep class org.mozilla.javascript.** { *; }
-keep class org.mozilla.classfile.ClassFileWriter
-dontwarn org.mozilla.javascript.tools.**

-keep class androidx.media3.** { *; }
-dontwarn androidx.media3.**

-keep class okhttp3.** { *; }
-dontwarn okhttp3.**
