"""Seed demo products and accounts once the application models are defined."""

from app import create_app

app = create_app()

if __name__ == "__main__":
    with app.app_context():
        # TODO: Add sample beverages and demo customer/admin accounts.
        print("Seed data has not been configured yet.")
