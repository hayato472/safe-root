"""固定データとリクエストに共通の、重複キーを許さない JSON 読み込み。"""
import hashlib
import json


class DataError(ValueError):
    pass


def require(ok, message):
    if not ok:
        raise DataError(message)


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def unique(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("JSON キー重複")
    return obj


def parse(raw: bytes):
    return json.loads(raw.decode("utf-8-sig"), object_pairs_hook=unique)
