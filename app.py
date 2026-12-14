"""Karaoke Lesson Builder - local timing engine + web app.

Start it with Start.bat (Windows). It opens the builder in your browser.
The timing engine is faster-whisper (Whisper) on this computer: it writes every word
with its exact start and end time. If the teacher pastes the book script, the builder
keeps the script's wording and uses these times.
Nothing is uploaded to the internet. The speech model downloads once.
"""
import base64, json, os, re, socket, subprocess, sys, tempfile, threading, time, traceback, uuid, webbrowser
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs, unquote

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
WEB = os.path.join(HERE, "web")
SAMPLES = os.path.join(HERE, "samples")
OUT = os.path.join(HERE, "output")
RT = os.path.join(HERE, "runtime")
MOCK = "--mock" in sys.argv          # test mode: returns the sample's known timings, no speech model
NO_BROWSER = "--no-browser" in sys.argv
MODELS = {"fast": "base.en", "accurate": "small.en", "best": "medium.en"}
JOBS, LOADED = {}, {}
MODEL_LOCK = threading.Lock()
SAVE_LOCK = threading.Lock()


def log(*a):
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + " ".join(str(x) for x in a)
    print(line, flush=True)
    try:
        os.makedirs(RT, exist_ok=True)
        with open(os.path.join(RT, "app-log.txt"), "a", encoding="utf-8") as f:
            f.write(line + "\n")
    except Exception:
        pass


# ---------- timing job ----------
# ---------- computer check ----------
def mem_gb():
    """(total, free) memory in GB, or (None, None)."""
    try:
        if os.name == "nt":
            import ctypes

            class MS(ctypes.Structure):
                _fields_ = [("dwLength", ctypes.c_ulong), ("dwMemoryLoad", ctypes.c_ulong), ("ullTotalPhys", ctypes.c_ulonglong),
                            ("ullAvailPhys", ctypes.c_ulonglong), ("ullTotalPageFile", ctypes.c_ulonglong), ("ullAvailPageFile", ctypes.c_ulonglong),
                            ("ullTotalVirtual", ctypes.c_ulonglong), ("ullAvailVirtual", ctypes.c_ulonglong), ("ullAvailExtendedVirtual", ctypes.c_ulonglong)]
            m = MS()
            m.dwLength = ctypes.sizeof(MS)
            ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
            return m.ullTotalPhys / 2**30, m.ullAvailPhys / 2**30
        info = dict(l.split(":", 1) for l in open("/proc/meminfo"))
        kb = lambda k: int(info[k].split()[0]) / 2**20
        return kb("MemTotal"), kb("MemAvailable")
    except Exception:
        return None, None


def cpu_name():
    try:
        if os.name == "nt":
            import winreg
            k = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0")
            return winreg.QueryValueEx(k, "ProcessorNameString")[0].strip()
        for l in open("/proc/cpuinfo"):
            if l.startswith("model name"):
                return l.split(":", 1)[1].strip()
    except Exception:
        pass
    import platform
    return platform.processor() or "unknown"


def sysinfo():
    import platform, shutil as sh
    from importlib import metadata
    total, free = mem_gb()
    vers = {}
    for p in ("faster-whisper", "ctranslate2", "onnxruntime", "av", "huggingface-hub", "spacy", "en-core-web-sm"):
        try:
            vers[p] = metadata.version(p)
        except Exception:
            vers[p] = "not installed"
    models = []
    mdir = os.environ.get("HF_HOME") or os.path.join(os.path.expanduser("~"), ".cache", "huggingface")
    for root, dirs, files in os.walk(mdir):
        if "model.bin" in files:
            models.append(os.path.basename(os.path.dirname(os.path.dirname(root))).replace("models--Systran--faster-whisper-", "") or root)
    return {"windows": platform.platform(), "cpu": cpu_name(), "cores": os.cpu_count(),
            "ram_total_gb": round(total, 1) if total else None, "ram_free_gb": round(free, 1) if free else None,
            "disk_free_gb": round(sh.disk_usage(HERE).free / 2**30, 1), "python": platform.python_version(),
            "packages": vers, "models_downloaded": sorted(set(models)), "log": ENGINE_LOG}


