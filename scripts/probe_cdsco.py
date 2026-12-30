import re
import bs4
import requests

URLS = [
    "https://cdsco.gov.in/opencms/opencms/en/Notifications/nsq-drugs/",
    "https://cdsco.gov.in/opencms/opencms/en/Alerts/",
    "https://cdsco.gov.in/opencms/opencms/en/Notifications/Alerts/",
]

for url in URLS:
    print("===", url, "===")
    try:
        r = requests.get(url, timeout=20, headers={"User-Agent": "MediRecall/1.0"})
        print("Status:", r.status_code, "Len:", len(r.text))
        soup = bs4.BeautifulSoup(r.text, "lxml")
        for s in soup.find_all("script"):
            txt = (s.string or "") + " " + (s.get("src") or "")
            if any(k in txt.lower() for k in ("nsq", "alert", "pdf", "ajax", "fetch", "table", "datatable", "spurious")):
                print("SCRIPT:", txt.strip()[:220])
        for a in soup.find_all("a"):
            href = a.get("href") or ""
            txt = a.get_text(" ", strip=True)
            if any(k in (href + txt).lower() for k in ("nsq", "spurious", "alert", ".pdf")):
                print("LINK:", txt[:60], "=>", href)
        pdfs = re.findall(r'[^\s"\'<>]+\.pdf', r.text, re.I)
        if pdfs:
            print("PDF MATCHES:", pdfs[:20])
    except Exception as e:
        print("ERR:", e)
