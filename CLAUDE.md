# Flappy Reps (Bird Project) — flappyreps.com

Flappy Bird controlled by doing push-ups, squats or planks in front of the camera.
Brand: Flappy Reps, domain flappyreps.com. Internal names/localStorage keys still say
"pushup-bird"; leave them so existing scores survive. Static app, no build step: `index.html` + `script.js` + `style.css`,
served with `python3 -m http.server 8766` (config name "pushupbird" in
`.claude/launch.json`).

- Body tracking: MediaPipe Pose (legacy `@mediapipe/pose` from jsDelivr),
  `modelComplexity: 0` (`?model=1` for the heavier model), selfie mode. The tracked
  joint pair uses whichever of the two points is visible; fallbacks (shoulders, then
  nose) are offset so the signal stays continuous. `feedTracking()` → `mapRaw()`
  stretches the joint's recent travel onto the play area: `cal.lo..cal.hi` (and the size range
  `scale`) come from `robustRange()`, the 8th..92nd percentile (`CAL_PCT`) of the last `CAL_WINDOW_MS` (4 s; 6 s with half the narrowing speed
  was slower to recover from getting into position),
  widening fast (`CAL_WIDEN`) and narrowing slowly (`CAL_NARROW`), never below `CAL_MIN_RANGE[mode]`
  (push-ups and squats 0.07, plank 0.14: with the phone on the floor close in, the user's hips travel 7-8% and shoulders 8-12%
  of the frame in a squat, so the old shared 0.14 kept the bird within ~20-75% of the screen and no
  rep ever counted as full range).
  **Fixed scale after calibration** (2026-11-18, the user's ask: full push-up = bird at the bottom, half way =
  middle, up = top): `calib.range` is the largest robust range seen while calibrating; after that the range
  only widens fast, narrows at `CAL_NARROW_LOCKED` (0.02/s) and never below `CAL_KEEP` (0.85) of it, and it
  isn't updated outside `playing` (between runs, countdown). Before, the 4 s window shrank to whatever the
  last seconds did, so shallow dips sent the bird to the bottom (user's Nov 18 clip: half way down → 0.9).
  Replayed in WebKit: depth→bird 0.00/0.22/0.59/0.78/1.00 became 0.09/0.27/0.58/0.69/1.00 per 20% band.
  Before that the height is smoothed by a One Euro filter (`euroFilter()`, `EURO_MIN_CUT` 1.5 Hz,
  `EURO_BETA` 3: still = smooth, fast = no lag), and in push-ups a shoulder pair reported visible but narrower
  than half its usual width (`PAIR_COLLAPSE`, the face covering the shoulders) counts as unseen
  (not for hips: side-view plank hips overlap naturally). A primary joint below `EDGE_Y` (0.9) of
  the frame counts as unseen too (hips leaving the picture in a squat: fall back to shoulders). All
  tuned on real footage with the bench in `marketing/test/bench/` (gitignored, see its README:
  `analyze.js` tracks frames, `sim.js` replicates the mapping for all modes offline, `mapreplay.js` /
  `e2e.js` drive the real game in WebKit), and `_debug.feedPose(landmarks)` / `_debug.resetCal()` replay recorded
  landmarks through the real game (works in WebKit, which can't run MediaPipe headless).
  (Until 2026-10-22 it kept every extreme ever seen and barely relaxed after calibration; a user's
  iPhone-on-the-floor clip showed the range at ~3%..88% of the frame while push-ups used 20%..55%,
  so the bird only crossed the middle of the screen.) The play area runs from `PLAY_TOP` to
  just above the ground). Calibration: before the first countdown the player does
  `CALIB_REPS` (2) full reps with the primary joint in view (`stepCalib()`: the bird must
  reach the top and bottom zones, shown as bands, and the robust travel must be ≥ `CAL_READY_RANGE`, 0.05: at 0.07 the user's floor-level phone reps,
  whose robust range is ~0.057, almost never calibrated; someone holding still stays under it);
  there is no timeout for camera play. Tracked joints are drawn as dots in the ready state,
  and the prompt says "MOVE BACK" while the tracker is on a fallback joint.
  The words are big and mid-screen since 2026-12-30 (the user's ask, read from the floor): "DO A FULL PUSH-UP" / GO DOWN or GO UP with arrows / "ONE MORE FULL PUSH-UP" (`calibText()`). After
  calibration the range relaxes much slower (`CAL_RELAX_LOCKED`). `resetCal()` (quit to
  menu) asks for the calibration reps again. Plank ignores the range and moves
  the bird `HOLD_GAIN` (2.0; 2.2 let tracking noise alone push a still player out of the gap) × the
  hip deviation from the locked position. Hips relative to shoulders was tried and was noisier. `?exact=1`
  restores the old 1:1 mapping. Push-ups could blend in *depth by size* (OFF since 2026-10-22, `SIZE_CUE`, `?size=1` to test: on the user's runs it only switched on once and made tracking worse) (apparent shoulder
  width, or ear distance × a per-player ratio learned when both are visible), but only if
  the calibration reps show size moving with height (|r| > 0.7, `learnSizeCue()`), at
  weight 0.35 and with the learned sign. In the stock test clip (phone on the floor in
  front) the shoulders look *smaller* at the bottom, so the old fixed "bigger = lower"
  50/50 blend cancelled the height signal and the bird barely moved.
- Orientation: the game takes the camera's shape (`fitCanvas()`: short side 720, so a laptop
  webcam gives 1280x720 and both shoulders stay in view; a phone held upright gives portrait), and
  `#game` scales up to fill the window (`--ar` set in `resize()`). Rotating mid-run (manifest
  `orientation: any`) refits the canvas in `onVideoResize()`, rescales pipes/bird, and resets the
  height range (calibration reps are not asked for again), but only when the frame's aspect really
  changes (`lastVideoShape`): phones fire `resize` without a change, and resetting on every event
  (Oct 19-22) made phone tracking jumpy. Landmarks map to the canvas with
  `camX`/`camY` through `crop` (the whole frame unless a source and the canvas disagree), never
  `x * W`. Clips are always 9:16 portrait: see the recorder's `composeClip()`. (A fixed 9:16 game
  canvas was tried on 2026-10-19 and reverted: on laptops it cropped the shoulders out.)
