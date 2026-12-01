# Alembic migrations — Dev 2 (Kibiru) only

Initialise with `alembic init` config pointing at `app.models.base.Base.metadata`, then:

    alembic revision --autogenerate -m "baseline"
    alembic upgrade head

Dev 1 only runs `alembic upgrade head` after pulling main.
