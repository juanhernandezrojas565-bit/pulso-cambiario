#!/usr/bin/env python3
import argparse
import datetime
import json
import math
import os
import re
import socket
import time
from concurrent.futures import ThreadPoolExecutor
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock
from typing import Optional
from urllib.error import URLError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import Request, urlopen


P2P_QUOTE_URL = "https://www.binance.com/bapi/c2c/v1/public/c2c/agent/quote-price"
P2P_CACHE_SECONDS = 3
P2P_SOURCE = "Binance P2P API"
P2P_METHOD = "quote-price"
BINANCE_BALANCE_ENDPOINT = "https://www.binance.com/bapi/fiat/v1/public/fiatpayment/agent/get-buy-and-sell-payment-methods"
BCV_ENDPOINT = "https://ve.dolarapi.com/v1/dolares/oficial"
BCV_WEB_URL = "https://www.bcv.org.ve/"
p2p_cache_lock = Lock()
p2p_cache = None


def _get_json(url: str, timeout: float = 15.0) -> dict:
  req = Request(
    url=url,
    headers={
      "Accept": "application/json",
      "User-Agent": "PulsoCambiario/1.0",
      "Cache-Control": "no-cache",
      "Pragma": "no-cache",
    },
    method="GET",
  )
  with urlopen(req, timeout=timeout) as response:
    return json.loads(response.read().decode("utf-8"))


def _get_text(url: str, timeout: float = 15.0) -> str:
  req = Request(
    url=url,
    headers={
      "Accept": "text/html,application/xhtml+xml",
      "User-Agent": "PulsoCambiario/1.0",
      "Cache-Control": "no-cache",
      "Pragma": "no-cache",
    },
    method="GET",
  )
  with urlopen(req, timeout=timeout) as response:
    return response.read().decode("utf-8", errors="ignore")


def _safe_float(value):
  try:
    return float(value)
  except (TypeError, ValueError):
    return None


def _parse_iso_to_ms(value):
  if not isinstance(value, str) or not value.strip():
    return None
  try:
    parsed = datetime.datetime.fromisoformat(value.replace("Z", "+00:00"))
    return int(parsed.timestamp() * 1000)
  except ValueError:
    return None


def _parse_es_decimal(value: str):
  if not isinstance(value, str):
    return None
  clean = value.strip().replace("\xa0", " ").replace(" ", "")
  if not clean:
    return None
  if "," in clean and "." in clean:
    normalized = clean.replace(".", "").replace(",", ".")
  elif "," in clean:
    normalized = clean.replace(",", ".")
  else:
    normalized = clean
  try:
    return float(normalized)
  except ValueError:
    return None


def _extract_bcv_from_html(html: str) -> dict:
  usd_match = re.search(
    r'<div id="dolar"[^>]*>.*?<strong>\s*([0-9.,]+)\s*</strong>',
    html,
    re.IGNORECASE | re.DOTALL,
  )
  if not usd_match:
    raise ValueError("No se encontró bloque USD en BCV")

  value = _parse_es_decimal(usd_match.group(1))
  if value is None or value <= 0:
    raise ValueError("USD BCV inválido")

  date_match = re.search(
    r'Fecha Valor:\s*<span[^>]*content="([^"]+)"[^>]*>(.*?)</span>',
    html,
    re.IGNORECASE | re.DOTALL,
  )

  source_ts = None
  source_label = None
  if date_match:
    source_ts = _parse_iso_to_ms(date_match.group(1))
    source_label = re.sub(r"\s+", " ", date_match.group(2)).strip()

  return {
    "value": round(value, 8),
    "sourceTimestamp": source_ts,
    "sourceLabel": source_label,
    "source": "BCV Oficial (bcv.org.ve)",
  }


def _extract_bcv_fallback_api() -> dict:
  raw = _get_json(BCV_ENDPOINT)
  value = _safe_float(raw.get("promedio"))
  if value is None or value <= 0:
    raise ValueError("BCV devolvió una tasa inválida")

  source_ts = _parse_iso_to_ms(raw.get("fechaActualizacion"))
  return {
    "value": round(value, 8),
    "sourceTimestamp": source_ts,
    "sourceLabel": None,
    "source": "BCV Oficial (dolarapi fallback)",
  }


def fetch_bcv_official_rate() -> dict:
  try:
    html = _get_text(BCV_WEB_URL)
    extracted = _extract_bcv_from_html(html)
  except Exception:
    extracted = _extract_bcv_fallback_api()

  now_ts = int(time.time() * 1000)

  return {
    "value": extracted["value"],
    "timestamp": now_ts,
    "sourceTimestamp": extracted.get("sourceTimestamp"),
    "sourceLabel": extracted.get("sourceLabel"),
    "source": extracted.get("source"),
  }


def _read_p2p_side(trade_type: str):
  query = urlencode({"fiat": "VES", "asset": "USDT", "tradeType": trade_type})
  try:
    raw = _get_json(f"{P2P_QUOTE_URL}?{query}", timeout=12.0)
    quote = raw.get("data") if isinstance(raw, dict) else None
    if not isinstance(quote, dict) or raw.get("success") is not True or raw.get("code") != "000000":
      raise ValueError("Binance P2P devolvió una respuesta inválida")
    if quote.get("fiat") != "VES" or quote.get("asset") != "USDT":
      raise ValueError("Binance P2P devolvió una respuesta inválida")

    value = quote.get("price")
    price = _safe_float(value) if type(value) in (str, int, float) else None
    if price is None or not math.isfinite(price) or price <= 0:
      raise ValueError("Binance P2P sin cotización de USDT/VES")
    return price, None
  except (OSError, ValueError) as exc:
    return None, str(exc)


