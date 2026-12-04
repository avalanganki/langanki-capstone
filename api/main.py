"""Patterns API (issues #17, #19, #21, #23, #25, #29, #30). Holds every secret; the browser only ever sends its Supabase access token.

In production (#30) it also serves the built web app from web/dist, and /env.js hands the
browser only the Supabase URL and publishable key, never a secret.

Never log tokens, user IDs, emails, journal text, or health values.
Oura data never goes to Claude or any AI model (Oura API agreement Sec. 4(d)).
"""

import json
import logging
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response

import config

from api import entries_routes, followup_routes, nights_routes, oura_routes, patterns_routes, tags_routes
from api.auth import CHECK_FAILED, NOT_ALLOWED, SIGN_IN_REQUIRED, require_user  # noqa: F401

DEV_ORIGINS = ["http://localhost:5173"]  # Vite dev server. Live, the API serves the app itself: same origin, no CORS.
WEB_DIST = Path(__file__).resolve().parent.parent / "web" / "dist"
NOT_FOUND = "Not found."

logger = logging.getLogger("patterns.api")

INVALID_REQUEST = "Invalid request."

app = FastAPI(title="Patterns API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=DEV_ORIGINS,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(RequestValidationError)
def invalid_request(request, exc):
    # FastAPI's default 422 echoes the request body back, which could include journal text.
    return JSONResponse(status_code=422, content={"detail": INVALID_REQUEST})


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/me")
def me(user_id: str = Depends(require_user)):
    # Never return email or IDs: the frontend only needs to know the sign-in works.
    return {"signed_in": True}


app.include_router(entries_routes.router)
app.include_router(followup_routes.router)
app.include_router(tags_routes.router)
app.include_router(nights_routes.router)
app.include_router(oura_routes.router)
app.include_router(patterns_routes.router)


def browser_settings():
    """What the browser may know: the Supabase URL and the publishable key. Never a secret key.

    A secret key put in SUPABASE_PUBLISHABLE_KEY by mistake is dropped, not sent.
    """
    url = config.get("SUPABASE_URL")
    key = config.get("SUPABASE_PUBLISHABLE_KEY")
    if key and (key.startswith("sb_secret_") or key == config.get("SUPABASE_KEY")):
        logger.error("SUPABASE_PUBLISHABLE_KEY holds a secret key; not sent to the browser.")
        key = ""
    return {"supabaseUrl": url, "publishableKey": key}


@app.get("/env.js", include_in_schema=False)
def env_js():
    body = "window.__PATTERNS_ENV__ = " + json.dumps(browser_settings()) + ";\n"
    return Response(body, media_type="application/javascript", headers={"Cache-Control": "no-store"})


@app.get("/{path:path}", include_in_schema=False)
def web_app(path: str):
    """The built web app: a real file when there is one, otherwise index.html (so /oura/callback/ loads the app)."""
    if path == "api" or path.startswith("api/"):
        raise HTTPException(status_code=404, detail=NOT_FOUND)  # an unknown API path stays a JSON 404
    dist = WEB_DIST.resolve()
    index = dist / "index.html"
    if not index.is_file():
        raise HTTPException(status_code=404, detail=NOT_FOUND)
    if path:
        file = (dist / path).resolve()
        if dist in file.parents and file.is_file():
            return FileResponse(file)
    return FileResponse(index, headers={"Cache-Control": "no-cache"})
