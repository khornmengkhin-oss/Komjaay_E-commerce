"""Flask application factory."""

import os

from flask import Flask
from werkzeug.exceptions import RequestEntityTooLarge

from . import db
from .routes.auth import bp as auth_bp
from .routes.business import bp as business_bp
from .routes.cart import bp as cart_bp
from .routes.delivery_areas import bp as delivery_areas_bp
from .routes.notifications import bp as notifications_bp
from .routes.orders import bp as orders_bp
from .routes.products import bp as products_bp


def create_app(test_config=None):
    app = Flask(__name__, instance_relative_config=True)
    secret_key = os.environ.get("KOMRERK_SECRET_KEY")
    if test_config is not None and test_config.get("SECRET_KEY"):
        secret_key = test_config["SECRET_KEY"]
    elif test_config is not None and test_config.get("TESTING") and not secret_key:
        secret_key = "test-only-session-secret"
    if not secret_key:
        raise RuntimeError(
            "KOMRERK_SECRET_KEY is not set. Generate a local session secret "
            "and export it before starting Flask."
        )

    app.config.from_mapping(
        SECRET_KEY=secret_key,
        DATABASE=os.environ.get(
            "KOMRERK_DATABASE", app.instance_path + "/komrerk.sqlite3"
        ),
        PRODUCT_IMAGE_UPLOAD_FOLDER=os.path.join(
            app.instance_path, "uploads", "products"
        ),
        MAX_CONTENT_LENGTH=6 * 1024 * 1024,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
    )
    if test_config is not None:
        app.config.update(test_config)

    db.init_app(app)

    app.register_blueprint(products_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(business_bp)
    app.register_blueprint(cart_bp)
    app.register_blueprint(delivery_areas_bp)
    app.register_blueprint(orders_bp)
    app.register_blueprint(notifications_bp)

    @app.errorhandler(RequestEntityTooLarge)
    def request_too_large(_error):
        return {"error": "Images must be 5 MB or smaller."}, 413

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    return app
