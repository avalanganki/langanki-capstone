"""Deploy pieces (issue #30): the API serves the web app and /env.js, and the deploy files hold no secrets."""

import pathlib
import re
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

import api.main as main
from api.main import app

ROOT = pathlib.Path(__file__).resolve().parent.parent


@pytest.fixture
def dist(tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><div id=root>PATTERNS-INDEX</div>")
    (tmp_path / "assets" / "app.js").write_text("console.log('PATTERNS-ASSET')")
    (tmp_path.parent / "outside.txt").write_text("SHOULD-NOT-BE-SERVED")
    with patch.object(main, "WEB_DIST", tmp_path):
        yield TestClient(app)


@pytest.mark.parametrize("path", ["/", "/oura/callback/", "/oura/callback/?code=x&state=y", "/patterns", "/past/entries"])
def test_app_paths_get_index_html(dist, path):
    response = dist.get(path)
    assert response.status_code == 200 and "PATTERNS-INDEX" in response.text
    assert response.headers["cache-control"] == "no-cache"


def test_real_files_are_served(dist):
    response = dist.get("/assets/app.js")
    assert response.status_code == 200 and "PATTERNS-ASSET" in response.text


def test_files_outside_dist_are_never_served(dist):
    for path in ("/../outside.txt", "/%2e%2e/outside.txt", "/assets/../../outside.txt"):
        assert "SHOULD-NOT-BE-SERVED" not in dist.get(path).text


def test_api_is_never_shadowed(dist):
    assert dist.get("/api/health").json() == {"status": "ok"}
    unknown = dist.get("/api/not-a-route")
    assert unknown.status_code == 404 and unknown.json() == {"detail": "Not found."}
    assert dist.get("/api").status_code == 404
    assert dist.get("/api/me").status_code == 401  # real routes still need sign-in


def test_no_dist_means_no_web_app(tmp_path):
    with patch.object(main, "WEB_DIST", tmp_path / "missing"):
        assert TestClient(app).get("/").status_code == 404


def settings(values):
    return patch("config.get", side_effect=lambda name, default="": values.get(name, default))


def test_env_js_gives_only_the_url_and_publishable_key():
    with settings({"SUPABASE_URL": "https://demo.supabase.co", "SUPABASE_PUBLISHABLE_KEY": "sb_publishable_demo", "SUPABASE_KEY": "sb_secret_SECRET",
                   "ANTHROPIC_API_KEY": "sk-ant-SECRET", "OURA_CLIENT_SECRET": "oura-SECRET"}):
        response = TestClient(app).get("/env.js")
    assert response.headers["content-type"].startswith("application/javascript")
    assert response.headers["cache-control"] == "no-store"
    assert response.text == 'window.__PATTERNS_ENV__ = {"supabaseUrl": "https://demo.supabase.co", "publishableKey": "sb_publishable_demo"};\n'
    assert "SECRET" not in response.text


@pytest.mark.parametrize("mistake", ["sb_secret_SECRET", "same-as-secret"])
def test_a_secret_key_in_the_publishable_slot_is_never_sent(mistake, caplog):
    secret = "same-as-secret" if mistake == "same-as-secret" else "sb_secret_other"
    with settings({"SUPABASE_URL": "https://demo.supabase.co", "SUPABASE_PUBLISHABLE_KEY": mistake, "SUPABASE_KEY": secret}):
        text = TestClient(app).get("/env.js").text
    assert mistake not in text and '"publishableKey": ""' in text
    assert mistake not in caplog.text


def test_env_js_not_shadowed_by_the_app(dist):
    assert dist.get("/env.js").text.startswith("window.__PATTERNS_ENV__ = ")


# --- deploy files ---

SECRET_LIKE = re.compile(r"sb_secret_\w|sk-ant-\w|eyJ[a-zA-Z0-9]{20,}|sb_publishable_\w")


def test_render_yaml_lists_every_variable_and_no_secret_values():
    text = (ROOT / "render.yaml").read_text()
    journal, demo = text.split("- type: web")[1:]
    for block in (journal, demo):
        for key in ("SUPABASE_URL", "SUPABASE_KEY", "SUPABASE_PUBLISHABLE_KEY", "ALLOWED_USER_ID", "ANTHROPIC_API_KEY"):
            assert re.search(rf"- key: {key}\n\s+sync: false", block), key
        assert "healthCheckPath: /api/health" in block and "runtime: docker" in block and "plan: free" in block
    assert "name: patterns-journal" in journal and "name: patterns-demo" in demo
    assert "https://patterns-journal.onrender.com/oura/callback/" in journal
    assert re.search(r'- key: PATTERNS_DEMO\n\s+value: "true"', demo) and "PATTERNS_DEMO" not in journal
    assert "OURA_CLIENT_SECRET" not in demo  # Oura is off in the demo
    assert not SECRET_LIKE.search(text)


def test_dockerfile_and_dockerignore():
    docker = (ROOT / "Dockerfile").read_text()
    assert "--no-access-log" in docker and "FROM python:3.9-slim" in docker and "USER patterns" in docker
    assert not SECRET_LIKE.search(docker) and "ENV SUPABASE" not in docker and "ARG" not in docker
    ignored = (ROOT / ".dockerignore").read_text().split()
    for entry in (".env", ".env.*", ".venv", ".git", "**/node_modules"):
        assert entry in ignored
    # #36: .env files in any folder (web/.env.local) stay out of the image, not just the root's.
    for entry in ("**/.env", "**/.env.*"):
        assert entry in ignored


def test_requirements_are_pinned():
    lines = [line for line in (ROOT / "requirements.txt").read_text().splitlines() if line and not line.startswith("#")]
    assert lines and all(re.fullmatch(r"[A-Za-z0-9_.-]+==[0-9][^ ]*", line) for line in lines)


def test_env_example_lists_every_setting_with_no_values():
    # #31 AC3: the grader copies .env.example; it must name every setting the app reads and hold no values.
    lines = [l for l in (ROOT / ".env.example").read_text().splitlines() if l and not l.startswith("#")]
    listed = {l.split("=", 1)[0]: l.split("=", 1)[1] for l in lines}
    assert all(value == "" for value in listed.values()), "no values in .env.example"
    read = set()
    for path in list(ROOT.glob("*.py")) + list((ROOT / "api").glob("*.py")) + list((ROOT / "scripts").glob("*.py")):
        read |= set(re.findall(r'(?:config\.)?get\("([A-Z][A-Z0-9_]+)"', path.read_text()))
    assert read <= set(listed), sorted(read - set(listed))
    assert "PATTERNS_DEMO" in listed
