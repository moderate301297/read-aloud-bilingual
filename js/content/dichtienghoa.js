// Loaded after html-doc.js, then overrides getNextPageUrl below (the chapter id
// in the URL is a global sequential id, not a per-novel one, so the generic
// last-segment increment jumps to another novel — see that override).
// Matched by domain regardless of TLD (.net, .app, …) — the site rotates TLDs —
// and additionally by DOM fingerprint in content.js for brand-new domains.
//
// dichtienghoa wraps EVERY word in its own <i> tag (word-by-word Hán–Việt
// lookup). The generic parser drops to its low threshold and treats each <i> as
// a separate paragraph, so playback shatters into one-word "lines". This handler
// reads the whole .chapter-body via innerText — which concatenates the <i> words
// back into full Vietnamese sentences — and splits paragraphs on the <br><br>
// the site uses between them.

readAloudDoc.getCurrentIndex = function() {
  return 0
}

// The chapter URL is /truyen/<novelId>/<chapterId>, where <chapterId> is a
// GLOBAL sequential id (shared across every novel), so incrementing it — what
// the generic html-doc heuristic does — lands on some OTHER novel's chapter.
// The site's own next-chapter control is a Vue <button> (data-v-*), not an
// <a href>, so there is no link to read: the next path is computed in JS on
// click.
//
// So drive the site's own navigation, the way the lacatruyen handler drives its
// reveal: click the real "Chương sau" button, wait for Vue Router to update the
// URL, and return that. Never fabricate a URL by arithmetic — a wrong guess
// jumps to a different novel. If the click doesn't route to a same-novel
// chapter (end of novel, paywall, login wall), return null so the player shows
// the "switch chapter manually" notice instead of navigating somewhere wrong.
readAloudDoc.getNextPageUrl = async function() {
  var startUrl = location.href
  var here = location.pathname.replace(/\/+$/, "")
  var novelPrefix = here.split("/").slice(0, -1).join("/")   // path without the chapter id

  // A URL is a valid "next" only if it stays on this host AND this novel,
  // differing from the current page just in the trailing chapter segment.
  function sameNovel(href) {
    try {
      var u = new URL(href, location.href)
      if (u.host !== location.host) return false
      var p = u.pathname.replace(/\/+$/, "")
      return p !== here && p.indexOf(novelPrefix + "/") === 0
    } catch (e) {
      return false
    }
  }

  // 1. A genuine <a> next-chapter link, in case the site ever renders one.
  var anchorSelectors = ['a[rel="next"]', "a.next-chap", "a.next-chapter", "a.chapter-next"]
  for (var i = 0; i < anchorSelectors.length; i++) {
    var a = document.querySelector(anchorSelectors[i])
    if (a && a.href && sameNovel(a.href)) return a.href
  }

  // The effective href of a clickable: its own href, or the nearest ancestor
  // anchor's (an icon/arrow <span> inside a <router-link> has no href itself).
  // Returns "" for a true hrefless control (the Vue next <button>).
  function hrefOf(el) {
    var a = (el.getAttribute && el.getAttribute("href") != null) ? el : (el.closest ? el.closest("a[href]") : null)
    return a && a.href ? a.href : ""
  }

  // 2. The "Chương sau" control: a short-labelled clickable reading "next"
  // (sau/tiếp/➡/»/→) but NOT "previous" (trước/⬅/«/←). Covers <button>, <a>,
  // and role=button so it survives markup tweaks.
  //
  // CRITICAL: clicking is irreversible — a wrong click navigates the tab before
  // we can validate. The site's menu/promo links (e.g. "Hướng dẫn những truyện
  // »") are anchors matching the arrow glyph but pointing OFF this novel. So any
  // candidate that carries an href MUST already point to a same-novel chapter;
  // otherwise it is site chrome, never the next-chapter control (which is a
  // hrefless Vue <button> computing its path on click). This guard — not the
  // post-click sameNovel poll — is what stops the jump to a wrong page.
  function findNextChapterButton() {
    var nextRe = /(chương\s*)?(sau|tiếp)\b|\bnext\b|➡|»|→/i
    var prevRe = /trước|\bprev\b|⬅|«|←/i
    var cands = document.querySelectorAll('button, a, [role="button"], .nav-btn')
    for (var k = 0; k < cands.length; k++) {
      var el = cands[k]
      var txt = (el.textContent || "").trim()
      if (!txt || txt.length > 30) continue
      if (prevRe.test(txt)) continue
      if (!nextRe.test(txt)) continue
      var href = hrefOf(el)
      if (href && !sameNovel(href)) continue   // off-novel link → site chrome, skip
      return el
    }
    return null
  }

  var btn = findNextChapterButton()
  if (!btn) return null

  // If it resolves to a real same-novel chapter link, use it directly — no
  // click, nothing to undo.
  var btnHref = hrefOf(btn)
  if (btnHref && sameNovel(btnHref)) return btnHref

  // Otherwise it is the hrefless Vue <button>: clicking routes in-app. Poll
  // until location.href becomes a same-novel URL, up to 10s. If it routes
  // anywhere else (end of novel, paywall), return null and leave navigation to
  // the player's manual-switch notice.
  btn.click()
  var deadline = Date.now() + 10000
  while (Date.now() < deadline) {
    if (location.href !== startUrl && sameNovel(location.href)) return location.href
    await new Promise(function(resolve) { setTimeout(resolve, 120) })
  }
  return null
}

readAloudDoc.getTexts = async function(index) {
  if (index != 0) return null

  // dichtienghoa.net is a Vue SPA — after auto-next navigation the chapter body
  // renders asynchronously. Wait until it's fully loaded and stable (up to 45s)
  // before reading, so we never grab partial content and rapid-fire to the next
  // chapter. Falls back to a direct query if the shared helper isn't present.
  var container = readAloudDoc.waitForStableText
    ? await readAloudDoc.waitForStableText([".chapter-body", ".chapter-content"], {minLen: 100, maxWaitMs: 45000})
    : (document.querySelector(".chapter-body") || document.querySelector(".chapter-content"))
  if (!container || !container.innerText || container.innerText.trim().length < 50) return null

  var texts = []

  // Chapter title
  var heading = document.querySelector(".chapter-title, h1, h2")
  if (heading) {
    var headingText = (heading.innerText || "").trim()
    if (headingText) texts.push(headingText)
  }

  // innerText renders each <i> word as visible text and <br><br> as blank lines.
  // Split on blank lines into paragraphs, collapse the rest of the whitespace.
  container.innerText.split(/\n{2,}/).forEach(function(block) {
    var t = block.replace(/\s+/g, " ").trim()
    if (t) texts.push(t)
  })

  return texts.filter(isNotEmpty)
}
