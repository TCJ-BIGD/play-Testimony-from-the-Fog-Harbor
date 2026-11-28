#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""雾港证词 · 本地静态服务 + OpenAI 兼容代理。

用法：
    python server.py            # 默认 http://127.0.0.1:8848
    python server.py 8850       # 指定端口

容器 / 魔搭创空间：
    PORT=7860 WG_HOST=0.0.0.0 python -u server.py

密钥配置（二选一）：
    1. 编辑同目录 config.json 的 base / key / model
    2. 环境变量 WG_API_BASE / WG_API_KEY / WG_MODEL

浏览器设置里填写的 KEY 会经本机转发到上游，不会暴露给第三方；
若 config.json 已配置 key，则始终优先使用服务端密钥。
"""
import json
import mimetypes
import os
import sys
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(__file__).resolve().parent

DEFAULT = {
    "base": "https://api-inference.modelscope.cn/v1",
    "key": "",
    "model": "Qwen/Qwen2.5-72B-Instruct",
}


def load_config():
    cfg = dict(DEFAULT)
    path = ROOT / "config.json"
    if path.exists():
        try:
            data = json.loads(path.read_text("utf-8"))
            cfg.update({k: v for k, v in data.items() if k in cfg and isinstance(v, str) and v})
        except Exception as exc:
            print("[config] 读取 config.json 失败：%s" % exc)
    for env, field in (("WG_API_BASE", "base"), ("WG_API_KEY", "key"), ("WG_MODEL", "model")):
        value = os.environ.get(env)
        if value:
            cfg[field] = value
    return cfg


CFG = load_config()


MIME = {
    ".html": "text/html",
    ".css": "text/css",
    ".js": "application/javascript",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
}


class Handler(BaseHTTPRequestHandler):
    server_version = "FogHarbor/1.0"

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self._cors()
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        try:
            self._handle_get()
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            pass

    def _handle_get(self):
        path = urlparse(self.path).path
        if path == "/api/ai-status":
            self._json(200, {
                "ok": bool(CFG["key"]),
                "base": CFG["base"],
                "model": CFG["model"],
                "via": "proxy",
            })
            return
        if path.startswith("/api/"):
            self._json(404, {"error": "not_found"})
            return
        self._static(path)

    def _static(self, path):
        if path in ("", "/"):
            path = "/index.html"
        target = (ROOT / unquote(path).lstrip("/")).resolve()
        try:
            rel = target.relative_to(ROOT)
        except ValueError:
            self.send_error(403)
            return
        if rel.parts and (rel.parts[0].startswith(".") or target.name == "config.json"):
            self.send_error(404)
            return
        if target.is_dir():
            target = target / "index.html"
        if not target.is_file():
            self.send_error(404)
            return
        ctype = MIME.get(target.suffix.lower()) or mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        data = target.read_bytes()
        self.send_response(200)
        charset = "; charset=utf-8" if ctype.startswith("text/") or ctype in (
            "application/javascript", "application/json", "image/svg+xml") else ""
        self.send_header("Content-Type", ctype + charset)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self._cors()
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def do_POST(self):
        try:
            self._handle_post()
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            pass

    def _handle_post(self):
        if urlparse(self.path).path != "/api/chat":
            self._json(404, {"error": "not_found"})
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0 or length > 1_000_000:
                raise ValueError("bad length")
            body = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            self._json(400, {"error": "bad_json"})
            return
        messages = body.get("messages")
        if not isinstance(messages, list) or not messages:
            self._json(400, {"error": "messages_required"})
            return

        key = CFG["key"] or (body.get("key") or "")
        base = (CFG["base"] if CFG["key"] else (body.get("base") or CFG["base"]) or "").rstrip("/")
        if not key:
            self._json(503, {
                "error": "no_key",
                "hint": "在 config.json 填写 key，或在游戏设置里填写 API KEY。",
            })
            return
        if not base.startswith(("http://", "https://")):
            self._json(400, {"error": "bad_base"})
            return

        try:
            max_tokens = min(int(body.get("max_tokens") or 320), 2048)
        except Exception:
            max_tokens = 320
        payload = {
            "model": body.get("model") or CFG["model"],
            "messages": messages,
            "temperature": body.get("temperature", 0.85),
            "max_tokens": max_tokens,
        }
        stream = bool(body.get("stream"))
        if stream:
            payload["stream"] = True
        req = urllib.request.Request(
            base + "/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": "Bearer " + key,
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=60) as res:
                if stream:
                    self.send_response(200)
                    self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                    self.send_header("Cache-Control", "no-cache")
                    self.send_header("Connection", "keep-alive")
                    self.send_header("X-Accel-Buffering", "no")
                    self._cors()
                    self.end_headers()
                    try:
                        started = time.time()
                        while True:
                            if time.time() - started > 90:
                                break
                            line = res.readline()
                            if not line:
                                break
                            self.wfile.write(line)
                            self.wfile.flush()
                            if b"[DONE]" in line:
                                break
                    except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                        pass
                    self.close_connection = True
                    return
                raw = res.read()
                self.send_response(res.status)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(raw)))
                self._cors()
                self.end_headers()
                self.wfile.write(raw)
        except urllib.error.HTTPError as exc:
            raw = exc.read()[:4000]
            self.send_response(exc.code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self._cors()
            self.end_headers()
            self.wfile.write(raw)
        except Exception as exc:
            self._json(502, {"error": "upstream_failed", "detail": str(exc)[:200]})

    def log_message(self, fmt, *args):
        print("[%s] %s" % (self.log_date_time_string(), fmt % args))


def main():
    port = 8848
    if len(sys.argv) > 1:
        port = int(sys.argv[1])
    elif os.environ.get("PORT"):
        port = int(os.environ["PORT"])
    # 本地默认只监听回环；容器部署用 WG_HOST=0.0.0.0 对外暴露
    host = os.environ.get("WG_HOST") or "127.0.0.1"

    try:
        httpd = ThreadingHTTPServer((host, port), Handler)
    except OSError as exc:
        print("端口 %s:%d 无法绑定：%s" % (host, port, exc))
        print("请先停止旧的 python -m http.server，或改用 python server.py 8850")
        sys.exit(1)

    shown = "127.0.0.1" if host in ("0.0.0.0", "::") else host
    print("雾港证词 · http://%s:%d" % (shown, port))
    print("上游：%s" % CFG["base"])
    print("模型：%s" % CFG["model"])
    print("密钥：%s" % ("服务端已配置" if CFG["key"] else "未配置（可在游戏设置中填写）"))
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")


if __name__ == "__main__":
    main()
