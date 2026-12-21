# Bruno Serve Lab

A tennis serve analyzer for Brown Athletics' Bruno Intelligence program. Upload a phone video of a serve, filmed from the side, and see the player's body mechanics with clear numbers.

Everything runs in the browser. **The video never leaves the device**: there is no server, no upload and no account.

**Use it here: https://nialchen.github.io/bruno-serve-lab/**

## Run it

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm run dev
```

Open the address it prints. The first run downloads the pose model (about 30 MB) into `public/mediapipe`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the app for development |
| `npm run build` | Builds the finished site into `dist/` |
| `npm run preview` | Serves the finished site locally |
| `npm test` | Runs the unit tests |

Every push to `main` is tested, built and published to GitHub Pages by `.github/workflows/deploy.yml`. All paths in the build are relative, so `dist/` also works from any folder on any other static host. It must be served over **https**, because browsers only allow video decoding on secure pages (`localhost` also works).

Use a current version of Chrome, Edge, Safari or Firefox. It has been tested in Chrome on Windows; try it on your own phones and laptops before relying on it.

## Filming a serve

- Film from the side, level with the baseline, so the player serves across the picture.
- Keep the phone still. Heights are measured against the ground, so a moving camera breaks them.
- Get the whole body in view, with room above for the raised racket. Fill the frame with the player.
- Start recording while the player is still standing upright. That is how the app learns their height.
- Avoid people standing right behind the player.
- Use 60 fps if you can, in good light. At 30 fps the arm is a blur at contact.
- Trim the clip to one serve.

If the clip plays in slow motion, set **Video speed** so times are converted back to real time.

## How it works

1. **Read the video.** [Mediabunny](https://mediabunny.dev) reads the file and decodes it with the browser's own video decoder. It gives the exact time of every frame, which matters because phones record at a variable frame rate.
2. **Track the body.** [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) finds 33 body points in each frame. The app uses the most accurate ("heavy") model, because the lighter one lost the hitting arm just before contact in our test clips.
3. **Repair left/right mix-ups.** From the side, the tracker sometimes swaps the two arms or legs for a few frames. `src/untangle.js` finds the labelling that lets every joint move smoothly.
4. **Find the phases.** The app works out the hitting hand, the serving direction and the three key moments (next section).
5. **Measure.** Angles and heights come from the joint positions in the exact frame shown on screen.

Tracking takes about 0.1 s per frame on a 2019 laptop with integrated graphics, so a 4-second clip at 60 fps takes 20 to 30 seconds. Newer machines are faster.

### The three phases

| Phase | How it is found |
| --- | --- |
| **Contact** | The hitting wrist at its highest, while the tossing arm is already down |
| **Trophy position** | The racket elbow at its highest between the toss and the start of the swing |
| **Deepest knee bend** | The smallest average knee angle between the trophy position and contact |

Under the video, each phase has a small chart of the signal it is read from, with a red dot on the detected frame. If a dot is in the wrong place, drag it, use the arrow keys on it, or find the right frame in the video and press **Set here**. All numbers update right away.

The fourth chart, **Standing**, marks the frame used to measure the player's height. Move it if the player is not upright there.

**About the trophy position:** "elbow highest" is a clear rule, but in our test clips it comes 0.2 to 0.3 s before the pose many coaches picture, with the racket up, the elbow near 90° and the knees loaded. That is because the elbow drops as the knees bend. Use the same convention for every serve you compare. The rule is in `detectPhases()` in `src/phases.js`.

## What each number means

| Metric | Meaning |
| --- | --- |
| **Front knee angle** | Bend of the leg nearer the net. 180° is straight, smaller is a deeper bend |
| **Back knee angle** | The same for the leg on the racket side |
| **Hitting elbow angle** | Shoulder to elbow to wrist. 180° is a fully straight arm |
| **Shoulder tilt** | Slope of the shoulder line. Positive: the tossing shoulder is higher. Negative: the hitting shoulder is higher |
| **Trunk lean** | Lean of the hip-to-shoulder line from vertical. Positive is toward the net |
| **Hitting wrist height** | Height of the hitting wrist above the ground, in standing heights. At contact this is the **contact height**. 1.20× means 20% above the player's own height |
| **Trophy to contact** | Time between those two frames, in seconds |

The number is marked **≈** when it is less certain: a joint was hidden or blurred, or the shoulders had turned toward the net, which makes them look steeper from the side than they are. This is common for shoulder tilt at contact.

### Compare mode

Load two serves, such as a first serve and a double fault, or a player and a reference. Rows turn red when the gap is larger than what we saw between repeat serves by one player:

| Metric | Highlighted from |
| --- | --- |
| Knee angles, shoulder tilt | 10° |
| Hitting elbow angle | 20° |
| Trunk lean | 8° |
| Wrist height | 0.08× |
| Trophy to contact | 0.20 s |

These limits come from only four back-to-back serves by one player at 30 fps. Adjust them in `src/metrics.js` once you have your own data. A red row means "different", not "wrong". Gaps that involve an ≈ number are never highlighted.

## Limits

- **2D, from one camera.** Movement toward or away from the camera is invisible, so rotation of the hips and shoulders cannot be measured, and joints that point at the camera look more bent than they are. Compare serves filmed from the same spot.
- **No racket or ball tracking.** "Contact" is the highest wrist position, not the moment the ball is hit, and contact height is the wrist's, not the racket's. Ball speed, spin, toss and racket angle are not measured.
- **Accuracy depends on the picture.** Poor light, motion blur, loose clothing, a small player in the frame, or a net, fence or person in the way all reduce it. In our match footage, a line judge standing behind the player drew the tracked leg away from him.
- **The far side is a guess.** When the body hides an arm or leg, the model estimates where it is. This is worst when the player's back faces the camera; check the trophy marker there.
- **Timing is limited by frame rate.** One frame is 0.033 s at 30 fps and 0.017 s at 60 fps.
- **Standing height is estimated** from eye level, which is about 93.6% of body height on average.
- **One serve per clip, one player.** With several serves in a clip, the one with the highest wrist is used.

This is a coaching aid. It has not been validated against a motion-capture lab, and it is not a medical or injury-risk tool.

## Privacy

- The page's Content Security Policy tells the browser to block all connections to other hosts, so the promise does not rest on the code alone.
- The pose model and runtime are served from the site itself, not from Google.
- `@mediapipe/tasks-vision` is **pinned to 0.10.35 on purpose**. From version 1.0 on, the library sends usage metrics to Google. Those contain no video, and the policy above would block them, but the pinned version does not try. Check this before upgrading.
- Nothing is stored. Closing the tab discards the video and the results, so save the PDF or PNG report first.

Reports do contain pictures of the player. Share them with the same care as the video.

## Extending it to other sports

Most of the app does not know about tennis. Video reading, tracking, the left/right repair, the player, compare mode and the report work for any single-athlete movement. Three things are sport-specific:

1. **Phases** (`src/phases.js`): which moments matter and which signal shows them.
2. **Metrics** (`METRICS` and `measurePose()` in `src/metrics.js`): what to measure at each moment.
3. **The timeline charts** (`LANES` in `src/timeline.js`): one signal per phase.

| Movement | Possible phases |
| --- | --- |
| Volleyball serve or spike | Deepest approach crouch, take-off, contact at the highest wrist (closest to a serve) |
| Baseball or softball pitch | Highest front knee, front foot landing, release |
| Javelin | Last crossover step, front foot landing, release |
| Basketball free throw | Deepest knee bend, set point, release at full elbow extension |
| Squat or vertical jump | Deepest knee bend, take-off, peak |
| Rowing stroke | Catch, drive, finish, repeated for every stroke |

Movements that rotate a lot, such as a golf swing, need a second camera or a 3D method.

## Code map

```
index.html              page and the template for one serve
scripts/fetch-assets.mjs   gets the pose model and runtime
src/
  main.js               starts the page, switches modes
  panel.js              one serve: upload, video, numbers, controls
  video.js              reads files, exact frame times, decoding
  pose.js  points.js    body tracking and the names of body points
  untangle.js           repairs left/right mix-ups
  phases.js             finds hand, direction and phases
  metrics.js            angles, heights and highlight limits
  analysis.js           ties phases and metrics together
  player.js             playback that knows which frame is shown
  skeleton.js           draws the skeleton and angle labels
  timeline.js           charts with movable markers
  keyframe.js           cropped phase pictures
  compare.js            comparison tables
  report.js  pdf.js     one-page report as PNG or PDF
test/                   unit tests, including three real tracked serves
```

## Credits

[MediaPipe](https://github.com/google-ai-edge/mediapipe) (Apache 2.0), [Mediabunny](https://github.com/Vanilagy/mediabunny) (MPL 2.0) and the [Barlow](https://github.com/jpt/barlow) typeface (OFL). Test data credits are in `test/fixtures/README.md`. Eye level as a share of body height is from Drillis and Contini's body segment data.
