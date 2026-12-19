#!/usr/bin/env python3
"""Dependency-free source checks for the static portfolio."""

from __future__ import annotations

import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
ERRORS: list[str] = []
CHECKS: list[str] = []


def error(path: Path, message: str) -> None:
    ERRORS.append(f"{path.relative_to(ROOT)}: {message}")


def local_target(source: Path, value: str) -> Path | None:
    parsed = urlsplit(value.strip())
    if parsed.scheme or parsed.netloc:
        return None
    raw_path = unquote(parsed.path)
    if raw_path.startswith("/"):
        target = ROOT / raw_path.lstrip("/")
    elif raw_path:
        target = source.parent / raw_path
    else:
        target = source

    if target.is_dir() or (raw_path.endswith("/") and not target.suffix):
        target = target / "index.html"
    return target.resolve()


class PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.ids: list[str] = []
        self.references: list[tuple[str, str, str, str]] = []
        self.images: list[dict[str, str | None]] = []
        self.blank_links: list[tuple[str, str, str]] = []
        self.headings: list[tuple[int, str]] = []
        self.current_heading: list[str] | None = None
        self.h1_count = 0
        self.title = ""
        self.meta: dict[tuple[str, str], str] = {}
        self.canonicals: list[str] = []
        self.main_id = False
        self.skip_link = False
        self.labels: list[str] = []
        self.input_ids: list[str] = []
        self.controls: list[dict[str, str | None]] = []
        self.aria_references: list[tuple[str, str]] = []
        self.buttons_without_names: list[str] = []
        self.nav_current = {"primary": 0, "mobile": 0}
        self.sections_without_names = 0
        self._sections: list[dict[str, bool]] = []
        self._current_nav: str | None = None
        self._button_attrs: dict[str, str | None] | None = None
        self._button_buffer: list[str] = []
        self.jsonld_blocks: list[str] = []
        self._in_title = False
        self._title_buffer: list[str] = []
        self._in_jsonld = False
        self._jsonld_buffer: list[str] = []
        self._in_anchor = False
        self._anchor_buffer: list[str] = []
        self._anchor_href = ""
        self._anchor_aria_label = ""
        self._anchor_alt = False
        self._form: dict[str, str | list[str]] | None = None
        self.forms: list[dict[str, str | list[str]]] = []
        self.duplicate_attributes: list[str] = []
        self.inline_styles = 0
        self.lang = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        names = [name for name, _ in attrs]
        duplicate_names = sorted({name for name in names if names.count(name) > 1})
        if duplicate_names:
            self.duplicate_attributes.append(f"<{tag}> duplicate {', '.join(duplicate_names)}")
        data = dict(attrs)

        for attribute in ("aria-labelledby", "aria-describedby", "aria-controls", "aria-owns", "aria-activedescendant", "aria-details", "aria-errormessage"):
            value = data.get(attribute)
            if value:
                self.aria_references.extend((attribute, token) for token in value.split())

        if tag == "section":
            self._sections.append({"labeled": bool(data.get("aria-label") or data.get("aria-labelledby")), "heading": False})
        if tag == "nav":
            label = (data.get("aria-label") or "").lower()
            self._current_nav = "primary" if label == "primary navigation" else "mobile" if label == "mobile navigation" else None
        if tag == "a" and data.get("aria-current") == "page" and self._current_nav:
            self.nav_current[self._current_nav] += 1

        if data.get("style"):
            self.inline_styles += 1
        if tag == "html":
            self.lang = data.get("lang", "") or ""
        if "id" in data:
            self.ids.append(data["id"] or "")
        if tag == "main" and data.get("id") == "main" and data.get("tabindex") == "-1":
            self.main_id = True
        if tag == "a":
            href = data.get("href", "") or ""
            self._in_anchor = True
            self._anchor_buffer = []
            self._anchor_href = href
            self._anchor_aria_label = data.get("aria-label") or data.get("aria-labelledby") or ""
            self._anchor_alt = False
            if href == "#main":
                self.skip_link = True
            if data.get("target", "").lower() == "_blank":
                self.blank_links.append((href, data.get("rel", "") or "", "anchor"))
            if href:
                self.references.append(("href", href, tag, data.get("rel", "") or ""))
        if tag == "button":
            self._button_attrs = data
            self._button_buffer = []
        if tag == "link":
            href = data.get("href", "") or ""
            rel = data.get("rel", "") or ""
            if href:
                self.references.append(("href", href, tag, rel))
            if "canonical" in rel.lower().split():
                self.canonicals.append(href)
        if tag in ("script", "img", "source", "video", "audio", "iframe"):
            for attribute in ("src", "poster"):
                value = data.get(attribute)
                if value:
                    self.references.append((attribute, value, tag, ""))
            if data.get("srcset"):
                for candidate in (data["srcset"] or "").split(","):
                    url = candidate.strip().split()
                    if url:
                        self.references.append(("srcset", url[0], tag, ""))
        if tag == "img":
            self.images.append({
                "src": data.get("src"),
                "alt": data.get("alt"),
                "width": data.get("width"),
                "height": data.get("height"),
            })
            if self._in_anchor and data.get("alt"):
                self._anchor_alt = True
        if tag == "meta":
            key = data.get("name") or data.get("property")
            if key:
                self.meta[("name" if data.get("name") else "property", key)] = data.get("content", "") or ""
        if tag == "title":
            self._in_title = True
            self._title_buffer = []
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6"):
            for section in self._sections:
                section["heading"] = True
            level = int(tag[1])
            if level == 1:
                self.h1_count += 1
            self.current_heading = [str(level), ""]
        if tag == "label" and data.get("for"):
            self.labels.append(data["for"])
        if tag in ("input", "textarea", "select") and data.get("type", "").lower() != "hidden":
            control_id = data.get("id", "") or ""
            if control_id:
                self.input_ids.append(control_id)
            self.controls.append({
                "tag": tag,
                "id": control_id,
                "aria-label": data.get("aria-label"),
                "aria-labelledby": data.get("aria-labelledby"),
            })
        if tag == "form":
            self._form = {
                "action": data.get("action", "") or "",
                "method": data.get("method", "get") or "get",
                "fields": [],
            }
        if self._form is not None and tag in ("input", "textarea", "select"):
            fields = self._form["fields"]
            assert isinstance(fields, list)
            fields.append(data.get("name", "") or "")
        if tag == "script" and data.get("type", "").lower() == "application/ld+json":
            self._in_jsonld = True
            self._jsonld_buffer = []

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)
        self.handle_endtag(tag)

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self._title_buffer.append(data)
        if self.current_heading is not None:
            self.current_heading[1] += data
        if self._in_anchor:
            self._anchor_buffer.append(data)
        if self._button_attrs is not None:
            self._button_buffer.append(data)
        if self._in_jsonld:
            self._jsonld_buffer.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "title" and self._in_title:
            self.title = " ".join("".join(self._title_buffer).split())
            self._in_title = False
        if tag in ("h1", "h2", "h3", "h4", "h5", "h6") and self.current_heading is not None:
            self.headings.append((int(self.current_heading[0]), " ".join(self.current_heading[1].split())))
            self.current_heading = None
        if tag == "a" and self._in_anchor:
            self._in_anchor = False
            name = " ".join("".join(self._anchor_buffer).split())
            has_labelledby = bool(self._anchor_aria_label)
            if not name and not has_labelledby and not self._anchor_alt and self._anchor_href:
                self.duplicate_attributes.append(f"empty link text for {self._anchor_href}")
        if tag == "button" and self._button_attrs is not None:
            text = " ".join("".join(self._button_buffer).split())
            if not text and not self._button_attrs.get("aria-label") and not self._button_attrs.get("aria-labelledby"):
                self.buttons_without_names.append("button without accessible text or label")
            self._button_attrs = None
        if tag == "section" and self._sections:
            section = self._sections.pop()
            if not section["labeled"] and not section["heading"]:
                self.sections_without_names += 1
        if tag == "nav":
            self._current_nav = None
        if tag == "script" and self._in_jsonld:
            self.jsonld_blocks.append("".join(self._jsonld_buffer))
            self._in_jsonld = False
        if tag == "form" and self._form is not None:
            self.forms.append(self._form)
            self._form = None


