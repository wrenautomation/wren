#!/bin/bash
# @unit username-probe: Maigret behind a loopback HTTP server, on 127.0.0.1:4790 (WA-1471,
# designs/2026-11-30-username-probe.md). Runs ON the Postgres box (CI sends it over SSM).
# The box worker's UsernameProbe sends a username and the site entries (username-sites.ts);
# each probe runs in its own Python process, so memory goes back after it. One probe at a time.
# Residential exit (WA-1477): the DataImpulse URL from SSM [param] goes into the container's env only;
# a request asks for it by name (`exit: "residential"`), so the login is never in a request or a journal.
# Same image, same env and running: left alone.
# Usage: box-username-probe.sh [region] [param]
set -euo pipefail
region="${1:-us-east-1}" param="${2:-/wren/prod/username-probe-proxy}"
dir=/var/lib/wren-pg/username-probe
maigret=0.6.7
mkdir -p "$dir/build"
umask 077
# missing or `{}`: direct only. Any other read error keeps the exit the unit had.
if url="$(aws ssm get-parameter --region "$region" --name "$param" --with-decryption \
  --query Parameter.Value --output text 2>"$dir/ssm.err")"; then
  if [ -n "$url" ] && [ "$url" != "{}" ]; then
    printf 'PROBE_RESIDENTIAL=%s\n' "$url" > "$dir/exit.env.new"
  else
    echo "username-probe: $param is empty, direct only" >&2
    : > "$dir/exit.env.new"
  fi
  mv "$dir/exit.env.new" "$dir/exit.env"
elif grep -q ParameterNotFound "$dir/ssm.err"; then
  echo "username-probe: no $param, direct only" >&2
  : > "$dir/exit.env"
else
  echo "username-probe: $param unreadable, exit left as it was: $(tail -c 300 "$dir/ssm.err")" >&2
  [ -f "$dir/exit.env" ] || : > "$dir/exit.env"
fi
rm -f "$dir/ssm.err"
umask 022

cat > "$dir/build/Dockerfile" <<DOCKER
FROM python:3.12.8-slim
RUN pip install --no-cache-dir maigret==$maigret && useradd --system --no-create-home probe
COPY server.py /srv/server.py
USER probe
CMD ["python", "-I", "/srv/server.py"]
DOCKER

cat > "$dir/build/server.py" <<'PY'
"""Username probe: POST /probe runs Maigret on the sites sent; POST /selfcheck runs Maigret's
self_check on them (the canary); GET /health answers ok."""
import json, os, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = 4790
# one probe at a time (256 MB cap); a second waits this long, then 503
WAIT_S = 120
HARD_CAP_S = 600
lock = threading.Lock()


def secrets():
    """the residential URL and its login parts, raw and %-encoded: never in a reply"""
    from urllib.parse import quote, unquote, urlsplit
    url = os.environ.get("PROBE_RESIDENTIAL") or ""
    if not url:
        return []
    u = urlsplit(url if "://" in url else "http://" + url)
    parts = {url}
    for p in (u.username, u.password):
        if p:
            parts |= {p, unquote(p), quote(unquote(p), safe="")}
    return sorted((p for p in parts if len(p) >= 4), key=len, reverse=True)


SECRETS = secrets()


def scrub(text):
    for p in SECRETS:
        text = text.replace(p, "[residential]")
    return text


