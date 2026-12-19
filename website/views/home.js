export function renderHome() {
    return `
        <section id="top" class="hero">
            <div class="hero-text">
                <div class="pill-tag hero-animate d1">
                    <span class="pill-dot"></span>
                    Open Source • GPL-3.0 • Android
                </div>
                <h1 class="hero-animate d2">Pure listening. <br><span>Zero compromise.</span></h1>
                <p class="hero-animate d3">An independent, offline-first Android music player wrapped in Catppuccin Mocha depth—with native Media3 playback, synced lyrics, crate digging discovery, and shareable <code>.vibe</code> playlists.</p>

                <div class="hero-actions hero-animate d4">
                    <a href="https://github.com/Aradhy-arch/vibe/releases/latest/download/vibe.apk" rel="noopener" class="btn">Download APK</a>
                    <a href="https://github.com/Aradhy-arch/vibe" target="_blank" rel="noopener" class="btn btn-outline">View Source</a>
                </div>

                <div class="hero-meta hero-animate d5">
                    <span>• Zero Ads &amp; Zero Telemetry</span>
                    <span>• Offline Audio Caching</span>
                    <span>• Package: app.vibe.player</span>
                </div>
            </div>

            <div class="hero-img hero-animate d3" id="hero-img">
                <div class="phone-glow"></div>
                <div class="phone-frame" id="phone-frame">
                    <img src="screenshot.jpeg" alt="vibe Android App Screenshot" class="app-screen">
                </div>
            </div>
        </section>

        <section id="features" class="section-wrap">
            <div class="section-heading reveal">
                <span class="section-kicker">Features</span>
                <h2>Built for pure music</h2>
                <p>Every detail tuned for fast playback, privacy, and offline freedom.</p>
            </div>

            <div class="feature-grid">
                <div class="card reveal">
                    <div class="card-icon">🎵</div>
                    <h3>Native Media3 Audio Engine</h3>
                    <p>Powered by Kotlin &amp; AndroidX Media3 ExoPlayer with lock screen MediaSession controls, reliable background wake lock, and smooth queue preloading.</p>
                </div>

                <div class="card reveal">
                    <div class="card-icon">📥</div>
                    <h3>100% Offline Library</h3>
                    <p>Save tracks locally as verified audio files and artwork on your device so playlists keep playing smoothly even with zero internet.</p>
                </div>

                <div class="card reveal">
                    <div class="card-icon">✨</div>
                    <h3>Crate Digging Discovery</h3>
                    <p>Swipe through personalized picks that learn your local taste profile—no tracking servers, algorithms stay private inside local SQLite.</p>
                </div>

                <div class="card reveal">
                    <div class="card-icon">📄</div>
                    <h3>Shareable .vibe Playlists</h3>
                    <p>Export playlists as <code>.vibe</code> files, open them directly from WhatsApp or Files, or import public playlist links in one tap.</p>
                </div>

                <div class="card reveal">
                    <div class="card-icon">🎤</div>
                    <h3>Synced Lyrics &amp; Sleep Timer</h3>
                    <p>Follow live timestamped lyrics when available, jump by tapping lines, and drift off with countdown or end-of-track sleep timers.</p>
                </div>

                <div class="card reveal">
                    <div class="card-icon">☁️</div>
                    <h3>Optional Cloud Save</h3>
                    <p>Back up playlists, liked tracks, and preferences safely with Google sign-in—and auto-sync seamlessly every 2 days when signed in.</p>
                </div>
            </div>
        </section>

        <section id="about" class="band-alt">
            <div class="section-wrap">
                <div class="section-heading reveal">
                    <span class="section-kicker">About</span>
                    <h2>Pure, independent software</h2>
                    <p>Built strictly by the people, for the people—without subscriptions or clutter.</p>
                </div>

                <div class="about-grid">
                    <div class="panel reveal">
                        <h3>Why vibe exists</h3>
                        <p><strong>vibe</strong> is an open-source, offline-first Android music player crafted by <strong>Aradhy Jain</strong> under the <code>GPL-3.0-or-later</code> license.</p>
                        <p>Instead of bloated feeds, ads, or tracking SDKs, vibe keeps your playlists, offline tracks, and listening taste strictly on your phone inside local SQLite storage—paired with fast native Kotlin Media3 playback.</p>
                        <div class="stat-pills">
                            <span class="stat-pill">Zero Ads</span>
                            <span class="stat-pill">Zero Telemetry</span>
                            <span class="stat-pill">Offline-First SQLite</span>
                            <span class="stat-pill">GPL-3.0-or-later</span>
                        </div>
                    </div>

                    <div class="panel reveal">
                        <h3>Developer &amp; Links</h3>
                        <p>Made with ❤️ by <strong style="color: var(--peach);">Aradhy</strong>.</p>
                        <div class="dev-links">
                            <a class="pill-link" href="https://github.com/Aradhy-arch/vibe" target="_blank" rel="noopener">
                                <span>GitHub Repository</span>
                                <span>↗</span>
                            </a>
                            <a class="pill-link" href="mailto:aradhy.creates@gmail.com">
                                <span>aradhy.creates@gmail.com</span>
                                <span>↗</span>
                            </a>
                            <a class="pill-link" href="https://github.com/Aradhy-arch/vibe/releases/latest/download/vibe.apk" rel="noopener">
                                <span>Download Android APK</span>
                                <span>↓</span>
                            </a>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    `;
}