def check_html(path: Path) -> None:
    parser = PageParser()
    try:
        parser.feed(path.read_text(encoding="utf-8"))
    except Exception as exc:  # HTMLParser is intentionally permissive; report file-specific parser failures.
        error(path, f"could not parse HTML: {exc}")
        return

    if not parser.lang:
        error(path, "missing html lang attribute")
    if not parser.title:
        error(path, "missing page title")
    if "width=device-width" not in parser.meta.get(("name", "viewport"), ""):
        error(path, "missing responsive viewport declaration")
    if parser.h1_count != 1:
        error(path, f"expected exactly one H1, found {parser.h1_count}")
    if parser.sections_without_names:
        error(path, f"{parser.sections_without_names} section(s) lack an accessible name or heading")
    previous_level = 0
    for level, text in parser.headings:
        if previous_level and level > previous_level + 1:
            error(path, f"heading level skipped before H{level}: {text}")
        previous_level = level
    if not parser.main_id:
        error(path, "main landmark should have id=main and tabindex=-1")
    if not parser.skip_link:
        error(path, "missing skip link to #main")
    if path.name != "404.html":
        description = parser.meta.get(("name", "description"), "").strip()
        if not description:
            error(path, "missing meta description")
        if len(parser.canonicals) != 1:
            error(path, f"expected one canonical URL, found {len(parser.canonicals)}")
        else:
            relative = path.relative_to(ROOT)
            route = "/" if relative == Path("index.html") else "/" + relative.parent.as_posix().strip("/") + "/"
            domain = (ROOT / "CNAME").read_text(encoding="utf-8").strip()
            expected = f"https://{domain}{route}"
            if parser.canonicals[0] != expected:
                error(path, f"canonical should be {expected}, got {parser.canonicals[0]}")
            for property_name in ("og:title", "og:description", "og:url", "og:image", "twitter:card", "twitter:title", "twitter:description", "twitter:image"):
                key = ("property", property_name) if property_name.startswith("og:") else ("name", property_name)
                if not parser.meta.get(key, "").strip():
                    error(path, f"missing social metadata: {property_name}")
            if parser.meta.get(("property", "og:url")) != expected:
                error(path, "og:url should match the canonical URL")
            for property_name, key in (("og:image", ("property", "og:image")), ("twitter:image", ("name", "twitter:image"))):
                image_url = parser.meta.get(key, "")
                image_parts = urlsplit(image_url)
                if image_parts.scheme != "https" or image_parts.netloc != domain:
                    error(path, f"{property_name} should use the HTTPS production domain")
                elif not local_target(path, image_parts.path).exists():
                    error(path, f"{property_name} does not resolve to a local image: {image_url}")
    elif parser.meta.get(("name", "robots")) != "noindex, follow":
        error(path, "404 page should be noindex, follow")

    duplicates = sorted({value for value in parser.ids if parser.ids.count(value) > 1})
    if duplicates:
        error(path, f"duplicate ids: {', '.join(duplicates)}")
    ids = set(parser.ids)
    for attribute, reference in parser.aria_references:
        if reference not in ids:
            error(path, f"{attribute} references missing id #{reference}")
    for control in parser.controls:
        control_id = control["id"] or ""
        labelled = bool(control["aria-label"] or control["aria-labelledby"] or (control_id and control_id in parser.labels))
        if not labelled:
            error(path, f"unlabelled form control: {control['tag']}#{control_id}")
    for name in parser.buttons_without_names:
        error(path, name)
    for nav_name, count in parser.nav_current.items():
        if count > 1:
            error(path, f"{nav_name} navigation has {count} aria-current links")
    if parser.nav_current["primary"] and parser.nav_current["mobile"] != 1:
        error(path, "active primary navigation item should also be current in the mobile navigation")
    for duplicate in parser.duplicate_attributes:
        error(path, duplicate)
    if parser.inline_styles:
        error(path, f"found {parser.inline_styles} inline style attribute(s)")

    for image in parser.images:
        if image["alt"] is None:
            error(path, f"image has no alt attribute: {image['src']}")
        if not image["width"] or not image["height"]:
            error(path, f"image needs intrinsic width and height: {image['src']}")

    for target, rel, _kind in parser.blank_links:
        rel_tokens = set(rel.lower().split())
        if not {"noopener", "noreferrer"}.issubset(rel_tokens):
            error(path, f"new-tab link needs rel=noopener noreferrer: {target}")

    for form in parser.forms:
        if form["method"].lower() == "get":
            error(path, "form defaults to GET; avoid placing message data in a URL")
        if not str(form["action"]).startswith("mailto:"):
            error(path, "contact form should explicitly use a mailto fallback")
        field_names = set(form["fields"])
        if {"name", "email", "subject", "message"} - field_names:
            error(path, "contact form is missing a named field")
    for block in parser.jsonld_blocks:
        try:
            json.loads(block)
        except json.JSONDecodeError as exc:
            error(path, f"invalid JSON-LD: {exc}")

    for attribute, value, _tag, _rel in parser.references:
        if value.startswith("#"):
            if unquote(value[1:]) not in parser.ids:
                error(path, f"broken internal fragment {value}")
            continue
        if value.lower().startswith("javascript:"):
            error(path, f"javascript: URL is not allowed: {value}")
            continue
        target = local_target(path, value)
        if target is not None and not target.exists():
            error(path, f"broken local {attribute}: {value}")


