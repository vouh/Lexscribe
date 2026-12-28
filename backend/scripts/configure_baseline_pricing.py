"""Use the documented USD 1.50 baseline locally when no admin rate has been saved."""

import argparse
import json
import sys
import uuid
from decimal import Decimal
from pathlib import Path


def main():
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from sqlalchemy.engine import make_url

    from app.core.config import get_settings
    from app.models import User
    from app.models.enums import ADMIN_ROLES, UserStatus
    from app.repositories.session import get_sessionmaker
    from app.services import commercial_settings

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--actor-id", type=uuid.UUID)
    args = parser.parse_args()
    settings = get_settings()
    url = make_url(settings.database_url)
    if settings.environment != "development" or url.host not in {"localhost", "127.0.0.1", "::1"}:
        parser.error("This setup script is restricted to the local development database")
    with get_sessionmaker()() as db:
        current = commercial_settings.client_audio_minute_rate(db)
        changed = False
        if args.apply and current is None:
            actor = db.get(User, args.actor_id) if args.actor_id else None
            if actor is None or actor.role not in ADMIN_ROLES or actor.status != UserStatus.ACTIVE:
                parser.error("An active administrator --actor-id is required to save the rate")
            commercial_settings.set_client_audio_minute_rate(db, admin=actor, rate=Decimal("1.50"))
            changed = True
        print(json.dumps({"changed": changed, "pricing": commercial_settings.public_pricing(db)}, indent=2))


if __name__ == "__main__":
    main()
