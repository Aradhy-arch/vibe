export function renderPrivacy() {
    return `
        <section class="section-wrap privacy-page">
            <div class="privacy-topbar">
                <a href="#/" class="back-btn" data-route="home">← Back to Home</a>
                <span class="stat-pill">app.vibe.player</span>
            </div>

            <div class="section-heading">
                <span class="section-kicker">Privacy Policy</span>
                <h2>Your music stays yours</h2>
                <p>Transparent by design—no ads, no analytics SDKs, and no telemetry.</p>
            </div>

            <div class="privacy-grid">
                <div class="privacy-card">
                    <h3>1. Local Device Storage</h3>
                    <p>Your playlists, liked tracks, listening history, taste preferences, settings, and downloaded offline audio files are stored locally on your device using SQLite and private app storage.</p>
                </div>

                <div class="privacy-card">
                    <h3>2. Optional Cloud Save</h3>
                    <p>If you choose to sign in with Google in Onboarding or Settings, your playlist metadata, liked tracks, and taste profile are backed up to your private account record via Supabase so you can restore or sync across devices. Downloaded audio files stay strictly on your device.</p>
                </div>

                <div class="privacy-card">
                    <h3>3. Media &amp; Lyrics Requests</h3>
                    <p>When searching, streaming, resolving public playlist links, or loading synced lyrics, the app connects directly to public media and lyrics services (such as YouTube/NewPipe endpoints and LRCLIB) solely to fulfill playback.</p>
                </div>

                <div class="privacy-card">
                    <h3>4. Contact &amp; Open Source</h3>
                    <p>Everything in <code>app.vibe.player</code> is inspectable on <a href="https://github.com/Aradhy-arch/vibe" target="_blank" rel="noopener" style="color: var(--mauve);">GitHub</a>. Questions can be sent anytime to <a href="mailto:aradhy.creates@gmail.com" style="color: var(--mauve);">aradhy.creates@gmail.com</a>.</p>
                </div>
            </div>

            <p class="privacy-updated">Last updated: December 18, 2026</p>
        </section>
    `;
}