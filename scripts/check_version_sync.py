#!/usr/bin/env python3
"""Verify strict version/build synchronization and zero forbidden dashes across all 4 platforms."""

from __future__ import annotations

import json
import os
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
FORBIDDEN_DASH_RE = re.compile(r"[\u2012\u2013\u2014\u2015]")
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
        "pwa_index_css": extract(r'href="\./css/app\.css\?v=([^"]+)"', "pwa/index.html"),
        "pwa_index_js": extract(r'src="\./js/app\.js\?v=([^"]+)"', "pwa/index.html"),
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

    # Check map.html parity between Android and iOS
    android_map = (ROOT / "app/src/main/assets/manager_map/map.html").read_bytes()
    ios_map = (ROOT / "ios/IntraServiceMobile/Resources/manager_map/map.html").read_bytes()
    if android_map != ios_map:
        errors.append("MAP_HTML_PARITY_MISMATCH: Android and iOS map.html differ")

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
        errors.append(f"FORBIDDEN_DASHES ({len(dash_hits)}): " + ", ".join(dash_hits[:20]))

    if errors:
        print("[FAIL] Version sync / hygiene check failed:")
        for e in errors:
            print("  -", e)
        return 1

    ver = next(iter(unique_versions))
    bld = next(iter(unique_builds))
    print(f"[PASS] All 4 platforms synchronized at version {ver} (build {bld}), map.html parity OK, 0 forbidden dashes.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