- Script/style tags in `index.html` carry `?v=` so phones pick up new code; bump it on
  every deploy that changes JS/CSS. Once the player has shown `REACH_MIN` of travel, pipe gaps
  are spawned inside the observed bird range (`reach`).
- Quit: the ✕ pill (top-left) or Escape calls `quitToMenu()` — discards the clip,
  resets the run and calibration, stops the camera tracks, and shows the intro with
  the attract demo. Play re-requests the camera; the Pose instance is reused.
- Three exercise modes in the `MODES` table in `script.js`: `pushup` follows the
  shoulders (landmarks 11/12), `squat` and `plank` follow the hips (23/24). All
  fall back to shoulders, then nose. `plank` is a hold mode (`hold: true`): on
  `toPlaying()` the current bird height is stored in `holdY`, every pipe gap is
  centred there, the gap narrows from `HOLD_GAP_START` to `HOLD_GAP_END` over
  `HOLD_GAP_SECS`, speed never ramps, and `score` is whole seconds held
  (`fmtScore()` appends "s"). Best keys: `pushup-bird-best:plank`. Mode is picked on the intro screen or with the
  centre pill in-game and persists in localStorage under `pushup-bird-mode`.
- Camera access needs localhost or https. The Browser pane usually has no camera;
  verify tracking in the user's real Chrome at http://localhost:8766.
- ↑ / ↓ keys move the bird without a camera (used for testing the game loop).
- `?debug=1` draws a green diagnostics readout (`drawDiag()`, not in clips): frames drawn and pose
  results per second, camera vs game size, video `resize` events and real shape flips, tracked joint
  and shoulder/hip visibility, the learned height range. For tracking problems on a real phone, ask
  for a screen recording of a run with it.
- Best score persists per mode: `pushup-bird-best` (push-ups) and
  `pushup-bird-best:squat`.
- Leaderboard is local to the browser: every finished run with score > 0 is
  appended to `pushup-bird-runs` (`{name, score, mode, ts}`, capped at 1000);
  the player name lives in `pushup-bird-name`. The overlay (🏆 pill, intro
  button, or the L key) shows the top 10 per mode plus today / 7-day / total
  reps and run count for the current name. No backend; a shared leaderboard
  would need a server or a sync service.
- Visuals: the bird is a 22x16 pixel sprite sheet defined as string maps in
  `script.js` (`MID`, `UP`, `DOWN`; `HIT` and `STRAIN` derived from `MID`) and
  baked to offscreen canvases once. Squash/stretch, a ghost trail, particles,
  "+1" popups, milestone banners, screen shake, and a hit flash live in the
  `fx` object (`onPoint`, `onHit`, `updateFx`, `drawFx`). The camera feed is
  drawn desaturated with a vignette. `drawPoseGuide()` shows the silhouette in
  the ready state until a body is detected.
