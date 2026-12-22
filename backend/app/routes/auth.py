"""Authentication and account API routes."""

from functools import wraps
import sqlite3

from flask import Blueprint, g, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from ..db import get_db

bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def user_to_dict(user):
    """Return only public account fields; never send the password hash."""
    return {
        "id": user["id"],
        "login_name": user["login_name"],
        "role": user["role"],
        "is_active": bool(user["is_active"]),
    }


def get_current_user():
    """Load the signed-in, active user from the database."""
    user_id = session.get("user_id")
    if user_id is None:
        return None

    user = get_db().execute(
        "SELECT id, login_name, role, is_active "
        "FROM users WHERE id = ? AND is_active = 1",
        (user_id,),
    ).fetchone()

    if user is None:
        session.clear()

    return user


def login_required(view):
    """Reject a route unless the request has a valid signed-in session."""
    @wraps(view)
    def wrapped_view(*args, **kwargs):
        user = get_current_user()
        if user is None:
            return {"error": "Sign in is required."}, 401

        g.current_user = user
        return view(*args, **kwargs)

    return wrapped_view


def admin_required(view):
    """Reject a route unless its signed-in user has the admin role."""
    @wraps(view)
    def wrapped_view(*args, **kwargs):
        user = get_current_user()
        if user is None:
            return {"error": "Sign in is required."}, 401
        if user["role"] != "admin":
            return {"error": "Administrator permission is required."}, 403

        g.current_user = user
        return view(*args, **kwargs)

    return wrapped_view


@bp.post("/register")
def register():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "Send a JSON object with login_name and password."}, 400

    login_name = data.get("login_name")
    password = data.get("password")
    if not isinstance(login_name, str) or not isinstance(password, str):
        return {"error": "login_name and password are required strings."}, 400

    login_name = login_name.strip()
    if not 3 <= len(login_name) <= 80:
        return {"error": "login_name must contain 3 to 80 characters."}, 400
    if not 8 <= len(password) <= 1024:
        return {"error": "password must contain 8 to 1024 characters."}, 400

    try:
        cursor = get_db().execute(
            "INSERT INTO users (login_name, password_hash, role) "
            "VALUES (?, ?, 'customer')",
            (login_name, generate_password_hash(password)),
        )
        get_db().commit()
    except sqlite3.IntegrityError:
        return {"error": "That login_name is already in use."}, 409

    user = get_db().execute(
        "SELECT id, login_name, role, is_active "
        "FROM users WHERE id = ?",
        (cursor.lastrowid,),
    ).fetchone()
    return {"user": user_to_dict(user)}, 201


@bp.post("/login")
def login():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "Send a JSON object with login_name and password."}, 400

    login_name = data.get("login_name")
    password = data.get("password")
    if not isinstance(login_name, str) or not isinstance(password, str):
        return {"error": "login_name and password are required strings."}, 400

    user = get_db().execute(
        "SELECT id, login_name, password_hash, role, is_active "
        "FROM users WHERE login_name = ? AND is_active = 1",
        (login_name.strip(),),
    ).fetchone()
    if user is None or not check_password_hash(user["password_hash"], password):
        return {"error": "Invalid login_name or password."}, 401

    # Clear any previous session data before establishing this login.
    session.clear()
    session["user_id"] = user["id"]
    return {"user": user_to_dict(user)}


@bp.post("/logout")
def logout():
    session.clear()
    return {"message": "Signed out."}


@bp.get("/current-user")
@login_required
def current_user():
    return {"user": user_to_dict(g.current_user)}


@bp.get("/admin-check")
@admin_required
def admin_check():
    """Small route for demonstrating the server-side admin permission check."""
    return {"message": "Administrator access granted."}
