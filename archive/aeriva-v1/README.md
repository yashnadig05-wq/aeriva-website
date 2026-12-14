# AERIVA — static cinematic site

A self-contained `index.html` (HTML, CSS and JavaScript in one file) using
Three.js r160 and its GLTFLoader from the unpkg CDN through an import map.
No build step and no framework. The `assets/` folder holds the supplied renders.

## Run it

Serve the folder over HTTP. ES modules, the import map and GLB loading do not
work reliably from `file://`.

```bash
cd public/aeriva
python3 -m http.server 8080   # then open http://localhost:8080
```

When the Next.js dev server is running, the page is also served at `/aeriva/index.html`.
Needs a WebGL-capable browser. If WebGL or the CDN is unavailable, the page
falls back to the static Column render and the rest of the site keeps working.

## Assets

Edit the `ASSETS` object at the top of the main `<script>`:

| Key | Status |
| --- | --- |
| `logo` | `aeriva-mark.png`: the "A" mark cut from the supplied logo. The misspelled "AREVIA" wordmark was left out. |
| `column`, `columnGallery`, `hero`, `scientificImages` | Taken from the supplied Column renders |
| `editorial` | The supplied campus render |
| `columnModel` | **Not supplied.** A procedural Column built from the renders is used. Add a `.glb` path to swap it in. |
| `desk`, `tree`, `arch` | **Not supplied.** Labelled concept schematics are shown instead. |

Set `CONFIG.contactEmail` to fill in the recipient of the Contact form email.
