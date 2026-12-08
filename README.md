# Lantern & Leaves Photography

A dark, minimal static photography site. No build step: plain HTML, CSS, and a little vanilla JavaScript.

## Albums

- City & Architecture (`albums/city-architecture.html`)
- Landscapes (`albums/landscapes.html`)
- Nature (`albums/nature.html`)
- Portraits (`albums/portraits.html`)
- Black & White (`albums/black-white.html`)
- Favorites (`albums/favorites.html`): a short hand-picked selection from all five albums; filled by `build-favorites.py` from `favorites.json` (linked from the top nav and the home page gallery portals; noindex and out of the sitemap while empty)

Processed images live under `images/<album-slug>/`. Originals are kept out of this repository.

## Adding photographs

1. Export a web JPEG (long edge about 2400px, quality about 82, sRGB), a thumbnail 600px wide (JPEG and WebP), and a 900px-wide WebP thumbnail (`-thumb-900.webp`) for high-density screens.
2. Strip location and other EXIF metadata (keep the file free of `GPS*` tags).
3. Save files as `images/<album-slug>/img-XXXX.jpg`, `img-XXXX-thumb.jpg`, and matching `.webp` files if you have them.
4. Add a `.photo-link` block to the album page, using the other album pages as a template. Set `width` and `height` to the real pixel sizes. The visible caption (`data-alt`) is the photo title from the file name, or “Album name, photo N”; the thumbnail’s `alt` is a short factual description of the photo (never a place name).
5. Update the photograph count on the album page. The home page gallery portals (one random photo per album, albums taken from the nav) are rebuilt by `build-portals.py` in the pipeline folder; nothing per photo is needed on `index.html`.

## Share images and sitemap

- Each album page has its own social share image (`assets/share/<album>.jpg`, 1200x630, a crop of one of that album's photos, no EXIF), set in the page's `og:image` / `twitter:image`. The choice per album lives in `share-images.json` in the pipeline folder; `build-share-images.py` regenerates the crops and the meta tags. Home, About and Contact keep the logo image.
- `sitemap.xml` dates (`<lastmod>`) come from `update-sitemap.py` (pipeline folder): an album's date is the last commit (or today, if uncommitted) that changed which photos or titles it holds; Home is the newest of its own change and every album. Run it at the end of each photo sync, before committing.
- `sitemap.xml` is also an image sitemap: each album page entry (Favorites included) lists every photo on that page as `<image:image>` with the absolute URL of the web-sized photo and its artistic title from `photo-names.json`. The same `update-sitemap.py` run keeps these entries current.
- The home hero has phone-sized copies (`images/hero/autumn-light-800.webp/.jpg`, `autumn-light-1200.webp/.jpg`, no EXIF). Phones held upright load one of them through `<source media="(max-width: 767px) and (orientation: portrait)">` with `sizes="125vw"`; larger screens and phones on their side keep the 2400px original.
- Every album page (Favorites included) ends with a "Keep exploring" strip: small matted square cover tiles for the other albums, built by `build-explore.py` (pipeline folder) between `<!-- explore:start -->` and `<!-- explore:end -->`. Albums come from the top nav, and each tile uses that album's share photo from `share-images.json`. The tiles are plain links, so the gallery shuffle and the lightbox are unaffected.

## Contact and about

The photographer’s name and email are not in this repo yet. The about text is a placeholder, and the contact address is marked `TODO` in `contact.html`.