- **2D / 3D look** (2026-12-29, the user's ask: "an option where I can choose 2d or 3d", sky islands picked from mock-ups).
  `#views` on the intro, saved in `pushup-bird-view`. Public since 2026-12-29 (the user's call), 2D is the
  default; `V3_PUBLIC = false` hides the choice again except after opening `?3d=1`.
  `view3d.js` (ES module, three.js 0.170 from jsDelivr, both loaded only when 3D is chosen; bump the `?v=` in
  `load3D()` when it changes) draws the game's own state and changes no rule: `renderScene()` hands over to `renderScene3D()`,
  which draws the WebGL canvas into the 2D canvas, then the camera window (lower left, 46% of the width, since 2026-12-30: the user wants to be seen in social videos), fx, HUD (`text()`/`panel()` switch to a clean
  font while `v3.clean`), so clips just work (laptop clips: the player across the full width at the bottom, a cut around the bird above). Getting into position, calibrating, duels
  and the intro stay 2D. World: 5 recycled chunks on a looping path, pooled pipes, all generated in code; ~130k triangles, ~65 draw calls,
  4.6 ms a frame on the M2 at full size. `tune3D()` steps the size/shadows down when frames are slow and undoes a step that doesn't
  help (iPhone Low Power Mode caps at 30 fps). A lost WebGL context or failed load falls back to 2D. `?q3=0..3` fixes the quality.
  Camera: beside the bird, to its right (`VIEW` in `view3d.js`; `shift` slides the picture right so the bird and gaps clear the camera window), not straight behind. The user's first squat run (Dec 29) couldn't tell up from
  down: the bird covered the pipes and far gaps shrank to mid-screen. They picked the angled camera of three mock-ups; the next
  gap glows amber/green and a light trail runs from the bird through the gaps ahead (`planTrail()` in `view3d.js`: flat = level, bends clear of boxes, ignores hoops), and `drawHeightBar()` (small, upper left since 2026-12-30, in place of the thermometer, which is 2D only) shows you (dot) against the next gap (zone); both replaced the arrows on Dec 29 (the user wanted both).  Gaps are 30% taller in 3D only (`GAP_3D`, all modes, the user's ask 2026-12-30: too small on a phone); at the top/bottom half of the extra goes outwards so reps stay real. Right-hand islands keep clear of it.
  **Player on an island** (2026-12-30, the user picked it from two clip mock-ups; upright screens only, laptops keep the window/split clip):
  in 3D the tracker also returns a person mask (`enableSegmentation`, ~+40% tracker time), `takeCutout()` copies picture + mask (joints
  drawn into the mask, it loses the back at the bottom of a push-up) and `placeMe()` in `view3d.js` shows the cut-out on a floating island lower left,
  so it's in the clips too. `cut` holds the state: `cut.fits` = head and shoulders inside the picture, decided before the run; if not (or
  slower than `CUT_SLOW_MS`, or nobody seen for 1.5 s) the camera window shows instead, with a STEP BACK hint while calibrating. `?cut=0` turns it off, `?cut=1` keeps it on however slow; `?debug=1` shows which one is on and the tracker time.
  **Push-ups in the middle** (2026-12-31, the user's ask, phones/upright only): `VIEW.mid` in `view3d.js`, on when script.js passes `mid` (mode pushup): the player's
  island in the centre, the picture moved up (`up`) so the bird passes above their head and low gaps show over the shoulder; further up, the bird covers the score.
  The camera window (slow phones) is centred too. Squats stay lower left. Bench: `marketing/3d-mockups/middle.js` (layouts side by side).
  **Picture quality** (2026-12-31, the user's ask: sharper 3D in the videos): in 3D the canvas has `res` real pixels per game unit (`setRes()`, 1.5 = 1080 wide; layout and
  speeds stay in units of 720), three.js draws at `QUAL[quality][0]` (1.5 / 1.25 / 1 / ...) and clips are saved at 1080x1920, 10 Mbps, H.264 High if the phone has it (`setClipRes()`, fixed
  per recording); 2D stays 720x1280 at 4 Mbps. `tune3D()` steps down on slow phones (countdown included), and a tracker slower than `CUT_SLOW_MS` first gets a smaller picture, only then
  loses the cut-out. The player's picture is used at the camera's size (was shrunk to 800 px), its mask smoothed and its edge recoloured from inside (no rim of the room). Leaves, feathers and flowers use
  `alphaToCoverage`: fill black before drawing the WebGL canvas, those edges are a touch see-through. Colours: `NeutralToneMapping` (ACES greyed the sky and grass). Cost on the M2 with the tracker: ~38 fps against 40-44 before; `tune3D()` leaves the large sizes only above 26 ms a frame and if a step really helps.
  Benches: `marketing/3d-mockups/quality.js` (old against new, 1080x1920). `canvas.width` is no longer in game units: divide by `res`.
  **Plank in 3D** (2026-12-31, the user's pick of mock-ups: on the small island a planking body was tiny and cut off, and videos lost viewers): set up like
  2D, the player across the whole screen at the size the camera sees them, cut out and lying on a wide island, 3D bird and pipes in front, side-on.
  `renderPlank3D()` + `lieRect()` in script.js, `renderSide()` in `view3d.js`: world first, then `clearDepth` and the player, bird and pipes with a camera where one game
  pixel is the same size up and across, so everything lands where the 2D game has it. The big right-hand islands are left off there (`trimmed()`), they'd pass in front
  of the camera. If the cut-out is off (slow phone) the room itself is the background. No height bar; laptops use the cut-out in plank too.
  Push-ups and squats must stay pixel-identical when this changes (compare old and new `view3d.js` with the same states).
  Bench: `view3d.js` (Chrome, real tracker with `CAM=` a video), `view3d_webkit.js` (Safari's engine, records a clip).
- The loop's `dt` is clamped at 0: a first frame stamped before the script ran made `flapT` negative and froze the page on load (fixed 2026-12-29).
- `window.__pushupBird._debug` has `render`, `step(dt)`, `setState`, `addPipe`
  so frames can be drawn headlessly when the tab is hidden (rAF is paused).
- Pipes are drawn in `drawPipe()` from the `PIPE_THEMES` palette named by the
  mode (`copper` for push-ups, `green` for squats). The bottom pipe ends at
  `groundTop()`. `drawGround()` tiles a baked ground strip (`GROUND_FRAC` of H)
  that scrolls with pipe speed (idle drift otherwise) over a slower bush layer;
  the bird is clamped above it and pipe gaps are spawned within the play area.
- Rep rhythm (since 2026-11-12, the user's call; `REP_RHYTHM`, `?rhythm=0` restores random heights):
  push-up/squat gaps (solo, daily, duels; not plank) sit at the very top, the very bottom or the middle
  of the bird's range, planned one pipe ahead by `courseNext()` (state in `course`, reset in
  `resetRun()`): from an end, 55% the middle else the other end (full rep); from the middle, 25% another
  middle, else an end (60% the one you weren't at); ~42% of gaps are middles, anywhere in the central 30% of
  the range (more middles since 2026-12-02, the user's ask); first gap at the top. Spacing depends
  on the swing: `SPAWN_FULL` 2800 before a top↔bottom swing, `SPAWN_HALF` 2000 before a swing to or from
  the middle (varied 2026-11-16 at the user's request: the strict top/bottom alternation of 11-12 felt
  static). Top/bottom gaps put their open end 20 units + 1-4.5% of H past the bird's extreme
  (`PLAY_TOP` / `groundTop() - 0.08H`), so a full rep always fits; the `reach` adaptation is skipped.
  Speed cap `MAX_SPEED_MULT` 2.0 (was 2.2). Solo bosses take a level too (slide = middle, wide = low),
  and the pipe after the wide boss is pushed back by the boss's extra width: it used to arrive right at
  its exit and both of the user's 49-point squat runs died there. Planning draws a second random number
  per pipe (`duelRand(100000 + i)` in duels). Daily ghosts use a versioned key (bump it when courses change).
  Bench: `rhythmtest.js` (keyboard autopilot; `SECS`, `SHOTS`).
- Push-up response curve (2026-12-02, `PU_TOP_SNAP` 0.15, `PU_BOT_SNAP` 0.06, `PU_GAMMA` 1.3, in `mapRaw()`
  after the dead zone; push-ups only, not with `?exact=1`): the top 15% of the travel counts as fully up, the
  last 6% as fully down, and a gentle curve makes the start of the descent move the bird less. The user's Dec 1
  run: his normal "up" sat 10-25% below full lockout, leaving the bird ~20% down, and a little lowering dropped
  it fast. Bench: `depthmap.js` (depth -> bird table for recorded and replayed runs).
- Dead zone (`BACKLASH` 0.08 of the full range since 2026-11-18, was 0.15, which made the bird hang back, `blN`, reset with `resetCal()` and after 1 s without a
  pose): the bird ignores back-and-forth wiggles smaller than that and the rest is rescaled so a full
  rep still reaches the top and bottom. The user's Nov runs (after `CAL_MIN_RANGE` dropped to 0.07)
  showed 1.8%-of-frame wiggles moving the bird ~15%; replayed through the game, wiggles now move it
  0-3% while full reps are unchanged. Turning the range floor back up instead would have cut full
  reps to 54-84% of the screen. Bench: `gain.js`, `locksim.js`, `mapcmp.js`, `rhythmtest.js`.
- Offline rendering / demo videos: `?src=<video>&manual=1` feeds a file through the
  tracker instead of the webcam; `window.__pushupBird._debug` exposes `render`,
  `step(dt)`, `setState`, `setFrameSource`, `trackImage`, `setGapHook`,
  `setSpawnGate`, `setGapFrac`, `setSpeedStep`. See `marketing/README.md` for the
  recipe. Hidden browser tabs don't decode video on seek, so use JPEG frames.
- Run recorder: every countdown starts recording. Both paths record `clipCv` (720x1280 portrait),
  refreshed by `composeClip()` (at most `REC_FPS`): a 9:16 game is copied straight in; another portrait
  shape (4:3 phone cameras) is fitted to the width over a blurred copy (`fitPortraitClip()`, cheap so
  the phone's tracker keeps its frames); a landscape game (laptop webcam) is drawn a second time as a native portrait game by
  `renderClipPortrait()`: it swaps `ctx`/`W`/`H`/`unit` to the clip, maps the run's positions (x by
  720/W, y by 1280/H; pipes keep their centre, width × sx × 1.2), calls the shared `renderScene()`
  with `drawClipVideo()`, then restores everything exactly (`clipPass` is true meanwhile; per-size
  caches for vignette, ground tiles and smoke layers). `drawClipVideo()` shows the camera at full
  width, auto-framed around the tracked joints (`trackClipFrame()`, every frame: both shoulders × 1.9,
  zoom at most to 55% of the width, smoothed) and feathered into a blurred extension of the room
  (`blurCv`), so clips fill the screen without cropping the player out. `_debug.composeClip()`
  returns one clip frame as a JPEG. Headless tests with the real tracker need Chrome flags
  `--use-angle=swiftshader --enable-unsafe-swiftshader` and `?src=<video>&manual=1`. On Apple browsers (and with `?rec=wc`)
  it encodes the canvas with WebCodecs (`VideoEncoder`, H.264 `avc1.42002a`, 30 fps, real
  timestamps) and muxes an MP4 with mp4-muxer 5.2.2
  (lazy-loaded from jsDelivr); no game audio there. Safari's `VideoEncoder` leaves `chunk.duration` empty, which mp4-muxer's `addVideoChunk` rejects (every
  iPhone clip silently failed until 2026-10-22), so chunks go in through `addVideoChunkRaw` with one
  frame's duration; any WebCodecs failure (`wcFailed()`) switches later runs to MediaRecorder. Test the
  Safari path with Playwright's WebKit (`webkit.launch()`, `devices['iPhone 13']`), not Chrome
  emulation. Safari's own MediaRecorder produced
  MP4s with collapsed timestamps and an "83 day" duration. Elsewhere it uses MediaRecorder
  on `clipCv.captureStream(30)` with the sfx track, one blob at stop (`?rec=mr` forces this).
  Prefers `video/mp4` (H.264/AAC) and falls back to WebM. Stops 2.6s after game over (runs with score 0 shorter than 3 s are discarded, clips cap at
  2 min). Playing again within those 2.6 s finishes the clip at once (`recEndTimer`, `toReady()`; until 2026-12-30 it was thrown away
  and the old timer stopped the next run's recording after ~1 s). On Apple the share sheet gets the video alone: with text and a link
  next to it the user got a share without the video. The next run waits while the sheet is open (`sharing`). The `#sharebar` then offers SHARE CLIP: `navigator.share({files})` on
  phones, a download on desktop. A small `flappyreps.com` watermark is drawn on the
  ground strip so shared clips carry the URL.
- Payment gate (`paywall.js`, loaded before `script.js`, global `Paywall`): LIVE in
  production. Provider is Polar, org "Flappy Reps" (`orgId`
  e4541c72-92a0-438a-97bc-f78a40cbc191). Two tiers as of 2026-09-24, both attached to
  the same checkout link (`PAYWALL.checkoutUrl`, Polar's hosted page lets the buyer
  pick either there): "Flappy Reps Day Pass" (`productId`
  2778d57c-87c5-4157-88ff-6f6965919b00, $1.99 one-time, its own License Keys benefit
  configured on Polar's side to expire 24h after activation) and "Flappy Reps Pro"
  (`productId` 5a037755-d0a1-499a-821f-bcf637ebb3c4, $4.99/month, License Keys
  benefit with no fixed expiry — Polar revokes it on cancellation instead). Both
  tiers are listed in `PAYWALL.tiers` and rendered into the `.pw-tier` boxes in the
  paywall overlay. No backend: `checkoutUrl` opens Polar's hosted checkout in a new
  tab; keys are verified with Polar's public Customer Portal API
  (`POST /v1/customer-portal/license-keys/activate` then `/validate`, both take
  `{key, organization_id}`, no auth) and stored in `pushup-bird-license`. A key from
  either tier validates identically here (this file doesn't know which product
  granted it), so `revalidateDays` is `0` — re-check with Polar on every page load —
  with a short `graceDays` (2) for offline tolerance, so a Day Pass actually re-locks
  within about a day instead of riding a grace window sized for monthly billing.
  **Three plans since 2026-12-22** (all on the same checkout link, shown as `.pw-tier` boxes built from
  `PAYWALL.tiers` in `mount()`; a tier's `badge` draws a ribbon; since 2026-12-26 each box is a button that opens the checkout with
  that plan preselected, `?product_id=`): Day Pass $1.99; Monthly = "Flappy Reps Pro"
  $4.99/mo with a **2-day free trial** set on the Polar product (card required up front, $0 due today; Polar
  setting "Prevent trial abuse" is on, one trial per email/card; the checkout link has no trial override); and
  **Lifetime** "Flappy Reps Lifetime" (`productId` f7dbb931-d5da-4b2c-ae20-d346d391cb9b, $29.99 one-time since 2026-12-26, was $24.99, and $19.99 until 2026-12-23),
  which grants the same "Flappy Reps Pro" License Keys benefit (no expiry; never revoked on a one-time order).
  **Currencies** (2027-01-02, the user's ask): each Polar product also has EUR and GBP prices (same numbers as USD), CAD (2.99 / 6.99 / 39.99) and INR (60 / 139 / 699, cheaper on purpose; 60 is Polar's minimum, below it saving fails with a misleading "valid UUID" error), and the checkout picks by the buyer's country;
  the boxes show the matching one from the device's time zone (`currency` in `paywall.js`, `price: {usd, eur, gbp, cad, inr}`, `?cur=inr` etc. previews; tax is added on top in the US, Canada and India, included elsewhere). Everyone else gets USD. Change prices in both places.
  `gate` is `'all'` since 2026-12-19 (the user's call: no free play; the ✕ stays so players can go back to
  the menu, and the site copy/JSON-LD/llms.txt say it is a paid game, no free offer). Other options: `'runs'`
  (`freeRuns` per day, counted in `pushup-bird-starts`; was 1 free run a day until 2026-12-19) or `'modes'`
  (`freeModes` free, others tagged PRO). Duels stay free (no paywall check).
  Cancelling (2026-12-31): "Manage or cancel subscription" links to `portalUrl` (Polar, email sign-in) sit at the bottom of the homepage, on the payment screen and in the FAQ (home + `/faq/`).
  **Paywall A/B test "ab1" (live 2026-12-30, the user's ask):** `PAYWALL.ab`; each browser gets a random 50/50 group kept in
  `pushup-bird-ab1`: a = paywall on the first Play (`gate`), b = `freeRuns` (1) a day first (`gate()` returns 'runs'). Buyers,
  `?paywall=0/1` and `?ab=a|b` (preview) aren't counted. Events `ab1_<a|b>_<visit|try|camera|nocam|notrack|seen|play|finish|again|paywall|buy|paid>`, one per page load
  (camera steps, finish and again since 2026-12-31, via `abStep()`; `play` = the countdown started, so after the camera, being seen and the 2 warm-up reps;
  the count was restarted on 2027-01-02 when the EUR/GBP prices went live, `AB_FROM` in `site_ga4.py`;
  `again` = a real press of Play after having played, not the automatic return after 30 s; bench `abcamera.js`);
  the dashboard's Website tab compares people per step (`ab_test()` in its `site_ga4.py`) and calls it at 250 visitors on
  "pressed a buy button per visitor". Don't change prices or the paywall while it runs. To end it: `ab.on = false` and put the winner
  in `gate`. After a free game, closing the paywall goes back to the menu (`pwNagged`). Bench: `abtest.js [chrome|webkit]`.
  `script.js` calls `Paywall.canPlay(mode)` from the intro Play button and the
  ready→countdown transition, `Paywall.noteStart()` in `toCountdown()`, and
  `Paywall.isProMode()` for the tags. Polar doesn't put the key in the redirect URL
  (no Lemon-Squeezy-style placeholder), so buyers copy it from Polar's checkout
  confirmation page or look it up anytime at `portalUrl`
  (https://polar.sh/flappy-reps/portal) and paste it into the key field; the
  `?license_key=` URL param is still handled in case that ever changes.
- Rep Race (default duel format, `duel.fmt === 'race'`, `raceOn()`; plank always uses survival): `RACE_MS` (60 s;
  `?racesecs=N` on localhost for tests) on the clock, most counted reps wins, ties go to full-range reps. A rep
  counts only if ≥ `RACE_REP_MIN` (0.3) of the play range and not during a stun (`raceRep()`); hitting a pipe
  stuns you for `RACE_STUN_MS` (2 s, `raceStun()`, the bird blinks and flies through). One race per match,
  then REMATCH. The host picks the format in the lobby (`#duel-fmt`, saved in `pushup-bird-duel-fmt`) and sends
  it in `hello`/`start` (guests of hosts without `fmt` fall back to survival). `pos`/`dead`/`hello` carry `r`
  (reps) and `f` (full reps); `hello` also carries `pid` (random per-browser id, `pushup-bird-pid`), `skin` and
  `life` (lifetime reps). HUD is deliberately *not* pixel art: `drawRaceHUD()`/`raceCard()` draw a clean glass
  versus card (system font via `SANS`, `rrect`, `glass`, `pillText`) with avatars of each player's skin,
  rank pills (`RANKS` by lifetime reps: Bronze 0, Silver 100, Gold 500, Platinum 1500, Diamond 4000,
  Champion 10000), the clock (red + pulsing in the last 10 s), head-to-head record (`pushup-bird-h2h`,
  `{pid: {w, l, name}}`, also updated by survival match results), live reps and a tug-of-war bar; the card sits
  below the HTML pills (`pillsBottom()`). Races are recorded (clip shows the card and the VICTORY/DEFEAT
  card; share text names the score and rival). Test: two headless pages with `?net=local&exact=1&racesecs=12`.
- Duels (1 v 1 over a link: Rep Race above, or survival first to `DUEL_WIN` = 3), in the "Duels" section of
  `script.js` plus `duel-net.js` (global `DuelNet`, the transport). "⚔ DUEL A FRIEND" on the
  intro creates a 5-char room code and a `?duel=CODE` link; the creator is the host
  (sessionStorage `pushup-bird-duel-host`) and picks the exercise; opening the link shows
  the lobby with JOIN. Both get the identical course: pipe gaps come from `duelRand(i)`
  seeded per round (the host sends the seed with `start`), and the `reach` gap
  adaptation is off in duels. Only bird height (`y`/H, plus the plank anchor `a`),
  score and round events are sent, never video. Messages: `hello` (presence, name,
  mode, ready flag, and the round/seed/result so a dropped `start` or `dead` heals; sent
  by a 1 s timer so it keeps going in a background tab), `ready`, `start`, `pos`
  (6/s, the rival is smoothed), `dead` (survival ms, or race end), `rematch`, `bye`. The host
  starts a round once both are set; a round ends when both crash or as soon as the
  survivor outlasts the rival's time, longer survival wins. Rival is drawn as a blue
  ghost (`drawRival`), the duel scoreboard sits on the ground strip (`drawDuelHUD`;
  the mode pill and watermark are hidden via `body.in-duel`). Duels are free (no
  paywall check, no free-run count, not on the local leaderboard; only Rep Races are recorded). ↑/↓
  keys work in duels only on localhost. Transport: Supabase Realtime broadcast on public
  channel `duel:<code>` (project "flappy-reps", ref kaqclzjfjywgwjfvlgvu, West EU;
  publishable key in `duel-net.js`; supabase-js lazy-loaded from jsDelivr when a duel
  opens). `?net=local` swaps in a BroadcastChannel between tabs of one browser. Free
  plan: 200 concurrent connections and 100 messages/s for the whole project, roughly
  7 duels at once at the current rates; Pro ($25/mo) is 500/s. Free projects PAUSE after ~7 days without database
  activity (it was paused ~Nov 7 to Dec 27 2026: host name gone, both players waited forever). Since then
  `~/FlappyRepsSocialDashboard/duel_ping.py` (run by that dashboard's 10-minute launchd job, so only while the Mac is on) calls
  the `keepalive()` SQL function (returns now()) every 6 h; results in its `logs/refresh.log`. A GitHub Actions
  version was refused at push: the git login lacks the `workflow` scope. The lobby says "Can't reach the duel server"
  after `DUEL_OFFLINE_MS` without a link (`duelCheckLink()`, `link.isUp()`). If duels fail, check the project isn't paused.
  Live test: `marketing/test/bench/duel_live.js`. **Public** since
  2026-10-19 (`DUELS_PUBLIC = true`; false hides the intro button again unless `?duels=1`,
  links always work). Next: ranked play (Supabase
  Auth, queue, Glicko-2 rating, tiers, ghost matches when the queue is empty; ranked
  behind the paywall). No global leaderboard (user decision). Test harness:
  `duel-test.html` (gitignored) shows two game iframes linked locally, with an
  arrow-key autopilot `pilot(frame, maxPipes)`.
- Run extras ("Run extras" section of `script.js`, state in the `run` object, reset by
  `resetExtras()` in `resetRun()`):
  - Heat: `heatFor(score)` = one level per 5 points (10 s in plank), max 4 (CHARGED UP, POWERED
    UP, SUPERCHARGED, BEAST MODE), in electric `HEAT_COLORS` (cyan → blue → violet → magenta) so it never
    looks like overheating's red. Level-ups show a banner (`heatCheck()`, takes priority over
    the milestone banner). Visuals in `heatFx()`/`drawBird()`/`drawPipe()`: glow, steam,
    spark trail (fire colours only on the Fire Bird skin), glowing pipes at 3+, bigger "+1!" at 4; the point sound pitches up.
  - Real reps: `trackReps()` reads the bird's own swings (hysteresis `REP_HYST` 0.12; 0.06 let
    small wobbles split reps, cards said "3 REPS" after 21 points), a rep is
    a down+up pair ≥ `REP_MIN` of the play range, full range ≥ `FULL_REP` ("FULL REP" /
    "3x FULL!" popups). No "go deeper" nag: gap heights dictate how far you move.
  - Tiredness = overheating: rep speed vs the best 3 of the first 5 reps; `run.fatigue` 0..1, starting
    once recent reps fall under 88% of that pace. `run.oh` follows it smoothly and `ohStage()` maps it
    through `OH_AT` (0.15/0.45/0.75) to WARM / HOT / OVERHEAT: the bird is redrawn in the `OH_RAMP`
    palettes (yellow → orange → red, frames in `FR.oh`), grey pixel smoke pours off its back
    (`run.smoke`, `drawSmoke()` merges puffs on a low-res layer with a checker dither as they fade),
    sparks fly from HOT, and at OVERHEAT the screen edges glow red (`drawOverheatHaze()`) and the bird
    sags and rattles. A thermometer on the right edge (`drawThermo()`) fills with it; crossing 0.45 shows the OVERHEATING! banner; recovering shows SECOND WIND.
    Cosmetic only, never changes difficulty.
  - Boss pipes: every 25th pipe in solo push-up/squat play, alternating a sliding gap
    (`boss: 'slide'`) and a 2.6× wide pipe set low (`boss: 'wide'`), steel theme with hazard
    stripes. Not in duels or plank. The sliding gap holds still while the bird is inside the pipe,
    and no pipe can kill the bird once it's passed (point scored): the user's recorded runs died
    to a gap sliding onto a committed bird, once right after BOSS BEATEN.
  - Boxes and hoops (2026-12-25, the user's pick of 4 mock-ups; solo push-ups/squats incl. daily; hoops from
    `HOOP_FROM` 10 points, boxes from `BOX_FROM` 20; not duels, plank, or on/just before a boss pipe): `planExtra()` runs when a pipe spawns, 60% of pipes
    (25% right after one that had an extra). Box = white crate with an angry face right behind a pipe
    (`BOX_WAIT_S` 0.45 s after its edge) at the height you come out at, only when the next gap is at another level, with
    a flashing red "!" before it enters; touching it ends the run, so it punishes lingering, and heading for the
    next gap is always the way out. Hoop = `HOOP_POINTS` +3 at the extreme neither gap uses, missing it is free; the bonus
    counts up one point at a time (`run.bonus`) so milestones/67/NEW BEST aren't jumped over. Both widen the pipe spacing.
    Own seeded stream (`extraRand`), daily ghosts now `pushup-bird-ghost6:`. The score fades (`hudFade()`) while one
    passes behind it. `extras` must be scaled wherever `pipes` are (`fitCanvas()`, `renderClipPortrait()`).
    Bench: `extrastest.js` (autopilots with reaction lag, `LAG` in frames; needs puppeteer-core next to it).
  - Seeded courses: solo gaps come from `runRand` (mulberry32). Daily challenge (intro
    button or `?daily=1`): seed = date + mode, so everyone gets the same course; best per
    day in `pushup-bird-daily:<mode>:<date>`. The ghost of today's best daily attempt
    (`pushup-bird-ghost:<mode>:<date>`, y every 50 ms, older days deleted) races you on
    the same course; passing its score shows BEAT TODAY'S BEST. Ghost is daily-only:
    normal runs have random courses, so a ghost there would fly through pipes.
  - Skins (`SKINS`, built by `buildFrames()`): palette swaps, row patches, accessory layers per flap
    frame (`acc.mid/up/down`, `{x, y, rows}` in body coords, may stick out: frames are baked with
    `SPR_PX`/`SPR_PY` transparent padding, so drawing code uses `frame.width/height`), `facet` (crystal
    pattern) and live effects in `fx` (`skinFx()`/`drawBird()`: `glow` colour or 'prism', `shine` sweep,
    `sparkle` star particles, `glint` on the shades' lens, `sweat`, ninja `shadow` afterimages; fire
    embers in `heatFx()`). Unlocks by lifetime reps (`lifetimeReps()`: push-up + squat scores + plank
    seconds / 3): Classic, Headband 100 (ribbon tails), Shades 250 (backwards cap), Gold 500, Fire Bird
    1000 (flame crest), Ninja 2000, Cyborg 5000 (visor, antenna), King 10000 (crown), Diamond for an
    active Day Pass / Pro. Saved in `pushup-bird-skin`; the 🐤 SKINS intro button opens the picker.
  - Mid-run moments (`onPoint()`): NEW BEST! once per run when the score passes the stored best (≥ 3),
    SIX SEVEN! at 67 (the user's "until I score 67" video series), milestone banners say just the
    score ("25!", not "25 REPS!", since the score counts pipes). Solo only; BOSS BEATEN keeps priority.
  - Game over shows just GAME OVER, the score and PLAY AT FLAPPYREPS.COM, no card of numbers, and the top of the screen shows only the score, no rep count (both 2026-12-31, the user's ask).
    The recorder keeps 2.6 s of it at the end of each clip. Reps are still counted (skins, heat, FULL REP popups, races).
- After a run: the game-over card stays for `OVER_MS` (30 s) with a countdown; the
  `#againbar` PLAY AGAIN button, a tap on the canvas, or Space restarts sooner (all
  call `toReady()`, which then runs the normal ready→countdown flow).
- Analytics (`analytics.js`, global `FRAnalytics`): GA4 via gtag, OFF until
  `MEASUREMENT_ID` is set (also off on localhost). Events: `play_start_<mode>`
  (in `toCountdown`), `run_end_<mode>` with `value` = score (in `toOver`),
  `clip_share`, `camera_denied`, `paywall_shown`, `checkout_open` (buy button, since 2026-12-23), `quit`. `play_start_*`/`run_end_*` carry `player` (the random
  per-browser `pushup-bird-pid`, shared with duels; GA4 event-scoped custom dimension "player", registered
  2026-12-05) so the dashboard's "How many games each player played" can count games per player. Paying players (2026-12-22): when a license key
  activates or re-validates, `paywall.js` stores Polar's `customer_id` in the license and calls `FRAnalytics.paidLink()`,
  which sends `pro_link` at most once a day with `player` = `"<pid>|<Polar customer id>"` (opaque ids only, no name or
  email; it reuses the "player" dimension so no new GA dimension was needed). The dashboard's Customers tab joins that
  with Polar (`polar_api.py`, read-only org token in `.polar_token` via `polar_connect.py`) to show each customer's games. Owner opt-out (2026-11-23): `?me=1` sets localStorage
  `pushup-bird-notrack` and that browser never loads GA again (`?me=0` undoes it, a toast confirms). Visits through the free link (`?paywall=0`, the owner and friends) aren't counted either since 2026-12-30, for as long as that tab is open (sessionStorage `pushup-bird-freelink`); nor are localhost and 127.0.0.1 (the test benches). The dashboard at
  `~/FlappyRepsSocialDashboard` (http://127.0.0.1:4167, Website tab) reads them through the GA4 API; since
  2026-12-22 only `?me=1` keeps the owner's visits out (the Egypt and device exclusions were removed at
  the user's request; `exclude_countries`/`exclude_devices` in its `ga4_config.json` are empty).
- Search / AI-answer visibility (AEO): the intro has a crawlable `#about` section (what it
  is, modes, privacy, FAQ) below the hero, and `index.html` carries JSON-LD (WebSite,
  VideoGame/WebApplication with the three price offers, FAQPage). Keep the JSON-LD FAQ text
  identical to the visible FAQ and the prices in step with `PAYWALL.tiers`. Static landing
  pages (plain HTML, `pages.css`, no build): `/push-up-game/`, `/squat-game/`,
  `/plank-game/`, `/faq/`, `/how-it-works/`; their Play buttons link to `/?mode=<mode>`,
  which `script.js` reads on load. `robots.txt` allows the AI crawlers, `sitemap.xml` lists
  every page (bump `lastmod` when content changes), `llms.txt` is the plain-text summary.
  IndexNow key file: `da0ee399fbe2dbe7e66d85e4fcaa9195.txt` at the root.
