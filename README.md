# Kay Choon Yip — Interactive CV

Static one-page CV site (plain HTML/CSS/JS, no build step). Content comes from `Kay_CV_Apr26V1.pptx`.

- `index.html` — all content (edit text here)
- `assets/style.css`, `assets/script.js` — styling and interactions
- `assets/img/` — photos, converted to WebP

## Preview locally

    python3 -m http.server 8000   # then open http://localhost:8000

## Publish on GitHub Pages

Repo **Settings → Pages → Build and deployment → Source: Deploy from a branch**, pick the branch and `/ (root)`, save.
The site appears at `https://<user>.github.io/<repo>/` within a minute or two.

## Career timelapse video

`assets/video/career-timelapse.mp4` is rendered from the Remotion project in `career-video/`
(roles and dates live in `career-video/src/Composition.tsx`). To change and re-render it:

    cd career-video && npm i
    npx remotion studio                       # live preview
    npx remotion render CareerTimelapse ../assets/video/career-timelapse.mp4 --codec=h264 --crf=26
