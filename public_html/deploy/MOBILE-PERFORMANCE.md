# Music/mobile rendering optimization — 2026-12-03

## Current default: lightweight mobile, animated desktop

`motion-profile.js` selects `lite` at <=767px or for a coarse primary pointer. Mobile uses a single static render of the original code background; particles and identity/song-name shard/sweep renderers are not mounted. Music decoration uses only an SVG alpha mask for the network artwork. No video FX element or animated FX request is created. Black network pixels are masked out rather than showing a square backing. Static tint still follows the palette. Mobile skips the intro, cover sheen/orbit, floating console and per-line lyric blur; the real audio spectrum, cover pulse, lyric text, seeking/volume, Profile drag and Ins layout remain.

Desktop keeps the nebula and network animated FX layers. The bg-fx layer and its mobile poster were removed on 2026-12-04. Texture freshness follows the media clock rather than playback-stat counters, which can be stale for detached video. A video parked at its final frame for >350ms is sought to zero, with a 1.5s recovery cooldown; intentional pauses and ordinary playback are left alone. The code background runs at 30 fps with DPR capped at 1.5; particles use DPR <=1.25. Motion-profile changes dispose/rebuild affected decoration so resizing back to desktop restores animation.

Current tests: default `node deploy/check-mobile-performance.cjs` checks zero video allocation/requests, static code/text while real music plays, spectrum (when Web Audio exists), palette/reopen and 320/390/768px layout. With `BIO_FULL_FX=1` it checks full desktop decoder lifecycle, context loss/restoration and full→lite→full switching. `check-artwork-layers.cjs` additionally injects stale frame statistics and an end-of-loop stall; uploads must continue and the end stall must recover. `check-music-text-effects.cjs` checks 18 size/layout combinations using animated desktop text and static mobile text.

## Earlier optimization, measured at release 7500632

The measurements and smaller mobile-video transfer below document the preceding optimization, before the owner requested removing mobile animation. Those video variants are retained for recovery but are not requested by the current mobile default.

## Verified bottlenecks and changes

- `identity-shatter.js` re-shaped the Bungee Shade title on every shine repaint. Cache a white glyph atlas on text/font/layout changes, recolor its alpha mask with `source-in`, and reuse the original fragment geometry. Both identity and song-name motion keep their appearance. Phone text motion is capped at 30 paints/s; fonts and text sizes are unchanged. Defer the title fitter's ResizeObserver writes to RAF: WebKit reported a resize-observer delivery loop when fitting the newly loaded font changed the observed title height. The regression test now passes without that error on both engines.
- Cover beat values were written on both the whole music card and its grid ancestor. They now go only on cover/spectrum nodes; the FX compositor reads the shared numerical scale directly. This avoids invalidating lyrics/title/control styles with every beat. Spectrum bloom uses three grouped shadow paths, preserving white cores and transparent tips.
- Particle card masks no longer read layout across all sections on every paint: invalidate on scroll/size/class changes and sample active transitions, with a 250ms safety refresh while idle. Phone particles use 240 points at 20 fps and CSS-pixel resolution; the code backdrop uses 24 fps and CSS-pixel resolution. Identical viewport resize notifications no longer reset the code grid. Remove the changing full-screen backdrop blur on phones; the existing dark surface compositor still supplies the card backing.
- The elastic progress slider takes width from ResizeObserver rather than forcing layout every animation frame, and uses a transform for thickness. Audio time still reads the media playhead with the existing clock.
- On phones, select smaller 16 fps H.264 Baseline FX files. Total transfer is **1,155,193 bytes**, versus **1,864,128 bytes** for desktop FX, about **38% less**. Keep original source assets and desktop variants. FX backing buffer is 0.8 CSS resolution; the foreground image and white spectrum retain their own resolution. Upload only a new decoded video frame, at most one texture per browser paint. Retry initially rejected playback on ready events/the next gesture, including videos that have no metadata yet. Stop hidden video decoders and restore textures after WebGL context recovery.

## Measurement

Same local site/config and real “Đoạn Duyên Bỏ Lỡ” MP3, Chromium/Edge headless, 390×844 CSS px, DPR 3, touch/mobile emulation, **4× CPU slowdown**, nominal 6-second observation per state. RAF/API instrumentation and CPU profiling are enabled in both runs; this is a lab comparison, not a physical-phone frame-rate guarantee. Scene is vocal, with music and all three FX active.

| Music visible | Before | Optimized |
|---|---:|---:|
| Mean observed RAF interval | 91.9 ms | 23.0 ms |
| 95th percentile interval | 160.1 ms | 40.1 ms |
| Main-thread tasks over 50 ms | 71 | 2 |
| Title shard callbacks, total time | 2,308.5 ms | 246.7 ms |
| Particle callbacks, total time | 371.0 ms | 191.6 ms |

Profile-only TaskDuration decreased from 5.66s to 3.45s in the same observation. Music ScriptDuration is not directly comparable in isolation: the optimized page services many more frames during the observation.

## Verification

`node deploy/check-mobile-performance.cjs` tests cold-video autoplay rejection and gesture recovery, cached glyphs during visible title motion, render budgets, one audio element, no GIF FX requests, hidden/profile and visibility pause/resume, real WebGL context loss/restoration, and 320/390/768px overflow. Use `BIO_ENGINE=webkit` for WebKit, and `PLAYWRIGHT_MODULE`/`BIO_BROWSER` for the local browser installation.

The Windows Playwright WebKit build used here has **no AudioContext**. Its media/FX/layout lifecycle checks run, but its real audio-reactive beat check is explicitly skipped. Chromium checks the real analyser. These tests do not replace checking Safari/Chrome on physical phones or under battery-saving/thermal throttling.

Related checks: `deploy/check-music-text-effects.cjs` (18 title/font/layout cases, Space and hide/reopen), `deploy/check-artwork-layers.cjs` (alpha/theme/fades and upload budget), `deploy/check-instrumental-scene.cjs` (320–1440px Ins transitions/geometry), `deploy/check-profile-card-deck.cjs`, and the existing music-analysis/spectrum/unit tests. No playlist, lyrics, owner images, title sizes or public content need to be rewritten for this release.
