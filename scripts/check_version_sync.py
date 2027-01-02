#!/usr/bin/env python3
"""Verify strict version/build synchronization, catalog parity, PDF DLP hygiene, and zero forbidden dashes across all 4 platforms."""

from __future__ import annotations

import json
import os
import pathlib
import re
import sys
import zlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
FORBIDDEN_DASH_RE = re.compile(r"[\u2012\u2013\u2014\u2015\u00b7\u2026]")
EXCLUDED_DIRS = {".git", ".gradle", ".kotlin", "build", "vendor", ".agents", "docs", "WORK", "node_modules"}
TEXT_EXTS = {
    ".kt", ".kts", ".swift", ".js", ".mjs", ".css", ".html", ".json",
    ".yml", ".yaml", ".md", ".py", ".sh", ".conf", ".xml", ".plist", ".pro",
}


def read_text(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


def extract(pattern: str, rel: str) -> str:
    m = re.search(pattern, read_text(rel), re.M)
    if not m:
        raise ValueError(f"Pattern not found in {rel}: {pattern}")
    return m.group(1)


def extract_pdf_text_chunks(pdf_path: pathlib.Path) -> tuple[str, bool]:
    """Extract readable text from PDF using PyMuPDF if available, plus pure-stdlib FlateDecode fallback.

    Returns (text, has_structured_text_extractor). U+FFFD glyph checks only apply when a real
    PDF text extractor (PyMuPDF or UTF-8 text streams) is used, avoiding false positives from
    arbitrary 0xFF 0xFD byte pairs inside embedded TrueType font streams.
    """
    chunks: list[str] = []
    raw_bytes = pdf_path.read_bytes()
    chunks.append(raw_bytes.decode("latin-1", errors="ignore"))

    try:
        import pymupdf  # type: ignore

        with pymupdf.open(pdf_path) as doc:
            for page in doc:
                chunks.append(page.get_text("text"))
        return ("\n".join(chunks), True)
    except Exception:
        pass

    # Pure-stdlib fallback for CI without PyMuPDF: decompress FlateDecode PDF streams
    # Skip binary font blobs (TrueType/OpenType/CFF headers) to prevent false-positive UTF-16 hits
    for m in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", raw_bytes, re.S):
        stream_data = m.group(1)
        try:
            decompressed = zlib.decompress(stream_data)
            if decompressed.startswith((b"\x00\x01\x00\x00", b"OTTO", b"true", b"ttcf")):
                continue
            chunks.append(decompressed.decode("utf-8", errors="ignore"))
            if decompressed.startswith(b"\xfe\xff"):
                chunks.append(decompressed[2:].decode("utf-16-be", errors="ignore"))
        except Exception:
            pass
    return ("\n".join(chunks), False)


def check_docs_pdfs(expected_version: str) -> list[str]:
    errors: list[str] = []
    docs_dir = ROOT / "docs"
    if not docs_dir.exists():
        return ["MISSING_DOCS_DIR: docs/ does not exist"]

    pdfs = sorted(docs_dir.glob("*.pdf"))
    expected_pdfs = {
        f"IntraService_Mobile_{expected_version}_Android_Инструкция.pdf",
        f"IntraService_Mobile_{expected_version}_iOS_IPA_Инструкция.pdf",
        f"IntraService_Mobile_{expected_version}_PWA_Инструкция.pdf",
    }
    actual_names = {p.name for p in pdfs}
    if actual_names != expected_pdfs:
        errors.append(f"PDF_SET_MISMATCH: expected {sorted(expected_pdfs)}, found {sorted(actual_names)}")

    dlp_patterns = [
        ("C:/Users/", re.compile(r"C:[\\/]Users[\\/]", re.IGNORECASE)),
        ("AppData/Local/Temp", re.compile(r"AppData[\\/]Local[\\/]Temp", re.IGNORECASE)),
        ("file:///", re.compile(r"file:///", re.IGNORECASE)),
    ]
    for pdf_path in pdfs:
        txt, has_extractor = extract_pdf_text_chunks(pdf_path)
        for label, pat in dlp_patterns:
            if pat.search(txt):
                errors.append(f"PDF_HYGIENE_LEAK ({label}) in {pdf_path.relative_to(ROOT)}")
        if has_extractor and "\ufffd" in txt:
            errors.append(f"PDF_HYGIENE_LEAK (U+FFFD) in {pdf_path.relative_to(ROOT)}")
    return errors


def main() -> int:
    ios_plist_ver = extract(r"<key>CFBundleShortVersionString</key>\s*<string>([^<]+)</string>", "ios/IntraServiceMobile/Info.plist")
    ios_plist_bld = extract(r"<key>CFBundleVersion</key>\s*<string>([^<]+)</string>", "ios/IntraServiceMobile/Info.plist")
    ios_proj_ver = extract(r'MARKETING_VERSION:\s*"([^"]+)"', "ios/project.yml")
    ios_proj_bld = extract(r'CURRENT_PROJECT_VERSION:\s*"?(\d+)"?', "ios/project.yml")

    versions = {
        "android_gradle": extract(r'versionName\s*=\s*"([^"]+)"', "app/build.gradle.kts"),
        "ios_project_yml": ios_proj_ver,
        "ios_info_plist": ios_proj_ver if ios_plist_ver == "$(MARKETING_VERSION)" else ios_plist_ver,
        "ios_models_fallback": extract(r'static let fallbackAppVersion\s*=\s*"([^"]+)"', "ios/IntraServiceMobile/Sources/Models/IntraModels.swift"),
        "pwa_constants": extract(r"export const APP_VERSION = '([^']+)'", "pwa/js/constants.js"),
        "pwa_sw": extract(r"const CACHE_NAME = 'intra-pwa-([^']+)'", "pwa/sw.js"),
        "pwa_index_storm_prism_css": extract(r'href="\./vendor/storm_prism/storm_prism\.css\?v=([^"]+)"', "pwa/index.html"),
        "pwa_index_css": extract(r'href="\./css/app\.css\?v=([^"]+)"', "pwa/index.html"),
        "pwa_index_storm_prism_js": extract(r'src="\./vendor/storm_prism/storm_prism\.js\?v=([^"]+)"', "pwa/index.html"),
        "pwa_index_js": extract(r'src="\./js/app\.js\?v=([^"]+)"', "pwa/index.html"),
        "portal_index_leaflet_css": extract(r'href="/vendor/leaflet/leaflet\.css\?v=([^"]+)"', "server/public/index.html"),
        "portal_index_storm_prism_css": extract(r'href="/vendor/storm_prism/storm_prism\.css\?v=([^"]+)"', "server/public/index.html"),
        "portal_index_css": extract(r'href="\./portal\.css\?v=([^"]+)"', "server/public/index.html"),
        "portal_index_leaflet_js": extract(r'src="/vendor/leaflet/leaflet\.js\?v=([^"]+)"', "server/public/index.html"),
        "portal_index_storm_prism_js": extract(r'src="/vendor/storm_prism/storm_prism\.js\?v=([^"]+)"', "server/public/index.html"),
        "portal_index_js": extract(r'src="\./portal\.js\?v=([^"]+)"', "server/public/index.html"),
        "server_package": json.loads(read_text("server/package.json"))["version"],
        "server_js": extract(r"const SERVER_VERSION = '([^']+)'", "server/src/server.js"),
    }

    builds = {
        "android_gradle": extract(r"versionCode\s*=\s*(\d+)", "app/build.gradle.kts"),
        "ios_project_yml": ios_proj_bld,
        "ios_info_plist": ios_proj_bld if ios_plist_bld == "$(CURRENT_PROJECT_VERSION)" else ios_plist_bld,
        "pwa_constants": extract(r"export const APP_BUILD = (\d+)", "pwa/js/constants.js"),
    }

    sidestore = json.loads(read_text("pwa/sidestore-source.json"))
    latest_ss = sidestore["apps"][0]["versions"][0]
    versions["sidestore_latest"] = str(latest_ss["version"])
    builds["sidestore_latest"] = str(latest_ss["buildVersion"])

    errors: list[str] = []
    unique_versions = set(versions.values())
    if len(unique_versions) != 1:
        errors.append(f"VERSION_MISMATCH: {json.dumps(versions, indent=2)}")
    for k, v in versions.items():
        if v.lower().startswith("v"):
            errors.append(f"FORBIDDEN_V_PREFIX in {k}: {v}")

    unique_builds = set(builds.values())
    if len(unique_builds) != 1:
        errors.append(f"BUILD_MISMATCH: {json.dumps(builds, indent=2)}")

    # Check required STORM PRISM vendor assets exist and are non-empty
    for rel_asset in (
        "pwa/vendor/storm_prism/storm_prism.css",
        "pwa/vendor/storm_prism/storm_prism.js",
    ):
        asset_path = ROOT / rel_asset
        if not asset_path.is_file() or asset_path.stat().st_size == 0:
            errors.append(f"MISSING_VENDOR_ASSET: {rel_asset}")

    # Check map.html parity between Android and iOS
    android_map = (ROOT / "app/src/main/assets/manager_map/map.html").read_bytes()
    ios_map = (ROOT / "ios/IntraServiceMobile/Resources/manager_map/map.html").read_bytes()
    if android_map != ios_map:
        errors.append("MAP_HTML_PARITY_MISMATCH: Android and iOS map.html differ")

    # Check printer_models_catalog.json parity between iOS and PWA
    ios_catalog = (ROOT / "ios/IntraServiceMobile/Resources/printer_models_catalog.json").read_bytes()
    pwa_catalog = (ROOT / "pwa/data/printer_models_catalog.json").read_bytes()
    if ios_catalog != pwa_catalog:
        errors.append("PRINTER_CATALOG_PARITY_MISMATCH: iOS and PWA printer_models_catalog.json differ")

    # Check PDF guides DLP/hygiene and version filenames
    ver_for_pdf = next(iter(unique_versions)) if len(unique_versions) == 1 else versions["server_package"]
    errors.extend(check_docs_pdfs(ver_for_pdf))

    # Check zero forbidden dashes across repo (fast pruned os.walk)
    dash_hits: list[str] = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in EXCLUDED_DIRS]
        for fname in filenames:
            p = pathlib.Path(dirpath) / fname
            if p.suffix.lower() in TEXT_EXTS:
                txt = p.read_text(encoding="utf-8", errors="ignore")
                for idx, line in enumerate(txt.splitlines(), 1):
                    if FORBIDDEN_DASH_RE.search(line):
                        dash_hits.append(f"{p.relative_to(ROOT)}:{idx}")
    if dash_hits:
        errors.append(f"FORBIDDEN_PUNCTUATION ({len(dash_hits)}): " + ", ".join(dash_hits[:20]))

    if errors:
        print("[FAIL] Version sync / hygiene check failed:")
        for e in errors:
            print("  -", e)
        return 1

    ver = next(iter(unique_versions))
    bld = next(iter(unique_builds))
    print(f"[PASS] All 4 platforms synchronized at version {ver} (build {bld}), map.html & printer catalog parity OK, STORM PRISM vendor OK, PDF hygiene OK, 0 forbidden dashes/middle-dots/ellipses.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
