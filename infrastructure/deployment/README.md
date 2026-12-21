# Deployment — Dev 2 (Kibiru)

Docker Compose on one VPS: Caddy (automatic HTTPS) → Next.js `web` + FastAPI `api`, Celery `worker`,
PostgreSQL 18 and Redis. Postgres/Redis are never exposed publicly. Stack file: `docker-compose.prod.yml`.

## First deploy

**0. DNS:** point an `A` record for your domain at the VPS IP. Caddy needs it to issue the certificate.

**1. VPS: install Docker (Ubuntu/Debian) and open the firewall**
```sh
curl -fsSL https://get.docker.com | sh
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable   # if ufw is used
```

**2. VPS: get the code**
```sh
git clone -b kibiru https://github.com/vouh/Lexscribe.git ~/transcribe_site
cd ~/transcribe_site
cp infrastructure/deployment/env.production.example .env.production
nano .env.production        # set DOMAIN, API_DOMAIN, CORS_ORIGINS, APP_BASE_URL, API_PUBLIC_URL, secrets
```
Generate secrets with `openssl rand -hex 32`.

**3. Local PC: dump the database and copy it up**
```powershell
.\infrastructure\deployment\dump-local-db.ps1          # writes backups\lexscribe.sql
scp backups\lexscribe.sql root@<vps-ip>:~/transcribe_site/backups/
```
(Create the folder first on the VPS: `mkdir -p ~/transcribe_site/backups`.)

**4. VPS: build, restore, start**
```sh
docker compose -f docker-compose.prod.yml --env-file .env.production build
sh infrastructure/deployment/restore-db.sh backups/lexscribe.sql
```
The API runs `alembic upgrade head` on every start, so the restored DB is brought to the latest schema.
If you skip step 3 for a fresh DB, run `docker compose -f docker-compose.prod.yml --env-file .env.production up -d`.

**5. Verify**
```sh
docker compose -f docker-compose.prod.yml ps
curl -fsS https://<domain>/health                       # {"status":"ok"}
docker compose -f docker-compose.prod.yml logs -f api caddy
```

## Redeploy
```sh
cd ~/transcribe_site && git pull
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

## Backup
```sh
docker compose -f docker-compose.prod.yml exec -T db pg_dump -U lexscribe -d lexscribe --no-owner > backups/$(date +%F).sql
```

## Notes
- `ENVIRONMENT` must stay `development` until an identity provider (`AUTH_JWKS_URL`) is configured, because
  local email+password sign-in is disabled in any other environment.
- `API_DOMAIN` is compiled into the frontend (`NEXT_PUBLIC_API_URL`). After changing it, rebuild `web`.
- Demo audio is served from `backend/fixtures/audio` via `/dev/media` until R2 is configured.

To add: R2 bucket config, scheduled DB/R2 backups and restore drills.
