"""প্রতিটা কানেকশনের শেষ যাচাইয়ের ফল। ফাইল: data/status.json।"""
import json
from datetime import datetime

from config import STATUS_FILE


def _read():
    try:
        return json.loads(STATUS_FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def _write(data):
    STATUS_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def _key(store_id, kind):
    return f"{store_id}:{kind}"


def record(store_id, kind, ok, message):
    data = _read()
    data[_key(store_id, kind)] = {
        "ok": bool(ok),
        "message": message,
        "checked_at": datetime.now().strftime("%Y-%m-%d %H:%M"),
    }
    _write(data)


def get(store_id, kind):
    return _read().get(_key(store_id, kind))


def clear(store_id, kind):
    data = _read()
    if data.pop(_key(store_id, kind), None) is not None:
        _write(data)
