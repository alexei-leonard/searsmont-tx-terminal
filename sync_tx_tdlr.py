import os
import time
import requests
from datetime import datetime

TDLR_ENDPOINT = "https://data.texas.gov/resource/7358-krk7.json"
SUPABASE_URL = os.environ["SUPABASE_URL"].strip().rstrip("/")
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"].strip()

TARGET_TYPES = [
    "Elevator Contractor",
    "Water Well Driller/Pump Installer",
    "Used Auto Parts Recycler",
    "Electrical Sign Contractor",
]


def parse_date(mmddccyy: str | None) -> str | None:
    if not mmddccyy:
        return None
    try:
        return datetime.strptime(mmddccyy.strip(), "%m/%d/%Y").strftime("%Y-%m-%d")
    except ValueError:
        return None


def fetch_with_retry(params: dict, retries: int = 3) -> list[dict]:
    for attempt in range(1, retries + 1):
        try:
            r = requests.get(TDLR_ENDPOINT, params=params, timeout=90)
            r.raise_for_status()
            return r.json()
        except requests.RequestException as e:
            if attempt == retries:
                raise
            wait = attempt * 5
            print(f"Attempt {attempt} failed ({e}). Retrying in {wait}s...")
            time.sleep(wait)
    return []


def fetch_tdlr_records() -> list[dict]:
    all_rows = []
    for l_type in TARGET_TYPES:
        params = {
            "license_type": l_type,
            "$limit": 5000,
        }
        batch = fetch_with_retry(params)
        all_rows.extend(batch)
        print(f"Fetched {len(batch)} rows for {l_type} (total: {len(all_rows)})")
    return all_rows


def transform_row(row: dict) -> dict:
    coords = (row.get("business_mailing") or {}).get("coordinates") or [None, None]
    lon = coords[0] if len(coords) == 2 else None
    lat = coords[1] if len(coords) == 2 else None

    l_type = row.get("license_type", "").strip()
    l_num = row.get("license_number", "").strip()

    return {
        "id": f"{l_type}::{l_num}",
        "license_type": l_type,
        "license_number": l_num,
        "business_name": row.get("business_name") or row.get("owner_name"),
        "owner_name": row.get("owner_name"),
        "business_county": row.get("business_county"),
        "business_address": row.get("business_address_line1"),
        "business_city_state_zip": row.get("business_city_state_zip"),
        "business_phone": row.get("business_telephone"),
        "owner_phone": row.get("owner_telephone"),
        "expiration_date": parse_date(row.get("license_expiration_date_mmddccyy")),
        "lat": lat,
        "lon": lon,
    }


def upsert_supabase(records: list[dict], batch_size: int = 500):
    url = f"{SUPABASE_URL}/rest/v1/tx_tdlr_licenses"
    print(f"Key type detected: {SUPABASE_KEY[:10]}... (len={len(SUPABASE_KEY)})")

    headers = {
        "apikey": SUPABASE_KEY,
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates",
        "User-Agent": "searsmont-tx-sync/1.0",
    }
    # Legacy eyJ... JWT keys need Bearer; new sb_secret_... keys must NOT send Bearer
    if SUPABASE_KEY.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {SUPABASE_KEY}"

    for i in range(0, len(records), batch_size):
        chunk = records[i : i + batch_size]
        r = requests.post(url, headers=headers, json=chunk, timeout=60)
        if not r.ok:
            print("Supabase error:", r.status_code, r.text)
            r.raise_for_status()
        print(f"Upserted {min(i + batch_size, len(records))}/{len(records)}")


if __name__ == "__main__":
    raw = fetch_tdlr_records()
    deduped = {
        rec["id"]: rec
        for rec in (transform_row(r) for r in raw)
        if rec["license_number"]
    }
    upsert_supabase(list(deduped.values()))
    print("Sync complete.")