def check_css() -> None:
    for path in sorted((ROOT / "assets/css").rglob("*.css")):
        text = path.read_text(encoding="utf-8")
        stripped = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
        depth = 0
        for char in stripped:
            if char == "{":
                depth += 1
            elif char == "}":
                depth -= 1
                if depth < 0:
                    error(path, "unexpected closing brace")
                    break
        if depth:
            error(path, f"unbalanced CSS braces: {depth}")
        for match in re.finditer(r"url\((.*?)\)", text, flags=re.I | re.S):
            value = match.group(1).strip().strip("\"'")
            if not value or value.startswith(("data:", "http:", "https:", "#")):
                continue
            target = (path.parent / unquote(urlsplit(value).path)).resolve()
            if not target.exists():
                error(path, f"broken CSS url(): {value}")
        for match in re.finditer(r"@import\s+url\([\"']?(.*?)[\"']?\)", text, flags=re.I):
            value = match.group(1).strip()
            target = (path.parent / value).resolve()
            if not target.exists():
                error(path, f"broken CSS import: {value}")
    CHECKS.append("CSS braces and local url()/@import targets")


def check_data() -> None:
    domain = (ROOT / "CNAME").read_text(encoding="utf-8").strip()
    projects = json.loads((ROOT / "assets/data/projects.json").read_text(encoding="utf-8"))
    if len(projects) != 5:
        error(Path("assets/data/projects.json"), f"expected 5 retained projects, found {len(projects)}")
    for project in projects:
        for key in ("id", "slug", "title", "description", "category"):
            if not project.get(key):
                error(Path("assets/data/projects.json"), f"project {project.get('id')} missing {key}")

    sitemap = ET.parse(ROOT / "sitemap.xml").getroot()
    namespace = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    locations = [node.text or "" for node in sitemap.findall("sm:url/sm:loc", namespace)]
    if not locations:
        error(Path("sitemap.xml"), "no sitemap URLs found")
    for location in locations:
        parts = urlsplit(location)
        if parts.scheme != "https" or parts.netloc != domain:
            error(Path("sitemap.xml"), f"URL does not use the HTTPS CNAME domain {domain}: {location}")
        target = local_target(ROOT / "index.html", parts.path)
        if target is not None and not target.exists():
            error(Path("sitemap.xml"), f"URL has no matching static page: {location}")

    manifest_path = ROOT / "site.webmanifest"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for key in ("name", "short_name", "start_url", "display", "background_color", "theme_color", "icons"):
        if key not in manifest:
            error(Path("site.webmanifest"), f"missing manifest field {key}")
    for icon in manifest.get("icons", []):
        target = (ROOT / icon.get("src", "")).resolve()
        if not target.exists():
            error(Path("site.webmanifest"), f"missing app icon: {icon.get('src')}")
    css = (ROOT / "assets/css/base.css").read_text(encoding="utf-8")
    light_background = re.search(r"--background:\s*(#[0-9a-fA-F]{6})", css)
    if light_background and manifest.get("theme_color", "").lower() != light_background.group(1).lower():
        error(Path("site.webmanifest"), "theme_color should match the light CSS background")
    robots = (ROOT / "robots.txt").read_text(encoding="utf-8")
    if f"https://{domain}/sitemap.xml" not in robots:
        error(Path("robots.txt"), "missing sitemap URL for the CNAME domain")
    CHECKS.append("project JSON, sitemap XML, and CNAME/robots consistency")