# ---------- timing job (the speech engine runs in its own process) ----------
ENGINE_LOG = os.path.join(RT, "engine-log.txt")
NEED_GB = {"fast": 0.8, "accurate": 1.4, "best": 3.0}
CRASH = {0xC000001D: "the processor could not run the speech engine (missing instruction)",
         0xC0000005: "the speech engine crashed (memory access error)",
         0xC0000409: "the speech engine stopped itself (internal error)",
         0xC0000017: "the computer ran out of memory",
         0xC000012D: "the computer ran out of memory (page file)",
         3: "the speech engine stopped itself (abort)",
         0xFFFFFFFA: "the speech engine stopped itself (abort)", 0xFFFFFFF7: "the computer stopped the speech engine (usually: out of memory)",
         0xFFFFFFF5: "the speech engine crashed (memory access error)", 0xFFFFFFFC: "the processor could not run the speech engine (missing instruction)"}


def run_engine(J, audio_path, quality):
    """Run engine_worker.py once. Returns (result or None, error text or None, crashed: bool)."""
    name = MODELS.get(quality, "small.en")
    res_path = audio_path + ".json"
    os.makedirs(RT, exist_ok=True)
    cmd = [sys.executable, os.path.join(HERE, "engine_worker.py"), audio_path, name, res_path, ENGINE_LOG]
    if MOCK:
        cmd.append(os.environ.get("KLB_MOCK_ENGINE", "mock"))
    flags = 0x08000000 if os.name == "nt" else 0  # no extra console window
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8",
                         errors="replace", creationflags=flags, cwd=HERE)
    tail, err = [], None
    for line in p.stdout:
        line = line.strip()
        if not line:
            continue
        try:
            m = json.loads(line)
        except ValueError:
            tail = (tail + [line])[-12:]  # engine's own messages (download progress, warnings)
            continue
        if m.get("state") == "error":
            err = m
        elif m.get("state") in ("loading", "working"):
            J.update(state=m["state"], msg=m.get("msg", ""), pct=m.get("pct", J.get("pct", 0)))
    rc = p.wait()
    if rc == 0 and os.path.exists(res_path):
        with open(res_path, encoding="utf-8") as f:
            res = json.load(f)
        os.remove(res_path)
        return res, None, False
    code = rc & 0xFFFFFFFF
    if err:
        why = err.get("msg", "error")
        if err.get("kind") == "memory":
            return None, why, True
        return None, why + ("\n" + err.get("trace", "") if err.get("trace") else ""), False
    why = CRASH.get(code, f"the speech engine closed unexpectedly (code {rc})")
    detail = "\n".join(tail[-6:])
    log(f"engine crash rc={rc} ({hex(code)}): {why}")
    return None, why + (f"\nLast messages:\n{detail}" if detail else ""), True


def run_job(jid, audio_path, text, quality):
    J = JOBS[jid]
    try:
        total, free = mem_gb()
        order = ["best", "accurate", "fast"]
        q = quality if quality in order else "accurate"
        if free is not None and not MOCK:
            while q != "fast" and free < NEED_GB[q]:
                q = order[order.index(q) + 1]
            if q != quality:
                J.update(note=f"Only {free:.1f} GB of memory is free, so the lighter '{q}' model is used.")
        J.update(state="loading", msg="Starting…", pct=0, quality=q)
        res, why, crashed = run_engine(J, audio_path, q)
        if res is None and crashed and q != "fast":
            log("retrying with fast after:", why.split(chr(10))[0])
            J.update(state="loading", msg=f"The '{q}' model failed ({why.splitlines()[0]}). Trying again with the lighter 'fast' model…", pct=0,
                     note=f"The '{q}' model failed on this computer, so the 'fast' model was used.")
            q = "fast"
            res, why2, crashed = run_engine(J, audio_path, q)
            if res is None:
                why = why2
        if res is None:
            raise RuntimeError(why + f"\n\nPress 'Check this computer' in step 2 and send a screenshot, plus the file {ENGINE_LOG}")
        if not any(segment["words"] for segment in res.get("segments", [])):
            raise ValueError("No speech with word timings was found. Check the recording and try again.")
        res["quality_used"] = q
        if J.get("note"):
            res["note"] = J["note"]
        J.update(state="done", msg="Done", pct=100, result=res)
        log("job done:", jid, q, len(res["segments"]), "segments")
    except Exception as e:
        log("job error:", str(e).split(chr(10))[0])
        plain = isinstance(e, RuntimeError)
        J.update(state="error", msg=str(e) if plain else f"{type(e).__name__}: {e}", trace="" if plain else traceback.format_exc())
    finally:
        try:
            os.remove(audio_path)
        except Exception:
            pass