def fetch_p2p_snapshot():
  global p2p_cache
  with p2p_cache_lock:
    if p2p_cache is not None and p2p_cache[0] > time.monotonic():
      return p2p_cache[1:]
    with ThreadPoolExecutor(max_workers=2) as pool:
      buy, sell = pool.map(_read_p2p_side, ("BUY", "SELL"))
    snapshot = {
      "buy": buy[0],
      "sell": sell[0],
      "samples": {"buy": int(buy[0] is not None), "sell": int(sell[0] is not None)},
      "timestamp": int(time.time() * 1000),
      "source": P2P_SOURCE,
      "method": P2P_METHOD,
    }
    errors = {"buy": buy[1], "sell": sell[1]}
    p2p_cache = (time.monotonic() + P2P_CACHE_SECONDS, snapshot, errors)
    return snapshot, errors


def _fetch_balance_rate(side: str) -> Optional[float]:
  query = urlencode({
    "businessType": side,
    "fiatCurrency": "VES",
    "cryptoCurrency": "USDT",
    "country": "VE",
  })
  try:
    payload = _get_json(f"{BINANCE_BALANCE_ENDPOINT}?{query}", timeout=12.0)
  except (OSError, ValueError):
    return None
  if not isinstance(payload, dict) or payload.get("success") is not True or payload.get("code") != "000000":
    return None

  data = payload.get("data")
  methods = data.get("paymentMethods") if isinstance(data, dict) else None
  if not isinstance(methods, list):
    return None

  for method in methods:
    if isinstance(method, dict) and method.get("code") == f"{side}_WALLET_VES" and method.get("suspended") is False:
      quotation = method.get("quotation")
      value = None if isinstance(quotation, bool) else _safe_float(quotation)
      return value if value is not None and math.isfinite(value) and value > 0 else None
  return None


def fetch_binance_direct_rates() -> dict:
  with ThreadPoolExecutor(max_workers=2) as pool:
    buy, sell = pool.map(_fetch_balance_rate, ("BUY", "SELL"))
  if buy is None and sell is None:
    raise ValueError("Binance Directo no devolvió cotizaciones de Balance VES")
  return {"buy": buy, "sell": sell, "timestamp": int(time.time() * 1000)}


def _guess_lan_ip() -> str:
  sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
  try:
    sock.connect(("8.8.8.8", 80))
    return sock.getsockname()[0]
  except Exception:
    return "127.0.0.1"
  finally:
    sock.close()


class LocalHandler(SimpleHTTPRequestHandler):
  def __init__(self, *args, directory=None, **kwargs):
    super().__init__(*args, directory=directory, **kwargs)

  def _write_json(self, status: int, payload: dict):
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    self.send_response(status)
    self.send_header("Content-Type", "application/json; charset=utf-8")
    self.send_header("Cache-Control", "no-store")
    self.send_header("Content-Length", str(len(body)))
    self.end_headers()
    self.wfile.write(body)

  def do_GET(self):
    url = urlsplit(self.path)
    if self.path.startswith("/api/bcv-rate"):
      try:
        result = fetch_bcv_official_rate()
        self._write_json(200, result)
      except (URLError, TimeoutError, ValueError) as exc:
        self._write_json(502, {"error": str(exc)})
      except Exception:
        self._write_json(500, {"error": "Error interno consultando BCV"})
      return

    if url.path == "/api/binance-direct":
      try:
        self._write_json(200, fetch_binance_direct_rates())
      except ValueError as exc:
        self._write_json(502, {"error": str(exc)})
      return

    if url.path == "/api/binance-p2p":
      trade_types = parse_qs(url.query, keep_blank_values=True).get("tradeType", ["BUY"])
      if len(trade_types) != 1 or trade_types[0] not in ("BUY", "SELL", "BOTH"):
        self._write_json(400, {"error": "La operación debe ser BUY, SELL o BOTH"})
        return
      try:
        snapshot, errors = fetch_p2p_snapshot()
        side = trade_types[0].lower()
        if side == "both":
          if snapshot["buy"] is None and snapshot["sell"] is None:
            self._write_json(502, {"error": errors["buy"] or errors["sell"] or "Binance P2P sin cotización"})
          else:
            self._write_json(200, snapshot)
        elif snapshot[side] is None:
          self._write_json(502, {"error": errors[side] or "Binance P2P sin cotización"})
        else:
          self._write_json(200, {
            "value": snapshot[side],
            "timestamp": snapshot["timestamp"],
            "samples": snapshot["samples"][side],
            "source": snapshot["source"],
            "method": snapshot["method"],
            "tradeType": trade_types[0],
          })
      except Exception:
        self._write_json(500, {"error": "Error interno consultando Binance P2P"})
      return
    super().do_GET()


def main():
  parser = argparse.ArgumentParser(description="Servidor local Pulso Cambiario")
  parser.add_argument("--host", default="127.0.0.1")
  parser.add_argument("--port", type=int, default=5510)
  parser.add_argument("--directory", default=os.getcwd())
  args = parser.parse_args()

  handler = lambda *h_args, **h_kwargs: LocalHandler(*h_args, directory=args.directory, **h_kwargs)
  server = ThreadingHTTPServer((args.host, args.port), handler)

  if args.host == "0.0.0.0":
    lan_ip = _guess_lan_ip()
    print(f"Servidor local en http://127.0.0.1:{args.port}")
    print(f"Servidor movil (misma Wi-Fi) en http://{lan_ip}:{args.port}")
  else:
    print(f"Servidor en http://{args.host}:{args.port}")
  print("Ctrl + C para detener")
  try:
    server.serve_forever()
  except KeyboardInterrupt:
    print("\nDetenido.")
  finally:
    server.server_close()


if __name__ == "__main__":
  main()
