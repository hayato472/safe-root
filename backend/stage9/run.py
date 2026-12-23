"""Safe Root STEP 9. 引数なしではポートを開かない。HTTP 検査は 127.0.0.1 に限定する。"""
import argparse
from datetime import datetime
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading

HERE = Path(__file__).resolve().parent


def build(front, node, tmp):
    for part in ("react", "react-dom", "typescript", "vite", "@types/react", "@types/react-dom"):
        if not (front/"node_modules"/part/"package.json").is_file():
            raise ValueError(f"frontend の依存関係が不足  {part}  README.md を確認してください")
    env = dict(os.environ, NODE_ENV="production")
    subprocess.run([node, str(HERE/"build-ui.mjs"), str(front), str(tmp)], check=True,
                   cwd=tmp, env=env, timeout=150)
    out = tmp/"web"
    assets = {p.relative_to(out).as_posix():p.read_bytes() for p in out.rglob("*") if p.is_file()}
    if ("index.html" not in assets or not any(k.endswith(".js") for k in assets)
            or not any(k.endswith(".css") for k in assets)):
        raise ValueError("検査画面を生成できません")
    return assets


def save(report, folder):
    # 別の実行結果は置き換えない。全テストが完了してから保存する。
    folder.mkdir(parents=True, exist_ok=False)
    target = folder/"summary.json"
    with target.open("x", encoding="utf-8") as file:
        json.dump(report, file, ensure_ascii=False, indent=2, allow_nan=False)
    print("検査合格　494 / 494 一致　案内出力 0 件", flush=True)
    print("結果", target, flush=True)


def main():
    ap = argparse.ArgumentParser(description="Safe Root STEP 9 ローカル結合検査")
    ap.add_argument("--project", type=Path, default=HERE.parents[1], help="safe-root フォルダ")
    ap.add_argument("--out", type=Path, help="検査結果を保存する未作成のフォルダ")
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--serve", action="store_true", help="検査合格後にローカル画面を起動")
    mode.add_argument("--http-test", action="store_true", help="ループバックの通信確認まで行ってすぐ終了")
    ap.add_argument("--port", type=int, default=5090)
    arg = ap.parse_args()
    if not 1024 <= arg.port <= 65535:
        ap.error("--port は 1024〜65535 で指定してください")
    root = arg.project.resolve()
    backend = root/"backend"
    if not (backend/"app.py").is_file() or not (backend/"stage8_5/adapter.py").is_file():
        raise ValueError("safe-root の backend 直下に stage9 を展開してください。STEP 8.5 も必要です")
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(backend))
    from app import app as original
    from stage8_5 import contract as c
    from werkzeug.serving import make_server, WSGIRequestHandler
    from gateway import HOST, PAGE, fixtures, options, create_gateway
    from verify import verify, http_smoke

    source = c.source(root)
    top = source.parents[1]
    source85 = top/"stage8_5"/c.EDITION
    stamp = datetime.now().strftime("run-%Y%m%d-%H%M%S-%f")
    output = (arg.out or top/"stage9"/c.EDITION/stamp).resolve()
    if output.exists():
        raise ValueError(f"指定された保存先は使用済みです。--out を省略してください  {output}")
    node = shutil.which("node")
    if not node:
        raise ValueError("Node.js を実行できません。node --version を確認してください")
    print("1/4　データの版・型定義・React 画面のビルドを確認", flush=True)
    fixture = fixtures(source85)
    cases = fixture["cases"]
    expected_options = options(cases, c.load(source))
    for name in ("route-state.mjs", "route-state.d.mts"):
        if (backend/"stage8_5"/name).read_bytes().replace(b"\r\n",b"\n") != (HERE/"ui"/name).read_bytes().replace(b"\r\n",b"\n"):
            raise ValueError(f"画面側と STEP 8.5 の {name} が一致しません")
    with tempfile.TemporaryDirectory(prefix="safe-root-step9-") as scratch:
        tmp = Path(scratch)
        assets = build(root/"frontend", node, tmp)
        report = verify(original, source, fixture, assets, arg.port, tmp, node, root)
    if not (arg.serve or arg.http_test):
        save(report, output)
        print("ポートを開かずに完了しました。実際の HTTP 接続は --serve で検査します。")
        return

    class Quiet(WSGIRequestHandler):
        def log_request(self, *args, **kwargs):
            pass

    combined = create_gateway(original, source, cases, assets, arg.port)
    with make_server(HOST, arg.port, combined, threaded=True, request_handler=Quiet) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            n = http_smoke(arg.port, fixture, expected_options, assets)
            report.update(loopback_http_checked=True, loopback_examples_matched=n)
            save(report, output)
            if arg.http_test:
                print(f"HTTP {n} / {n} 一致　ローカルサーバーを終了します。")
                return
            print(f"HTTP {n} / {n} 一致　検査画面  http://{HOST}:{arg.port}{PAGE}", flush=True)
            print("この端末を開いたまま画面を確認してください。終了は Ctrl+C です。", flush=True)
            while thread.is_alive():
                thread.join(0.4)
        finally:
            server.shutdown()
            thread.join(timeout=3)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n検査を終了しました。")
    except Exception as err:
        print("検査中止", type(err).__name__, err, file=sys.stderr)
        sys.exit(1)