# ---------- web server ----------
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
         ".mp3": "audio/mpeg", ".txt": "text/plain; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml"}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, body, ctype="application/json"):
        if isinstance(body, (dict, list)):
            body = json.dumps(body).encode()
        elif isinstance(body, str):
            body = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def static(self, root, rel):
        p = os.path.realpath(os.path.join(root, rel))
        if os.path.dirname(p) != os.path.realpath(root) or not os.path.isfile(p):
            return self.send(404, {"error": "not found"})
        with open(p, "rb") as f:
            self.send(200, f.read(), TYPES.get(os.path.splitext(p)[1].lower(), "application/octet-stream"))

    def do_GET(self):
        u = urlparse(self.path)
        if u.path in ("/", "/index.html"):
            return self.static(WEB, "home.built.html")
        if u.path in ("/listening", "/listening/"):
            return self.static(WEB, "builder.html")
        if u.path in ("/lesson", "/lesson/"):
            return self.static(WEB, "lesson.html")
        if u.path in ("/reading", "/reading/"):
            return self.static(WEB, "reading.html")
        if u.path in ("/writing", "/writing/"):
            return self.static(WEB, "writing.html")
        if u.path == "/favicon.ico":
            return self.send(204, b"", "image/x-icon")
        if u.path == "/api/list":
            os.makedirs(OUT, exist_ok=True)
            items = []
            for n in os.listdir(OUT):
                if n.lower().endswith((".html", ".htm")):
                    fp = os.path.join(OUT, n)
                    t = os.path.getmtime(fp)
                    with open(fp, encoding="utf-8", errors="ignore") as f:
                        head = f.read(800)
                    m = re.search(r'name="lesson-kind" content="(\w+)"', head)
                    kind = m.group(1) if m else "listening"
                    items.append({"name": n, "t": t, "kind": kind, "date": time.strftime("%d %b %Y, %H:%M", time.localtime(t))})
            items.sort(key=lambda x: -x["t"])
            return self.send(200, items)
        if u.path == "/api/sysinfo":
            return self.send(200, sysinfo())
        if u.path == "/api/status":
            return self.send(200, {"ok": True, "mock": MOCK, "out": OUT})
        if u.path == "/api/job":
            jid = parse_qs(u.query).get("id", [""])[0]
            j = JOBS.get(jid)
            return self.send(200, j if j else {"state": "error", "msg": "unknown job"})
        if u.path.startswith("/output/"):
            return self.static(OUT, unquote(u.path[len("/output/"):]))
        if u.path.startswith("/samples/"):
            return self.static(SAMPLES, unquote(u.path[len("/samples/"):]))
        return self.static(WEB, u.path.lstrip("/"))

    def body(self):
        n = int(self.headers.get("Content-Length", 0))
        return json.loads(self.rfile.read(n) or b"{}")

    def do_POST(self):
        u = urlparse(self.path)
        try:
            if u.path == "/api/job":
                d = self.body()
                audio = d.get("audio", "")
                head, _, b64 = audio.partition(",")
                ext = ".mp3" if "mpeg" in head or "mp3" in head else ".wav" if "wav" in head else ".m4a" if "mp4" in head or "m4a" in head else ".audio"
                os.makedirs(os.path.join(RT, "tmp"), exist_ok=True)
                fd, path = tempfile.mkstemp(suffix=ext, dir=os.path.join(RT, "tmp"))
                with os.fdopen(fd, "wb") as f:
                    f.write(base64.b64decode(b64 or audio))
                jid = uuid.uuid4().hex[:10]
                JOBS[jid] = {"state": "queued", "msg": "Starting…"}
                threading.Thread(target=run_job, args=(jid, path, d.get("text", ""), d.get("quality", "accurate")), daemon=True).start()
                return self.send(200, {"id": jid})
            if u.path == "/api/analyze":
                d = self.body()
                text = (d.get("text") or "").strip()
                if not text:
                    return self.send(200, {"error": "no text"})
                if MOCK:
                    with open(os.path.join(SAMPLES, "reading_sample_analysis.json"), encoding="utf-8") as f:
                        return self.send(200, json.load(f))
                try:
                    import reading_nlp
                    return self.send(200, reading_nlp.analyze(text))
                except ImportError as e:
                    return self.send(200, {"error": f"The text engine is not installed yet ({e}). Close the app and run Start.bat again."})
            if u.path == "/api/write":
                d = self.body()
                text = (d.get("text") or "").strip()
                if not text:
                    return self.send(200, {"error": "no text"})
                if MOCK:
                    with open(os.path.join(SAMPLES, "writing_sample_analysis.json"), encoding="utf-8") as f:
                        return self.send(200, json.load(f))
                try:
                    import writing_nlp
                    return self.send(200, writing_nlp.analyze(text, d.get("task") or ""))
                except ImportError as e:
                    return self.send(200, {"error": f"The text engine is not installed yet ({e}). Close the app and run Start.bat again."})
            if u.path == "/api/fetchimg":
                import urllib.request
                url = (self.body().get("url") or "").strip()
                if not re.match(r"^https?://", url):
                    return self.send(200, {"ok": False, "error": "not a web address"})
                req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130 Safari/537.36"})
                with urllib.request.urlopen(req, timeout=20) as r:
                    ctype = r.headers.get("Content-Type", "").split(";")[0].strip()
                    data = r.read(15 * 1024 * 1024 + 1)
                if not ctype.startswith("image/") or len(data) > 15 * 1024 * 1024:
                    return self.send(200, {"ok": False, "error": "the link is not a picture"})
                return self.send(200, {"ok": True, "data": f"data:{ctype};base64," + base64.b64encode(data).decode()})
            if u.path == "/api/save":
                d = self.body()
                name = os.path.basename(d.get("name") or "listening-lesson.html")
                os.makedirs(OUT, exist_ok=True)
                html = d.get("html")
                if not name.lower().endswith((".html", ".htm")) or not isinstance(html, str) or not html.strip():
                    return self.send(400, {"ok": False, "error": "Choose an HTML filename and a lesson to save."})
                with SAVE_LOCK:
                    stem, ext = os.path.splitext(name)
                    index = 2
                    while d.get("create") and os.path.exists(os.path.join(OUT, name)):
                        name = f"{stem}-{index}{ext}"
                        index += 1
                    p = os.path.join(OUT, name)
                    fd, tmp = tempfile.mkstemp(dir=OUT)
                    try:
                        with os.fdopen(fd, "w", encoding="utf-8") as f:
                            f.write(html)
                        os.replace(tmp, p)
                    finally:
                        if os.path.exists(tmp):
                            os.remove(tmp)
                log("saved", p)
                return self.send(200, {"ok": True, "path": p, "name": name})
            if u.path == "/api/open":
                os.makedirs(OUT, exist_ok=True)
                if os.name == "nt":
                    os.startfile(OUT)  # type: ignore[attr-defined]
                return self.send(200, {"ok": True})
            return self.send(404, {"error": "not found"})
        except Exception as e:
            return self.send(500, {"ok": False, "error": str(e)})


def free_port(start=8765):
    for p in range(start, start + 40):
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", p))
                return p
            except OSError:
                continue
    raise SystemExit("No free port found.")


def main():
    import faulthandler
    os.makedirs(RT, exist_ok=True)
    faulthandler.enable(open(os.path.join(RT, "app-crash.txt"), "a"), all_threads=True)
    log("app start", sys.version.split()[0])
    port = free_port()
    srv = ThreadingHTTPServer(("127.0.0.1", port), H)
    url = f"http://127.0.0.1:{port}/"
    print("\n  Teacher Lesson Studio is running" + ("  [TEST MODE]" if MOCK else ""))
    print(f"  Open: {url}")
    print("  Keep this window open while you work. Close it to stop.\n", flush=True)
    if not NO_BROWSER:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
