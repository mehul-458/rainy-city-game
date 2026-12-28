# Publishing Rainy City Rush

Rules checked on 27 December 2026. Portals change them, so follow what their dashboard says if it differs.

## Step 0: choose your Poki route first

Poki offers two kinds of deal ([source](https://sdk.poki.com/deals)):

| Deal | Can it also be on CrazyGames? | Payment |
|---|---|---|
| Web exclusive (Poki's preference, 5 years by default) | No. Only Poki, anywhere on the open web | 100% of earnings from players you bring, 50% from players Poki brings |
| Non-exclusive | Yes | One-time flat licence fee |

So do not sign a web-exclusive deal if you want both sites.

- **You want both:** publish on CrazyGames and tell Poki you are asking for a non-exclusive licence. Poki may say no.
- **You want Poki exclusive:** send the Poki form *before* publishing anywhere. Do not put the game on CrazyGames or GitHub Pages, and make this repository private.

Read the contract before signing. This guide is not legal advice.

## Step 1: test on real hardware (both sites)

The game has only been run in a software renderer, so frame rate and sound are untested.

1. `npm install`, then `npm run dev`.
2. Press **F** for the frame rate, and keys **0 to 9** to compare levels. Aim for 50 fps or more.
3. Test on a phone: run `npm run dev -- --host` and open the "Network" address on the same Wi-Fi.
4. Listen for engine, rain, near-miss and crash sounds.
5. Play Chrome, Edge and Safari if you can. CrazyGames disables games that run badly on a 4 GB Chromebook.

## Step 2: make the upload files

```bash
npm run build:crazygames
npm run build:poki
```

Upload the **contents** of `dist/crazygames` or `dist/poki`, with `index.html` at the top level.
To zip on macOS or Linux: `cd dist/crazygames && zip -r ../../crazygames.zip .`
On Windows: open the folder, select everything, right-click, "Compress to ZIP file".

## CrazyGames

1. Create a developer account at https://developer.crazygames.com.
2. Start a new game submission and choose HTML5.
3. Upload the CrazyGames build (unzip first if it asks for individual files).
4. Open the preview / QA tool. Check the game loads, a `gameplayStart` event appears when you first steer, and there are no errors.
5. Fill in the details:
   - **Title:** Rainy City Rush
   - **Category:** Driving
   - **Description:** Weave through traffic in five modes, from Endless to Police Chase. Score near misses to refill your boost, earn coins, unlock six cars and drive through a rainy city, desert, pine forest and snow.
   - **Controls:** Arrow keys or A/D to steer, Shift or Up to boost, Down, S or Space to brake, C to change view, M for the menu, Esc to pause. On phones use the on-screen buttons.
   - **Orientation:** landscape and portrait
6. Upload covers from `promo/`: `cover-1920x1080.png`, `cover-800x1200.png`, `cover-800x800.png`.
7. Record two videos, **you have to make these**: 15 to 20 seconds, no sound, 1080p landscape (16:9) and portrait (2:3), under 50 MB each. Use OBS or your system's screen recorder. Start on the cover image and keep the mouse cursor out of frame.
8. Submit.

**What happens next.** First comes Basic Launch: the game goes live, with no ads and no revenue. If CrazyGames selects it, it moves to Full Launch, where ads pay. The SDK calls for Full Launch (gameplay start/stop, ads between runs, mute setting, saved progress) are already in the build.

Sources: [requirements](https://docs.crazygames.com/requirements/intro/), [technical](https://docs.crazygames.com/requirements/technical), [covers](https://docs.crazygames.com/requirements/game-covers).

## Poki

1. Go to https://developers.poki.com and open "Submit your game" ([form](https://developers.poki.com/guide/share)).
2. Fill in your name, email, studio, team size and location.
3. Game details:
   - **Title:** Rainy City Rush. **Engine:** three.js (choose "Other" if it is not listed)
   - **Screenshots (exactly 3):** `promo/screenshot-1.jpg`, `-2.jpg`, `-3.jpg`
   - **Why it suits Poki:** drops straight into play (the menu is optional), under 1 MB, keyboard and touch, short replayable runs, five languages.
   - **Build or video:** the form accepts a gameplay video if you have no public build. A video keeps you free to sign an exclusive deal.
   - **Released elsewhere?** Answer truthfully.
4. Wait for a reply. Poki reviews by hand and may decline or not answer.
5. If accepted, upload `dist/poki` in Poki for Developers, open it in the **Poki Inspector**, pass every QA module, test on your phone with the QR code, then request a review.
6. Upload `promo/poki-thumbnail-628.png` as the static thumbnail. Poki asks for an **animated** thumbnail before global release.
7. Stages: Player Fit Test, Web Fit Test, soft release, global release. Expect a month or more.

One likely review comment: Poki asks for a visual tutorial, and this game only shows a short text hint.

Sources: [requirements](https://sdk.poki.com/new-requirements), [SDK](https://sdk.poki.com/html5.html), [thumbnail](https://sdk.poki.com/game-thumbnail), [deals](https://sdk.poki.com/deals).