def scrub_all(v):
    """every string in a reply, before json escapes a quote or backslash in the login"""
    if isinstance(v, str):
        return scrub(v)
    if isinstance(v, dict):
        return {scrub_all(k): scrub_all(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [scrub_all(x) for x in v]
    return v


def run_one(mode):
    """child: one probe or one self-check, request on stdin, results on stdout"""
    import asyncio, logging
    from maigret.checking import maigret, self_check
    from maigret.sites import MaigretDatabase

    req = json.load(sys.stdin)
    db = MaigretDatabase().load_from_json(req["db"])
    sites = {s.name: s for s in db.sites}
    log = logging.getLogger("probe")
    log.setLevel(logging.CRITICAL)
    # the login lives in this container's env; a request names the exit only
    proxy = os.environ.get("PROBE_RESIDENTIAL") if req.get("exit") == "residential" else None
    if mode == "selfcheck":
        # per site: issues ("Error checking <name>: ..." = refused; the rest = the check is broken)
        res = asyncio.run(self_check(
            db, sites, log, silent=True, max_connections=10, proxy=proxy,
            auto_disable=False, no_progressbar=True,
        ))
        out = {r["site_name"]: {k: r[k] for k in ("issues", "recommendations")} for r in res["results"]}
        json.dump(out, sys.stdout, default=str)
        return
    res = asyncio.run(maigret(
        req["username"], sites, log,
        timeout=req.get("timeout", 15), retries=req.get("retries", 1),
        is_parsing_enabled=True, no_progressbar=True, max_connections=20, proxy=proxy,
    ))
    out = {}
    for name, r in res.items():
        st = r.get("status")
        err = getattr(st, "error", None)
        out[name] = {
            "status": str(st).lower() if st else "unknown",
            "url": r.get("url_user") or None,
            "http_status": r.get("http_status") or None,
            "rank": r.get("rank"),
            "ids": getattr(st, "ids_data", None) or None,
            "query_time": getattr(st, "query_time", None),
            "error": {"type": str(err.type), "desc": err.desc} if err else None,
            "tags": list(getattr(st, "tags", []) or []),
        }
    json.dump(out, sys.stdout, default=str)


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, body):
        # Maigret puts exception text in a site's error and a self-check's issues
        data = scrub(json.dumps(scrub_all(body), default=str)).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/health":
            import importlib.metadata as md
            return self.reply(200, {
                "ok": True, "maigret": md.version("maigret"),
                "residential": bool(os.environ.get("PROBE_RESIDENTIAL")),
            })
        self.reply(404, {"error": "not found"})

    def do_POST(self):
        mode = {"/probe": "probe", "/selfcheck": "selfcheck"}.get(self.path)
        if not mode:
            return self.reply(404, {"error": "not found"})
        body = self.rfile.read(int(self.headers.get("content-length") or 0))
        try:
            req = json.loads(body)
            assert mode == "selfcheck" or (isinstance(req.get("username"), str) and req["username"].strip())
            assert isinstance(req.get("db", {}).get("sites"), dict)
            assert req.get("exit", "direct") in ("direct", "residential")
        except Exception:
            need = "{username, db: {engines, sites}}" if mode == "probe" else "{db: {engines, sites}}"
            return self.reply(400, {"error": f"need {need}, exit direct|residential"})
        if req.get("exit") == "residential" and not os.environ.get("PROBE_RESIDENTIAL"):
            return self.reply(409, {"error": "no residential exit on this box"})
        if not lock.acquire(timeout=WAIT_S):
            return self.reply(503, {"error": f"busy: another probe ran past {WAIT_S}s"})
        try:
            t0 = time.time()
            p = subprocess.run(
                [sys.executable, "-I", __file__, "--run", mode], input=body,
                capture_output=True, timeout=HARD_CAP_S,
            )
            if p.returncode != 0:
                return self.reply(500, {"error": scrub(p.stderr.decode(errors="replace"))[-2000:]})
            import importlib.metadata as md
            self.reply(200, {
                "maigret": md.version("maigret"),
                "exit": req.get("exit", "direct"),
                "seconds": round(time.time() - t0, 1),
                "sites": json.loads(p.stdout),
            })
        except subprocess.TimeoutExpired:
            self.reply(504, {"error": f"probe ran past {HARD_CAP_S}s"})
        finally:
            lock.release()

    def log_message(self, fmt, *args):
        sys.stderr.write("%s %s\n" % (self.command, self.path))


if __name__ == "__main__":
    if "--run" in sys.argv:
        run_one(sys.argv[-1])
    else:
        ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
PY

# the tag carries the build files' hash: a new server.py is a new image
hash=$(cat "$dir/build/Dockerfile" "$dir/build/server.py" | sha256sum | cut -c1-12)
image="wren-username-probe:$maigret-$hash"
# a changed exit (a new login, or none) restarts the container
env_hash=$(sha256sum "$dir/exit.env" | cut -c1-12)
if [ "$(docker inspect -f '{{.State.Running}} {{.Config.Image}} {{index .Config.Labels "exit-env"}}' wren-username-probe 2>/dev/null)" = "true $image $env_hash" ]; then
  echo "username-probe unchanged, left running"
  exit 0
fi
docker image inspect "$image" >/dev/null 2>&1 || docker build -q -t "$image" "$dir/build" >/dev/null

docker rm -f wren-username-probe >/dev/null 2>&1 || true
docker run -d --name wren-username-probe --restart unless-stopped --network host --memory 256m \
  --env-file "$dir/exit.env" --label "exit-env=$env_hash" --log-opt max-size=10m --log-opt max-file=3 "$image" >/dev/null
# older builds of this unit: their space back
docker images --format '{{.Repository}}:{{.Tag}}' wren-username-probe | grep -vx "$image" |
  xargs -r docker rmi >/dev/null 2>&1 || true

for _ in $(seq 1 20); do
  sleep 1
  if curl -fsS http://127.0.0.1:4790/health >/dev/null 2>&1; then
    echo "username-probe up ($image)"
    exit 0
  fi
done
echo "username-probe did not come up:"
docker logs --tail 30 wren-username-probe 2>&1 || true
exit 1
