"""Authentication and account API routes."""

from flask import Blueprint

bp = Blueprint("auth", __name__, url_prefix="/api/auth")
