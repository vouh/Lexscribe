"""Engine and session factory. Routers get a session through the get_db dependency."""

from collections.abc import Iterator
from functools import lru_cache

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings


@lru_cache
def get_engine() -> Engine:
    return create_engine(get_settings().database_url, pool_pre_ping=True)


class _LazySession(Session):
    """Binds to the engine on first use, so requests rejected by auth never touch the database."""

    def get_bind(self, *args, **kwargs):
        return self.bind or get_engine()


@lru_cache
def get_sessionmaker() -> sessionmaker[Session]:
    return sessionmaker(class_=_LazySession, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    with get_sessionmaker()() as session:
        yield session
