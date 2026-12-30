"""Official CDSCO Alert PDF discovery, rate-limited download, and manifest manager."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import time
from pathlib import Path
from typing import Dict, List, Optional
from urllib.parse import urljoin

import bs4
import requests

from models import AlertCategory, SourceDocument

CDSCO_ALERTS_PAGE = "https://cdsco.gov.in/opencms/opencms/en/Alerts/"
USER_AGENT = "MediRecall-DataPipeline/1.0 (+https://github.com/TeamHelios/MediRecall)"


def compute_sha256(file_path: Path) -> str:
    h = hashlib.sha256()
    with file_path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def classify_alert_category(title: str) -> AlertCategory:
    t = title.lower()
    if "spurious" in t:
        return AlertCategory.SPURIOUS
    if "revise" in t or "corrigendum" in t:
        return AlertCategory.REVISED_NSQ
    if "state nsq" in t or "state_nsq" in t:
        return AlertCategory.STATE_NSQ
    if "nsq" in t or "not of standard quality" in t or "standard of quality" in t:
        return AlertCategory.CENTRAL_NSQ
    return AlertCategory.OTHER


def is_drug_alert_pdf(title: str) -> bool:
    t = title.lower()
    keywords = ("nsq", "spurious", "not of standard quality", "standard of quality", "drug alert")
    exclude = ("citizen charter", "sla", "gst", "ba-be", "cosmetics rules", "theft")
    return any(k in t for k in keywords) and not any(e in t for e in exclude)


def slugify_filename(text: str, suffix: str = ".pdf") -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "_", text.strip()).strip("_")
    return f"{cleaned[:90]}{suffix}"


def load_manifest(manifest_path: Path) -> Dict[str, SourceDocument]:
    if not manifest_path.exists():
        return {}
    raw = json.loads(manifest_path.read_text(encoding="utf-8"))
    docs: Dict[str, SourceDocument] = {}
    for item in raw.get("documents", []):
        doc = SourceDocument(**item)
        docs[doc.sha256] = doc
    return docs


def save_manifest(manifest_path: Path, docs: Dict[str, SourceDocument]) -> None:
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "source_portal": CDSCO_ALERTS_PAGE,
        "document_count": len(docs),
        "documents": [d.model_dump() for d in docs.values()],
    }
    manifest_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")


def discover_cdsco_alert_links(page_url: str = CDSCO_ALERTS_PAGE, timeout: int = 25) -> List[Dict[str, str]]:
    resp = requests.get(page_url, timeout=timeout, headers={"User-Agent": USER_AGENT})
    resp.raise_for_status()
    soup = bs4.BeautifulSoup(resp.text, "lxml")

    discovered: List[Dict[str, str]] = []
    seen_urls = set()

    for tr in soup.find_all("tr"):
        tds = [td.get_text(" ", strip=True) for td in tr.find_all("td")]
        if len(tds) < 3:
            continue
        title = tds[1]
        pub_date = tds[2]
        if not is_drug_alert_pdf(title):
            continue
        for a in tr.find_all("a"):
            href = a.get("href") or ""
            if "download_file_division" in href or href.lower().endswith(".pdf"):
                full_url = urljoin(page_url, href)
                if full_url not in seen_urls:
                    seen_urls.add(full_url)
                    discovered.append({
                        "title": title,
                        "publication_date": pub_date,
                        "url": full_url,
                    })
    return discovered


def download_pdf(
    url: str,
    title: str,
    pub_date: Optional[str],
    dest_dir: Path,
    manifest: Dict[str, SourceDocument],
    split: str = "ledger",
    timeout: int = 30,
) -> Optional[SourceDocument]:
    # Check if URL already downloaded in manifest
    for existing in manifest.values():
        if existing.url == url and Path(existing.local_path).exists():
            return existing

    resp = requests.get(url, timeout=timeout, headers={"User-Agent": USER_AGENT})
    resp.raise_for_status()
    content = resp.content
    resolved_url = url
    if not content.startswith(b"%PDF"):
        # CDSCO download_file_division.jsp returns an HTML iframe pointing to the actual PDF path
        html_text = resp.text
        iframe_soup = bs4.BeautifulSoup(html_text, "lxml")
        iframe = iframe_soup.find("iframe")
        if iframe and iframe.get("src"):
            pdf_src = urljoin(url, iframe["src"].strip().replace(" ", "%20"))
            resolved_url = pdf_src
            resp2 = requests.get(pdf_src, timeout=timeout, headers={"User-Agent": USER_AGENT})
            resp2.raise_for_status()
            content = resp2.content
        if not content.startswith(b"%PDF"):
            raise ValueError(f"Downloaded content from {url} (resolved={resolved_url}) is not a valid PDF (header={content[:16]!r})")

    sha = hashlib.sha256(content).hexdigest()
    if sha in manifest and Path(manifest[sha].local_path).exists():
        return manifest[sha]

    dest_dir.mkdir(parents=True, exist_ok=True)
    filename = slugify_filename(f"{pub_date or 'undated'}_{title}")
    out_path = dest_dir / filename
    out_path.write_bytes(content)

    source_id = f"cdsco_{sha[:12]}"
    doc = SourceDocument(
        source_id=source_id,
        title=title,
        url=url,
        local_path=str(out_path.resolve()),
        filename=filename,
        publication_date=pub_date,
        alert_category=classify_alert_category(title),
        sha256=sha,
        file_size_bytes=len(content),
        split=split,
    )
    manifest[sha] = doc
    return doc


def import_local_pdfs(
    local_dir: Path,
    dest_dir: Path,
    manifest: Dict[str, SourceDocument],
    split: str = "ledger",
) -> List[SourceDocument]:
    imported: List[SourceDocument] = []
    if not local_dir.exists():
        return imported
    dest_dir.mkdir(parents=True, exist_ok=True)
    for pdf_path in sorted(local_dir.glob("*.pdf")):
        sha = compute_sha256(pdf_path)
        if sha in manifest:
            imported.append(manifest[sha])
            continue
        target = dest_dir / pdf_path.name
        if pdf_path.resolve() != target.resolve():
            shutil.copy2(pdf_path, target)
        title = pdf_path.stem.replace("_", " ")
        doc = SourceDocument(
            source_id=f"local_{sha[:12]}",
            title=title,
            url=f"local://{pdf_path.name}",
            local_path=str(target.resolve()),
            filename=pdf_path.name,
            publication_date=None,
            alert_category=classify_alert_category(title),
            sha256=sha,
            file_size_bytes=target.stat().st_size,
            split=split,
        )
        manifest[sha] = doc
        imported.append(doc)
    return imported


def main() -> None:
    parser = argparse.ArgumentParser(description="Download official CDSCO NSQ and Spurious alert PDFs.")
    parser.add_argument("--raw-dir", type=Path, default=Path("../datasets/raw_pdfs"))
    parser.add_argument("--held-out-dir", type=Path, default=Path("../datasets/held_out"))
    parser.add_argument("--manifest", type=Path, default=Path("../datasets/raw_pdfs/source_manifest.json"))
    parser.add_argument("--limit", type=int, default=12, help="Maximum number of PDFs to download from CDSCO.")
    parser.add_argument("--held-out-month", type=str, default="June 2025", help="Month title pattern reserved for held-out evaluation.")
    parser.add_argument("--local-import-dir", type=Path, default=None, help="Optional directory of manually supplied PDFs.")
    parser.add_argument("--delay", type=float, default=1.0, help="Delay in seconds between requests.")
    args = parser.parse_args()

    manifest = load_manifest(args.manifest)

    if args.local_import_dir:
        docs = import_local_pdfs(args.local_import_dir, args.raw_dir, manifest)
        print(f"Imported {len(docs)} local PDFs.")
        save_manifest(args.manifest, manifest)
        return

    print(f"Discovering official CDSCO drug alert PDFs from {CDSCO_ALERTS_PAGE} ...")
    try:
        links = discover_cdsco_alert_links()
    except Exception as exc:
        print(f"[ERROR] Could not access CDSCO website: {exc}")
        print("Supply PDFs manually into datasets/raw_pdfs or run with --local-import-dir <dir>.")
        return

    print(f"Discovered {len(links)} drug alert PDF links. Downloading up to {args.limit} ...")
    downloaded = 0
    for item in links:
        if downloaded >= args.limit:
            break
        title = item["title"]
        is_held_out = args.held_out_month.lower().replace("-", " ") in title.lower().replace("-", " ")
        target_dir = args.held_out_dir if is_held_out else args.raw_dir
        split = "held_out" if is_held_out else "ledger"
        try:
            doc = download_pdf(
                url=item["url"],
                title=title,
                pub_date=item.get("publication_date"),
                dest_dir=target_dir,
                manifest=manifest,
                split=split,
            )
            if doc:
                downloaded += 1
                print(f"  [{split}] {doc.alert_category.value}: {doc.title} ({doc.file_size_bytes} B)")
            time.sleep(args.delay)
        except Exception as exc:
            print(f"  [WARN] Failed to download {item['url']} ({title}): {exc}")

    save_manifest(args.manifest, manifest)
    print(f"Saved manifest with {len(manifest)} documents to {args.manifest}")


if __name__ == "__main__":
    main()
