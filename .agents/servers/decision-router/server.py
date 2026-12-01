import asyncio
import json
import os
import sys
from collections import OrderedDict
from pathlib import Path

import torch
from aiohttp import web

from drivers.base import ScoreDriver
from drivers.hf_seq_cls import Classifier

home = Path(os.environ["WORKLOOM_ROUTER_HOME"])
registry, initial, version, timeout = json.loads(sys.argv[1])
lock = asyncio.Lock()
stop = asyncio.Event()
cache = OrderedDict()
driver: ScoreDriver | None = None
active = None
idle_seq = 0
timer = pending = None


def flush():
    global pending
    if pending:
        pending.cancel()
        pending = None
    if active:
        path = home / f"cache-{active}.json"
        with path.with_suffix(".tmp").open("w") as f:
            json.dump(list(cache.items()), f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(path.with_suffix(".tmp"), path)


def switch(identity):
    global driver, active, cache
    cfg = registry[identity]
    marker = json.loads((home / "setup-ok.json").read_text())[identity]
    flush()
    if driver:
        driver.unload()
        driver = None
    active = None
    next_driver = Classifier(cfg, marker["path"])
    next_driver.load()
    driver = next_driver
    active = identity
    path = home / f"cache-{active}.json"
    cache = OrderedDict(json.loads(path.read_text()) if path.exists() else [])


async def expire(seq):
    async with lock:
        if seq == idle_seq:
            stop.set()


def touch():
    global idle_seq, timer
    idle_seq += 1
    if timer:
        timer.cancel()
    if timeout:
        seq = idle_seq
        timer = asyncio.get_running_loop().call_later(timeout, lambda: asyncio.create_task(expire(seq)))


def health():
    return dict(ok=bool(active), active_identity=active, version=version, pid=os.getpid(),
                vram_mb=round(torch.cuda.memory_allocated()/1048576))


async def handle(request):
    global pending
    if request.url.host != "127.0.0.1":
        raise web.HTTPForbidden()
    if request.path == "/health":
        return web.json_response(health())
    if request.headers.get("Origin") or request.content_type != "application/json":
        raise web.HTTPForbidden()
    body = await request.json()
    async with lock:
        if stop.is_set():
            raise web.HTTPServiceUnavailable()
        try:
            if request.path == "/shutdown":
                stop.set()
            elif request.path == "/switch":
                if body.get("identity") not in registry:
                    raise web.HTTPBadRequest()
                switch(body["identity"])
            else:
                if body["identity"] != active:
                    raise web.HTTPConflict()
                pairs = body["pairs"]
                if not isinstance(pairs, list) or not 1 <= len(pairs) <= 64 or not all(
                    isinstance(p, list) and len(p) == 2 and all(isinstance(s, str) for s in p) for p in pairs
                ):
                    raise web.HTTPBadRequest()
                keys = [json.dumps(p, ensure_ascii=False) for p in pairs]
                missing = {k: p for k, p in zip(keys, pairs) if k not in cache}
                if missing:
                    scores = await asyncio.to_thread(driver.score_batch, list(missing.values()))
                    cache.update(zip(missing, scores, strict=True))
                    if pending:
                        pending.cancel()
                    pending = asyncio.get_running_loop().call_later(2, flush)
                for k in keys:
                    cache.move_to_end(k)
                while len(cache) > 4096:
                    cache.popitem(last=False)
                return web.json_response({"scores": [cache[k] for k in keys], **health()})
            return web.json_response(health())
        finally:
            touch()


async def main():
    switch(initial)
    app = web.Application()
    app.router.add_get("/health", handle)
    for path in ("/switch", "/shutdown", "/evaluate"):
        app.router.add_post(path, handle)
    runner = web.AppRunner(app)
    try:
        await runner.setup()
        await web.TCPSite(runner, "127.0.0.1", int(os.getenv("WORKLOOM_ROUTER_PORT", 18741))).start()
        touch()
        await stop.wait()
    finally:
        await runner.cleanup()
        flush()
        if driver:
            driver.unload()


asyncio.run(main())
