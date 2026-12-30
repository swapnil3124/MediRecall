"""Sign and publish a versioned MediRecall dataset bundle with Ed25519."""

from __future__ import annotations

import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives import serialization

from models import AlertRecord, ReviewStatus


def canonical_manifest_bytes(manifest: dict) -> bytes:
    """Canonical JSON encoding excluding the signature field itself."""
    signable = {k: v for k, v in manifest.items() if k != "signature"}
    return json.dumps(signable, sort_keys=True, separators=(",", ":")).encode("utf-8")


def publish_bundle(
    reviewed_ledger_path: Path,
    output_dir: Path,
    version: str,
    private_key_hex: str,
    key_id: str = "medirecall-ed25519-v1",
    file_url_base: str = "/api/v1/datasets",
) -> dict:
    ledger = json.loads(reviewed_ledger_path.read_text(encoding="utf-8"))
    records = [
        AlertRecord(**r)
        for r in ledger.get("records", [])
        if r.get("review_status") == ReviewStatus.APPROVED.value and not r.get("superseded_by")
    ]

    bundle = {
        "datasetVersion": version,
        "schemaVersion": 1,
        "createdAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "recordCount": len(records),
        "records": [r.model_dump() for r in records],
    }

    output_dir.mkdir(parents=True, exist_ok=True)
    bundle_path = output_dir / f"dataset_{version}.json"
    bundle_bytes = json.dumps(bundle, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    bundle_path.write_bytes(bundle_bytes)
    sha256 = hashlib.sha256(bundle_bytes).hexdigest()

    dates = sorted({r.alert_publication_date for r in records if r.alert_publication_date})
    coverage = f"{dates[0]} to {dates[-1]}" if dates else "CDSCO Official Alerts"

    manifest = {
        "datasetVersion": version,
        "createdAt": bundle["createdAt"],
        "recordCount": len(records),
        "schemaVersion": 1,
        "sourceCoverage": coverage,
        "fileUrl": f"{file_url_base}/{version}/download",
        "sha256": sha256,
        "signingKeyId": key_id,
    }

    priv = Ed25519PrivateKey.from_private_bytes(bytes.fromhex(private_key_hex))
    sig = priv.sign(canonical_manifest_bytes(manifest)).hex()
    manifest["signature"] = sig

    manifest_path = output_dir / f"manifest_{version}.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


def generate_keypair_hex() -> tuple[str, str]:
    priv = Ed25519PrivateKey.generate()
    priv_bytes = priv.private_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PrivateFormat.Raw,
        encryption_algorithm=serialization.NoEncryption(),
    )
    pub_bytes = priv.public_key().public_bytes(
        encoding=serialization.Encoding.Raw,
        format=serialization.PublicFormat.Raw,
    )
    return priv_bytes.hex(), pub_bytes.hex()


def main() -> None:
    parser = argparse.ArgumentParser(description="Publish signed MediRecall dataset JSON & manifest.")
    parser.add_argument("--ledger", type=Path, default=Path("../datasets/review/reviewed_ledger.json"))
    parser.add_argument("--output-dir", type=Path, default=Path("../datasets/processed/published"))
    parser.add_argument("--version", type=str, default="2025.05.1")
    parser.add_argument("--private-key-hex", type=str, default="")
    parser.add_argument("--generate-keys", action="store_true")
    args = parser.parse_args()

    if args.generate_keys:
        priv_hex, pub_hex = generate_keypair_hex()
        print(f"PRIVATE_KEY_HEX={priv_hex}")
        print(f"PUBLIC_KEY_HEX={pub_hex}")
        return

    if not args.private_key_hex:
        raise SystemExit("Provide --private-key-hex or run with --generate-keys")

    manifest = publish_bundle(args.ledger, args.output_dir, args.version, args.private_key_hex)
    print("Published signed manifest:", json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
