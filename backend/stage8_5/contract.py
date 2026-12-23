"""既存の検査スクリプト用の互換窓口。実装は backend/src に集約。"""
import sys
from pathlib import Path

# python stage8_5/test.py のような直接起動にも対応する。
_backend = str(Path(__file__).resolve().parents[1])
if _backend not in sys.path:
    sys.path.insert(0, _backend)

from database.review_dataset import BATCH, EDITION, MANIFEST, DATASET, source
from src.dto.route_request import FIELDS, validate_request
from src.dto.route_response import SCHEMA, HTTP, reply
from src.models.route_catalog import Catalog
from src.models.route_status import EVENTS, HELD, TRIAL, REASONS
from src.repositories.route_repository import get_files, load
from src.repositories.verified_files import DataError, require, digest, parse, unique
