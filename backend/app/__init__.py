"""Flask application factory."""

from flask import Flask

from . import db
from .routes.auth import bp as auth_bp
from .routes.cart import bp as cart_bp
from .routes.orders import bp as orders_bp
from .routes.products import bp as products_bp


def create_app(test_config=None):
    app = Flask(__name__, instance_relative_config=True)
    app.config.from_mapping(
        SECRET_KEY="dev-only-change-me",
        DATABASE=app.instance_path + "/komrerk.sqlite3",
    )
    if test_config is not None:
        app.config.update(test_config)

    db.init_app(app)

    app.register_blueprint(products_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(cart_bp)
    app.register_blueprint(orders_bp)

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    return app
