# Bikram Adhikari — Static Portfolio

This repository is a framework-free portfolio built from semantic HTML, authored CSS, and vanilla JavaScript. It has no build step or application backend.

## Content and presentation

The site presents the work and professional identity of Bikram Adhikari. Project pages are deliberately concise: they keep the project summaries, roles, technology names, and links already represented in the portfolio, while omitting unsupported dates, outcomes, student records, telemetry readings, and progress metrics.

The project listing and detail pages do not embed seeded preview apps. Prototype-only pages with synthetic learner profiles, sample scores, simulated vehicle telemetry, and generated progress values have been removed. Company and product websites are linked directly rather than embedded.

The visual system uses a warm neutral canvas, editorial serif and sans-serif typography, fine dividers, responsive project and capability cards, a homepage portrait, and light/dark themes. It avoids percentage-based skill ratings and fabricated achievement metrics.

Project summaries are kept in `assets/data/projects.json`. That file contains only the concise project-level information shown across the portfolio; it is not a source of generated demo records.

## Run locally

Serve the repository root with any static web server. For example:

```bash
python3 -m http.server 8080 --bind 0.0.0.0
```

Then open `http://localhost:8080`.

## Verify the source

Run the structural and interaction checks from the repository root (requires Python 3 and Node.js; no third-party packages are used):

```bash
python3 scripts/verify_site.py
```

The verifier checks page metadata and local references, accessibility-oriented markup basics, project and sitemap data, manifest assets, JavaScript syntax, and the contact-form draft flow.

## Configure contact links

Edit `assets/js/site-config.js` and add only verified values for:

- `email`
- `linkedin`
- `github`
- `company`

The contact form validates in the browser and opens a `mailto:` draft when an email is configured. It does not claim to submit to a backend.

## Production domain and SEO

The repository's `CNAME` file configures `badhikari.com.np`. Canonical links, social-preview URLs, `sitemap.xml`, and `robots.txt` use the absolute production domain. Update them together with `CNAME` if the deployment domain changes.

## Implementation notes

- The deployed folder is the final site; there is no compilation step.
- Theme switching, responsive navigation, contact form validation, and the current year use vanilla JavaScript.
- The site itself does not use React or Next.js; technologies mentioned on the portfolio refer to professional capabilities, not the site's implementation.