def check_javascript() -> None:
    node = subprocess.run(["node", "--version"], capture_output=True, text=True)
    if node.returncode != 0:
        print("SKIP: node --check (Node.js is not installed)")
        return
    javascript_files = sorted((ROOT / "assets/js").glob("*.js")) + [ROOT / "scripts/test_contact.js"]
    for path in javascript_files:
        result = subprocess.run(["node", "--check", str(path)], capture_output=True, text=True)
        if result.returncode:
            error(path, result.stderr.strip() or "JavaScript syntax check failed")
    test_path = ROOT / "scripts/test_contact.js"
    result = subprocess.run(["node", str(test_path)], capture_output=True, text=True)
    if result.returncode:
        error(test_path, result.stderr.strip() or result.stdout.strip() or "contact interaction test failed")
    CHECKS.append("JavaScript syntax and contact-form interaction tests")


def main() -> int:
    pages = sorted(path for path in ROOT.rglob("*.html") if ".git" not in path.parts)
    for page in pages:
        check_html(page)
    CHECKS.append(f"{len(pages)} HTML documents, headings, metadata, assets, and local links")
    check_css()
    check_data()
    check_javascript()

    if ERRORS:
        print(f"FAIL: {len(ERRORS)} issue(s) found")
        for item in ERRORS:
            print(f" - {item}")
        return 1

    print("PASS: " + "; ".join(CHECKS))
    return 0


if __name__ == "__main__":
    sys.exit(main())
