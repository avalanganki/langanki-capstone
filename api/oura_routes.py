"""Oura settings for the new UI (issue #25): status, connect, callback, refresh, disconnect.

Never return or log tokens, the sign-in code, or health values. Oura error messages are
plain language and safe to show (see `oura.OuraError`).
Oura data never goes to Claude or any AI model (Oura API agreement Sec. 4(d)).
"""

import requests
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel

import config
import oura
from api.auth import require_user
from api.storage import database

WEB_REDIRECT_URI = "http://localhost:5173/oura/callback/"

NOT_SET_UP = "Oura isn't set up on this server."
DEMO_OFF = "Oura is off in the demo."
SIGN_IN_FAILED = "Sign-in expired or didn't match. Try Connect again."
CONNECT_UNREACHABLE = "Couldn't reach Oura. Try Connect again."

router = APIRouter(prefix="/api/oura", dependencies=[Depends(require_user)])


class Callback(BaseModel):
    code: str
    state: str


def web_settings():
    """Oura settings with the new UI's own return address; Streamlit keeps OURA_REDIRECT_URI."""
    return {**oura.get_settings(), "redirect_uri": config.get("OURA_WEB_REDIRECT_URI") or WEB_REDIRECT_URI}


def iso(when):
    return when.isoformat() if when else None


def refuse_in_demo():
    if config.is_demo():
        raise HTTPException(status_code=409, detail=DEMO_OFF)


@router.get("/status")
def status():
    demo = config.is_demo()
    configured = not demo and oura.is_configured(web_settings())
    with database() as client:
        connected = oura.load_connection(client) is not None
        updated = oura.last_fetched(client)
    return {"configured": configured, "connected": connected, "last_updated": iso(updated), "demo": demo}


@router.post("/connect")
def connect():
    refuse_in_demo()
    settings = web_settings()
    if not oura.is_configured(settings):
        raise HTTPException(status_code=409, detail=NOT_SET_UP)
    return {"url": oura.start_sign_in(settings)}


@router.post("/callback")
def callback(body: Callback):
    refuse_in_demo()
    # The code arrives in the body, never a query string, so it can't land in the request log.
    try:
        tokens = oura.finish_sign_in(body.state, body.code, web_settings())
    except oura.OuraAuthError:
        raise HTTPException(status_code=400, detail=SIGN_IN_FAILED) from None
    except requests.RequestException:
        raise HTTPException(status_code=503, detail=CONNECT_UNREACHABLE) from None
    with database() as client:
        oura.save_connection(client, tokens)
    return {"connected": True}


@router.post("/refresh")
def refresh():
    refuse_in_demo()
    with database() as client:
        try:
            count = oura.sync_nights(client)
        except (oura.OuraNotConnected, oura.OuraAuthError) as err:
            raise HTTPException(status_code=409, detail=str(err)) from None
        except oura.OuraError as err:
            raise HTTPException(status_code=503, detail=str(err)) from None
        updated = oura.last_fetched(client)
    return {"updated": count, "last_updated": iso(updated)}


@router.post("/disconnect", status_code=204)
def disconnect():
    refuse_in_demo()
    with database() as client:
        oura.disconnect(client)
    return Response(status_code=204)
