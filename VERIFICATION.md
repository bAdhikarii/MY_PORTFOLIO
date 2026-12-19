# Portfolio verification

## Implementation

- Static HTML, CSS, and vanilla JavaScript; no build step or application backend.
- 16 HTML documents including the custom 404 page, 4 CSS files (3 active responsive stylesheets plus a legacy import shim), 2 runtime JavaScript files, and a dependency-free Node interaction test.
- Five retained project overviews: Consica Labs, NEXORA, CONSICA MAP, ESP / RC Vehicle Remote, and ConsicaSim.
- Prototype-only routes and seeded preview apps were removed. No synthetic learner records, sample scores, dashboard totals, randomized progress, or simulated hardware readings remain in the portfolio.

## Validation results

- `python3 scripts/verify_site.py` passes: all 16 HTML pages have the expected titles, one H1, canonical/social metadata, skip link and main landmark; sections have accessible names or headings; local links and assets resolve; image alternatives and intrinsic dimensions are present; form labels, ARIA references, navigation state, JSON-LD, sitemap, manifest icons, and domain consistency are checked.
- `node scripts/test_contact.js` passes theme-toggle state, mobile-menu open/close and Escape focus restoration, custom form validation, first-invalid focus and error feedback, normalized recipient email, encoded `mailto:` draft generation, and missing-recipient handling. The test uses a small DOM mock; it is not a browser test.
- `html-validate` 11.29.0 passes all HTML documents using the recommended rules with only its `void-style` and `doctype-style` conventions disabled (the pages use valid HTML5 void-element syntax and lowercase `<!doctype html>`).
- CSS Tree parsed all 4 stylesheets successfully: 996 declarations across base, tablet, and mobile styles; the legacy import shim also parses cleanly. Local CSS URLs and brace balance also pass the repository verifier.
- A Python static HTTP server returned HTTP 200 for 22 page and asset requests, including all retained project routes, the WebP portrait variants, CSS, JavaScript, manifest, and sitemap.
- `git diff --check` passes.
- Representative contrast checks pass WCAG AA for normal text: muted light text `#626268` on the darker light surface `#e4e4e1` is 4.76:1; the light focus color `#355fe5` on `#f6f6f3` is 4.95:1; dark muted text `#a8a7a2` on `#111112` is 7.83:1. This is a targeted token check, not a complete rendered-page contrast audit.
- The homepage uses responsive WebP portrait assets (754×998, 44,020 bytes; 480×635, 26,612 bytes), with the original PNG as a compatibility fallback. The Consica Labs preview image is 87,371 bytes and the Open Graph card is 10,612 bytes.

## Browser and responsive QA limitation

No browser executable is installed in the environment, so screenshots, interactive browser testing, and real-device viewport verification were not performed. Responsive breakpoints and interaction behavior were reviewed statically and through the DOM-mock test; visual layout and assistive-technology testing should still be completed in a browser before deployment.

## Content policy

Dates, institutions, outcomes, and measurements are not displayed when they are not present as supported portfolio facts. Project descriptions remain scoped to documented concepts and project work. External company and product sites are linked directly rather than embedded as live previews; their current availability was not independently checked.
