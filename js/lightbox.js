/* Lantern & Leaves — photo viewer.
   Desktop: golden-halo lightbox with arrows and keyboard.
   Phones: edge-to-edge photo, swipe left/right to browse (in the album's
   shuffled order), swipe down or tap X to close, browser Back closes it,
   pinch-zoom works (a sharper copy loads when you zoom in), the page behind
   stays put, and the neighbouring photos are preloaded. */
(function () {
  "use strict";

  function currentLinks() {
    var inGrid = Array.prototype.slice.call(document.querySelectorAll(".masonry .photo-link"));
    return inGrid.length ? inGrid : Array.prototype.slice.call(document.querySelectorAll(".photo-link"));
  }

  if (!currentLinks().length) return;

  var index = 0;
  var lastFocus = null;
  var isOpen = false;
  var pushed = false;
  var lockedY = 0;
  var coarse = window.matchMedia && matchMedia("(pointer: coarse)").matches;
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  var root = document.createElement("div");
  root.className = "lightbox";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Photograph viewer");
  root.innerHTML =
    '<button type="button" class="lightbox-btn lightbox-close" aria-label="Close">&times;</button>' +
    '<button type="button" class="lightbox-btn lightbox-prev" aria-label="Previous photograph">&#8249;</button>' +
    '<div class="lightbox-stage">' +
    '<figure class="lightbox-figure">' +
    '  <picture>' +
    '    <img class="lightbox-image" alt="" draggable="false">' +
    "  </picture>" +
    '  <figcaption class="lightbox-caption"><span class="lightbox-name"></span><span class="lightbox-count"></span>' +
    '    <span class="lightbox-actions">' +
    '      <button type="button" class="lightbox-action lightbox-copy" aria-live="polite">Copy link</button>' +
    '      <a class="lightbox-action lightbox-save" href="#" download>Save</a>' +
    "    </span>" +
    "  </figcaption>" +
    "</figure>" +
    "</div>" +
    '<span class="lightbox-spinner" aria-hidden="true"></span>' +
    '<p class="lightbox-hint" aria-hidden="true">Swipe to browse</p>' +
    '<button type="button" class="lightbox-btn lightbox-next" aria-label="Next photograph">&#8250;</button>';
  document.body.appendChild(root);

  var stage = root.querySelector(".lightbox-stage");
  var figure = root.querySelector(".lightbox-figure");
  var img = root.querySelector(".lightbox-image");
  var nameEl = root.querySelector(".lightbox-name");
  var countEl = root.querySelector(".lightbox-count");
  var hint = root.querySelector(".lightbox-hint");
  var btnClose = root.querySelector(".lightbox-close");
  var btnPrev = root.querySelector(".lightbox-prev");
  var btnNext = root.querySelector(".lightbox-next");
  var clearTimer = 0;
  var cache = {};
  var shownKey = "";

  /* ---- Photo links: the open photo's title slug goes in the URL hash,
     e.g. albums/landscapes.html#bright-wind-restless-water ---- */
  var canHistory = !!(window.history && history.pushState);
  var fromHash = false; /* opened from a link that already carried the hash */

  function slugify(text) {
    var t = String(text || "");
    if (t.normalize) t = t.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    return t.toLowerCase()
      .replace(/[\u2018\u2019']/g, "")
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  /* Slugs are fixed per photo (keyed by its file), so the shuffle never
     changes them. If two photos in the album share a title, the later ones
     in file-name order get -2, -3, ... */
  var slugMap = null;
  function slugs() {
    if (slugMap) return slugMap;
    slugMap = [];
    var list = currentLinks().slice().sort(function (a, b) {
      var ka = a.getAttribute("data-full-jpg") || a.getAttribute("href") || "";
      var kb = b.getAttribute("data-full-jpg") || b.getAttribute("href") || "";
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
    var used = {};
    list.forEach(function (link) {
      var base = slugify(photoData(link).caption) || "photo";
      var s = base, n = 1;
      while (used[s]) { n++; s = base + "-" + n; }
      used[s] = true;
      slugMap.push({ link: link, slug: s });
    });
    return slugMap;
  }
  function slugFor(link) {
    var m = slugs();
    for (var i = 0; i < m.length; i++) if (m[i].link === link) return m[i].slug;
    return "";
  }
  function currentSlug() {
    var list = currentLinks();
    return list[index] ? slugFor(list[index]) : "";
  }
  function indexForSlug(slug) {
    var m = slugs();
    var list = currentLinks();
    for (var i = 0; i < m.length; i++) {
      if (m[i].slug === slug) return list.indexOf(m[i].link);
    }
    return -1;
  }
  function hashSlug() {
    var h = location.hash.replace(/^#/, "");
    try { h = decodeURIComponent(h); } catch (e) {}
    return h;
  }
  function pageUrl() { return location.pathname + location.search; }
  function urlWithSlug(slug) { return pageUrl() + (slug ? "#" + slug : ""); }

  /* Remove a leftover "#..." without adding a history entry. */
  function clearHash() {
    if (!location.hash || !canHistory) return;
    try { history.replaceState(history.state, "", pageUrl()); } catch (e) {}
  }

  function loaded() { root.classList.remove("is-loading"); }
  img.addEventListener("load", loaded);
  img.addEventListener("error", loaded);

  function photoData(link) {
    return {
      jpg: link.getAttribute("data-full-jpg") || link.getAttribute("href"),
      webp: link.getAttribute("data-full-webp") || "",
      mid: link.getAttribute("data-mid-webp") || "",
      width: +link.getAttribute("data-width") || 0,
      height: +link.getAttribute("data-height") || 0,
      // alt describes the photo (thumbnail alt); the caption is the photo's title (data-alt)
      alt: (link.querySelector("img") || {}).alt || link.getAttribute("data-alt") || "",
      caption: link.getAttribute("data-alt") || (link.querySelector("img") || {}).alt || "",
    };
  }

  function preload(i) {
    var list = currentLinks();
    if (list.length < 2) return;
    var d = photoData(list[(i + list.length) % list.length]);
    var u = d.webp || d.jpg;
    if (cache[u]) return;
    var im = new Image();
    im.decoding = "async";
    im.src = u;
    cache[u] = im;
  }

  function show(i) {
    var list = currentLinks();
    if (!list.length) return;
    index = (i + list.length) % list.length;
    var d = photoData(list[index]);
    img.alt = d.alt;
    if (d.width) img.setAttribute("width", d.width);
    if (d.height) img.setAttribute("height", d.height);
    /* Show the largest copy (the full web-size file) so right-click
       "Save image as" saves the full photo. */
    var w = d.webp || d.jpg;
    if (shownKey !== w) {
      shownKey = w;
      root.classList.add("is-loading");
      img.src = w;
      if (img.complete && img.naturalWidth) loaded();
    }
    nameEl.textContent = d.caption;
    countEl.textContent = (index + 1) + " / " + list.length;
    refreshSave();
    if (btnCopy.textContent !== "Copy link") {
      clearTimeout(copyTimer);
      btnCopy.textContent = "Copy link";
      btnCopy.classList.remove("is-done");
    }
    btnPrev.disabled = list.length < 2;
    btnNext.disabled = list.length < 2;
    preload(index + 1);
    preload(index - 1);
    if (pushed) {
      try { history.replaceState({ llLightbox: index }, "", urlWithSlug(currentSlug())); } catch (e) {}
    }
  }

  function lockScroll() {
    lockedY = window.scrollY || window.pageYOffset;
    document.body.style.top = -lockedY + "px";
    document.body.classList.add("lightbox-open");
  }
  function unlockScroll() {
    document.body.classList.remove("lightbox-open");
    document.body.style.top = "";
    window.scrollTo(0, lockedY);
  }

  function open(i, opts) {
    opts = opts || {};
    lastFocus = document.activeElement;
    if (clearTimer) { clearTimeout(clearTimer); clearTimer = 0; }
    isOpen = true;
    show(i);
    lockScroll();
    root.classList.add("is-open");
    if (coarse && !sessionStorageGet("ll-swipe-hint")) {
      root.classList.add("show-hint");
      setTimeout(function () { root.classList.remove("show-hint"); }, 2600);
      sessionStorageSet("ll-swipe-hint", "1");
    }
    var url = urlWithSlug(currentSlug());
    fromHash = false;
    pushed = false;
    if (opts.reopen) {
      pushed = canHistory;
    } else if (canHistory) {
      try {
        if (opts.fromHash && hashSlug() === currentSlug()) {
          /* Arrived by a photo link: this entry is the album without the
             hash; the next entry (same page, with the hash) shows the photo,
             so Back closes the viewer and stays on the album. */
          history.replaceState(null, "", pageUrl());
          history.pushState({ llLightbox: index }, "", url);
          fromHash = true;
        } else {
          history.pushState({ llLightbox: index }, "", url);
        }
        pushed = true;
      } catch (e) { pushed = false; }
    }
    btnClose.focus({ preventScroll: true });
  }

  function finishClose() {
    if (!isOpen) return;
    isOpen = false;
    root.classList.remove("is-open", "is-dragging");
    figure.style.transform = "";
    root.style.removeProperty("--fade");
    unlockScroll();
    clearTimer = setTimeout(function () {
      clearTimer = 0;
      img.removeAttribute("src");
      shownKey = "";
    }, 500);
    if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus({ preventScroll: true });
  }

  /* Close from the UI: step back through history so Back isn't "used up". */
  function close() {
    if (!isOpen) return;
    if (pushed && history.state && history.state.llLightbox !== undefined) {
      pushed = false;
      finishClose();
      history.back();
    } else {
      pushed = false;
      finishClose();
      clearHash();
    }
  }

  window.addEventListener("popstate", function (event) {
    var st = event.state;
    if (isOpen) {
      pushed = false;
      finishClose();
      clearHash();
      return;
    }
    /* Forward after Back closed the viewer: show the photo again. We are
       already on the viewer's history entry, so don't add another one. */
    if (st && st.llLightbox !== undefined && hashSlug()) {
      var i = indexForSlug(hashSlug());
      if (i >= 0) {
        open(i, { reopen: true });
      }
    }
  });

  /* Photo link opened in this tab while the album is already showing, or
     the hash edited by hand. */
  window.addEventListener("hashchange", function () {
    var slug = hashSlug();
    if (!slug) return;
    var i = indexForSlug(slug);
    if (i < 0) return;
    if (isOpen) { if (i !== index) show(i); return; }
    open(i, { fromHash: true });
  });

  function sessionStorageGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function sessionStorageSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }

  /* Slide to the next/previous photo. */
  function go(dir) {
    if (currentLinks().length < 2) return;
    if (reduce) { show(index + dir); return; }
    figure.style.transition = "transform 0.22s ease-in, opacity 0.22s ease-in";
    figure.style.transform = "translate3d(" + (-dir * 40) + "%,0,0)";
    figure.style.opacity = "0";
    setTimeout(function () {
      show(index + dir);
      figure.style.transition = "none";
      figure.style.transform = "translate3d(" + (dir * 40) + "%,0,0)";
      void figure.offsetWidth;
      figure.style.transition = "transform 0.32s cubic-bezier(0.2,0.7,0.2,1), opacity 0.32s ease";
      figure.style.transform = "";
      figure.style.opacity = "";
    }, 200);
  }

  document.addEventListener("click", function (event) {
    if (typeof event.target.closest !== "function") return;
    var link = event.target.closest(".photo-link");
    if (!link) return;
    var list = currentLinks();
    var i = list.indexOf(link);
    if (i < 0) return;
    event.preventDefault();
    open(i);
  });

  /* ---- Quiet caption actions: Copy link (the photo's own URL) and Save
     (the full web-size photo). Both stay inside the viewer. ---- */
  var btnCopy = root.querySelector(".lightbox-copy");
  var btnSave = root.querySelector(".lightbox-save");
  var copyTimer = 0;

  function permalink() {
    var slug = currentSlug();
    return location.origin && location.origin !== "null"
      ? location.origin + urlWithSlug(slug)
      : location.href;
  }
  function copyFallback(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.left = "-9999px";
    ta.style.opacity = "0";
    root.appendChild(ta);
    var ok = false;
    try {
      ta.focus({ preventScroll: true });
      ta.select();
      ta.setSelectionRange(0, text.length);
      ok = document.execCommand("copy");
    } catch (e) { ok = false; }
    ta.remove();
    btnCopy.focus({ preventScroll: true });
    return ok;
  }
  function copied(ok) {
    if (!ok) return;
    btnCopy.textContent = "Copied";
    btnCopy.classList.add("is-done");
    clearTimeout(copyTimer);
    copyTimer = setTimeout(function () {
      btnCopy.textContent = "Copy link";
      btnCopy.classList.remove("is-done");
    }, 1800);
  }
  btnCopy.addEventListener("click", function (event) {
    event.preventDefault();
    event.stopPropagation();
    var text = permalink();
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { copied(true); }, function () { copied(copyFallback(text)); });
    } else {
      copied(copyFallback(text));
    }
  });

  function fullPhoto() {
    var list = currentLinks();
    if (!list[index]) return null;
    var d = photoData(list[index]);
    var u = d.webp || d.jpg;
    var ext = (u.split("?")[0].match(/.([a-z0-9]+)$/i) || [0, "webp"])[1];
    return { url: u, name: (currentSlug() || "photo") + "." + ext };
  }
  function refreshSave() {
    var f = fullPhoto();
    if (!f) return;
    btnSave.setAttribute("href", f.url);
    btnSave.setAttribute("download", f.name);
  }
  function saveBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 4000);
  }
  btnSave.addEventListener("click", function (event) {
    event.stopPropagation();
    var f = fullPhoto();
    if (!f) { event.preventDefault(); return; }
    refreshSave();
    /* Fetch the file and save it from a blob, so the page (and the
       viewer's Back-button history) never navigates away. */
    if (window.fetch && window.Blob && window.URL && URL.createObjectURL) {
      event.preventDefault();
      fetch(f.url).then(function (r) {
        if (!r.ok) throw new Error(r.status);
        return r.blob();
      }).then(function (blob) {
        saveBlob(blob, f.name);
      }).catch(function () {
        var a = document.createElement("a");
        a.href = f.url;
        a.download = f.name;
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { a.remove(); }, 1000);
      });
    }
    /* Otherwise the link's own download attribute saves the photo. */
  });
  /* Keep swipes that start on the buttons from dragging the photo. */
  [btnCopy, btnSave].forEach(function (b) {
    b.addEventListener("touchstart", function (e) { e.stopPropagation(); }, { passive: true });
    b.addEventListener("touchmove", function (e) { e.stopPropagation(); }, { passive: true });
    b.addEventListener("touchend", function (e) { e.stopPropagation(); }, { passive: true });
  });

  btnClose.addEventListener("click", close);
  btnPrev.addEventListener("click", function () { go(-1); });
  btnNext.addEventListener("click", function () { go(1); });

  root.addEventListener("click", function (event) {
    if (moved) return;
    if (event.target === root || event.target === stage) close();
  });

  document.addEventListener("keydown", function (event) {
    if (!isOpen) return;
    if (event.key === "Escape") { event.preventDefault(); close(); }
    else if (event.key === "ArrowLeft") { event.preventDefault(); go(-1); }
    else if (event.key === "ArrowRight") { event.preventDefault(); go(1); }
    else if (event.key === "Tab") {
      var focusable = [btnClose, btnPrev, btnNext, btnCopy, btnSave].filter(function (b) {
        return !b.disabled && b.offsetParent !== null;
      });
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });

  /* ---- Touch: swipe left/right to browse, swipe down to close ---- */
  function zoomed() {
    return window.visualViewport && window.visualViewport.scale > 1.05;
  }
  var sx = 0, sy = 0, dx = 0, dy = 0, st = 0, axis = "", tracking = false, moved = false;

  root.addEventListener("touchstart", function (e) {
    moved = false;
    if (e.touches.length !== 1 || zoomed()) { tracking = false; return; }
    tracking = true; axis = "";
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = dy = 0; st = Date.now();
  }, { passive: true });

  root.addEventListener("touchmove", function (e) {
    if (!tracking) return;
    if (e.touches.length !== 1 || zoomed()) { tracking = false; resetDrag(); return; }
    dx = e.touches[0].clientX - sx; dy = e.touches[0].clientY - sy;
    if (!axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    if (!axis) return;
    moved = true;
    if (e.cancelable) e.preventDefault();
    root.classList.add("is-dragging");
    figure.style.transition = "none";
    if (axis === "x") {
      figure.style.transform = "translate3d(" + dx + "px,0,0)";
    } else if (dy > 0) {
      var p = Math.min(1, dy / 300);
      figure.style.transform = "translate3d(0," + dy + "px,0) scale(" + (1 - p * 0.12).toFixed(3) + ")";
      root.style.setProperty("--fade", (1 - p * 0.7).toFixed(3));
    }
  }, { passive: false });

  function resetDrag() {
    root.classList.remove("is-dragging");
    figure.style.transition = "transform 0.3s cubic-bezier(0.2,0.7,0.2,1)";
    figure.style.transform = "";
    root.style.removeProperty("--fade");
  }

  root.addEventListener("touchend", function () {
    if (!tracking) return;
    tracking = false;
    var dt = Math.max(1, Date.now() - st);
    var fast = Math.abs(dx) / dt > 0.45;
    if (axis === "x" && (Math.abs(dx) > window.innerWidth * 0.18 || (fast && Math.abs(dx) > 30))) {
      root.classList.remove("is-dragging");
      go(dx < 0 ? 1 : -1);
    } else if (axis === "y" && (dy > 110 || (dy / dt > 0.5 && dy > 40))) {
      close();
    } else {
      resetDrag();
    }
    setTimeout(function () { moved = false; }, 50);
  });
  root.addEventListener("touchcancel", function () { tracking = false; resetDrag(); });

  window.addEventListener("gallery:reshuffled", function () { if (isOpen) close(); clearHash(); });
  window.addEventListener("pageshow", function (event) { if (event.persisted && isOpen) close(); });

  /* Deep link: the grid has already been shuffled by gallery-shuffle.js
     (this script is deferred), so the photo opens in the shuffled order. */
  (function () {
    var slug = hashSlug();
    if (!slug) return;
    var i = indexForSlug(slug);
    if (i < 0) return; /* unknown hash: ignore */
    open(i, { fromHash: true });
  })();
})();
