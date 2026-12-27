"""Preview or publish the reviewed text resources to the local development database."""

import argparse
import json
import sys
import uuid
from pathlib import Path


def main():
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from sqlalchemy.engine import make_url

    from app.core.config import get_settings
    from app.models import User
    from app.repositories.session import get_sessionmaker
    from app.services.resource_pack import import_pack

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Publish missing text notes; default is preview")
    parser.add_argument("--actor-id", type=uuid.UUID, help="Active administrator to attribute publication to")
    args = parser.parse_args()
    settings = get_settings()
    database = make_url(settings.database_url)
    if settings.environment != "development" or database.host not in {"localhost", "127.0.0.1", "::1"}:
        parser.error("This importer is restricted to the local development database")
    if args.apply and args.actor_id is None:
        parser.error("--actor-id is required when publishing")
    with get_sessionmaker()() as db:
        actor = db.get(User, args.actor_id) if args.actor_id else None
        result = import_pack(db, actor, apply=args.apply)
        if args.apply:
            db.commit()
        print(json.dumps({"mode": "published" if args.apply else "preview", **result}, indent=2))


if __name__ == "__main__":
    main()
