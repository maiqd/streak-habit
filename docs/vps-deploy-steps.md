# VPS deploy steps (API)

What **you** do to put the Streak API on the VPS. Do not paste sudo passwords in chat.

Live UI stays on GitHub Pages at `https://habit.datmai.net`. The API hostname is **`api.habit.datmai.net`**. The PWA still stores habits in the browser.

Old **habitkit** on the VPS is unused. Public Pages does not depend on it.

Checked on 2026-12-20 after Deploy run [50633114914](https://github.com/maiqd/streak-habit/actions/runs/50633114914): `https://api.habit.datmai.net/healthz` and `/readyz` both returned `ok`.

---

## Current state (2026-12-20)

| Item | Reality |
|---|---|
| Public UI | `https://habit.datmai.net` still serves GitHub Pages. |
| API | `https://api.habit.datmai.net/healthz` and `/readyz` return `ok` through Caddy. |
| Image | GHCR has `494929304d21` and `latest` from that Deploy run. |
| First Deploy job | **Build & push** succeeded. **Deploy to VPS** started `streak-api`, then failed the old 5s health grep. The API stayed up. |
| `deploy.yml` | Push to `master` when `src/api/**`, `Dockerfile`, `.dockerignore`, or `deploy.yml` change. `workflow_dispatch` still works. Image build can run immediately; the VPS job waits on the `production` Environment. Expects `/opt/streak`, `.env` with `IMAGE_TAG`, compose pull/up `--wait`. Docs-only and web-only pushes skip API deploy. Pages stays automatic. |

The first-boot runbook below is still the rebuild path if the VPS needs to be set up again.

---

## First-boot runbook

Do these on the VPS over SSH. Type the sudo password there.

### 1. Snapshot, then optionally back up the old DB

```bash
docker ps -a
docker inspect caddy --format 'restart={{.HostConfig.RestartPolicy.Name}} nets={{json .NetworkSettings.Networks}} mounts={{json .Mounts}}'
docker inspect habitkit --format 'ports={{json .HostConfig.PortBindings}} mounts={{json .Mounts}}' 2>/dev/null || true
docker exec caddy cat /etc/caddy/Caddyfile
ls -la /home/ubuntu/data/habitkit /tmp/Caddyfile /etc/caddy /opt/streak /opt/proxy 2>/dev/null
```

If you might want the old habitkit data later:

```bash
mkdir -p /home/ubuntu/bak
cp -a /home/ubuntu/data/habitkit/app.db /home/ubuntu/bak/habitkit-app.db.$(date +%F)
# if WAL files exist:
cp -a /home/ubuntu/data/habitkit/app.db-* /home/ubuntu/bak/ 2>/dev/null || true
```

Skip the copy if you do not need that database. Streak uses a new volume at `/app/data/streak.db`. It does not import habitkit.

### 2. Stop and remove habitkit; free host port 8080

Skip this step if `habitkit` is already gone and `ss` shows no host `:8080`.

```bash
docker update --restart unless-stopped caddy
docker stop habitkit
docker rm habitkit
docker ps -a
sudo ss -lntp | grep -E ':80|:443|:8080' || true
```

Expect 8080 gone from `ss`. 80 and 443 stay on Caddy.

Optional cleanup after you are sure you do not need the old image/network:

```bash
docker rmi datnet-habitkit:latest
# leave habitkit-net until Caddy is recreated; then:
# docker network rm habitkit-net
```

Do not delete `/home/ubuntu/data/habitkit` until the backup (if any) is copied off the box or you have decided to discard it.

Public `https://habit.datmai.net` stays on GitHub Pages the whole time.

### 3. Persist Caddy and point it at Streak only

```bash
mkdir -p /home/ubuntu/bak
docker exec caddy cat /etc/caddy/Caddyfile > /home/ubuntu/bak/Caddyfile.$(date +%F-%H%M)
sudo mkdir -p /etc/caddy /opt/proxy
```

Write a new `/etc/caddy/Caddyfile` (and copy it to `/opt/proxy/Caddyfile`). Drop the habitkit site. Example:

```caddy
api.habit.datmai.net {
    reverse_proxy streak-api:8080
}

:80, :443 {
    respond "Not found" 404
}
```

Do not put `habit.datmai.net` on this Caddy. That name belongs to GitHub Pages.

Do not paste repo `docs/Caddyfile` unchanged. That example still maps `habit.datmai.net` → `streak-api`.

```bash
docker network create web
```

If `web` already exists, skip `network create`.

Recreate `caddy` only if the live container still uses a `/tmp` mount or `Restart=no`:

- name: `caddy`
- image: current Caddy (inspect said 2.11.4)
- ports: `80:80` and `443:443`
- restart: `unless-stopped`
- mount: `/etc/caddy/Caddyfile:/etc/caddy/Caddyfile:ro`
- reuse the **same cert volumes** from `docker inspect caddy` (`/data`, `/config`)
- network: `web`

```bash
docker stop caddy
docker rename caddy caddy-old
docker run -d --name caddy --restart unless-stopped \
  -p 80:80 -p 443:443 \
  -v /etc/caddy/Caddyfile:/etc/caddy/Caddyfile:ro \
  -v <caddy_data_volume>:/data \
  -v <caddy_config_volume>:/config \
  --network web \
  caddy:2.11.4
```

Fill in the real volume names from inspect.

Verify:

```bash
curl -sSI https://habit.datmai.net | head          # still GitHub.com
curl -sS https://api.habit.datmai.net/healthz; echo
docker rm caddy-old                                 # only after Caddy is healthy
docker network rm habitkit-net 2>/dev/null || true
```

If recreate fails: `docker stop caddy; docker rename caddy caddy-bad; docker rename caddy-old caddy; docker start caddy`.

Reload later:

```bash
docker exec caddy caddy reload --config /etc/caddy/Caddyfile
```

### 4. Create `/opt/streak` (compose, volume, `.env`)

Streak listens on 8080 **inside** the container. Do not publish 8080 on the host.

```bash
sudo mkdir -p /opt/streak
sudo chown "$USER":"$USER" /opt/streak
cd /opt/streak
```

`/opt/streak/docker-compose.yml`:

```yaml
services:
  streak-api:
    image: ghcr.io/maiqd/streak-habit:${IMAGE_TAG:-latest}
    container_name: streak-api
    restart: unless-stopped
    env_file:
      - .env
    volumes:
      - streak_data:/app/data
      - streak_dp_keys:/app/dp-keys
    networks:
      - web
      - internal
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8080/healthz"]
      interval: 30s
      timeout: 5s
      retries: 3
    mem_limit: 512m

networks:
  web:
    external: true
  internal:
    driver: bridge

volumes:
  streak_data:
  streak_dp_keys:
```

`/opt/streak/.env`:

```bash
cat > /opt/streak/.env <<'EOF'
IMAGE_TAG=latest
ASPNETCORE_ENVIRONMENT=Production
ConnectionStrings__Default=Data Source=/app/data/streak.db
EOF
chmod 600 /opt/streak/.env
```

### 5. GitHub secrets, Environment approval, then run Deploy

| Secret | Value |
|---|---|
| `VPS_HOST` | `140.245.106.224` |
| `VPS_USER` | `ubuntu` (confirm) |
| `VPS_SSH_KEY` | private deploy key; public half on the VPS |

```bash
ssh-keygen -t ed25519 -f ~/.ssh/streak-deploy -C "streak-habit-deploy" -N ""
ssh-copy-id -i ~/.ssh/streak-deploy.pub ubuntu@140.245.106.224
```

The VPS job uses GitHub Environment `production`. YAML can name the Environment; it cannot add required reviewers. Configure that in repo Settings, or API deploys will SSH to the VPS with no approval:

1. Open `https://github.com/maiqd/streak-habit/settings/environments`
2. If `production` is missing, click **New environment**, name it `production`, then **Configure environment**
3. Open `production`
4. Enable **Required reviewers**
5. Add yourself (`maiqd`)
6. Leave **Prevent self-review** off if you need to approve your own merge or manual **Deploy** run
7. Click **Save protection rules**
8. Optional: **Deployment branches** → **Selected branches** → `master`

Do not put the Pages workflow on this Environment. Pages stays automatic and uses `github-pages`.

GitHub → Actions → **Deploy** → Run workflow → `master` when you need a manual run.

On `master`, Deploy also starts automatically when `src/api/**`, `Dockerfile`, `.dockerignore`, or `.github/workflows/deploy.yml` change. **Build & push image** can finish first. **Deploy to VPS** then waits for a `production` approval. Docs-only pushes do not deploy the API. Pages deploys only for `src/web/**` or `.github/workflows/pages.yml`.

The SSH half needs `/opt/streak` to exist. After this workflow change, Deploy:

1. Sets `IMAGE_TAG` to the new SHA.
2. Runs `docker compose pull`.
3. Runs `docker compose up -d --remove-orphans --wait --wait-timeout 90`.
4. Confirms `streak-api` health is `healthy`.
5. On failure, prints `compose ps` and recent logs.

A 5-second sleep is too short: the Compose healthcheck interval is 30s. Run [50633114914](https://github.com/maiqd/streak-habit/actions/runs/50633114914) failed that old check even though the API later became healthy.

### 6. Check health

```bash
cd /opt/streak
docker compose ps
docker compose exec streak-api curl -fsS http://localhost:8080/healthz; echo
docker compose exec streak-api curl -fsS http://localhost:8080/readyz; echo
sudo ss -lntp | grep 8080 || echo '8080 not published (good)'
```

From your laptop:

```bash
curl -sS https://api.habit.datmai.net/healthz; echo
curl -sS https://api.habit.datmai.net/readyz; echo
curl -sSI https://habit.datmai.net | head
```

Expect both API paths to return `ok`. Pages stays on GitHub.

Local smoke without GHCR: `-p 127.0.0.1:18080:8080` if you must publish a test port.

Leave firecrawl running.

---

## Turn on daily reminders

Reminders need a key pair that identifies Streak to Apple, Google and the other push services. Without it the API runs normally and reminders stay off. On the VPS, this creates the pair and adds it to `.env` without showing the private key:

```bash
cd /opt/streak
grep -c '^Vapid__PublicKey=..*' .env   # must print 0; otherwise the keys are already there, so stop
umask 077
openssl ecparam -name prime256v1 -genkey -noout -out vapid.pem
b64url() { base64 -w0 | tr '+/' '-_' | tr -d '='; }
{
  echo
  echo "Vapid__PublicKey=$(openssl ec -in vapid.pem -pubout -outform DER 2>/dev/null | tail -c 65 | b64url)"
  echo "Vapid__PrivateKey=$(openssl ec -in vapid.pem -outform DER 2>/dev/null | tail -c +8 | head -c 32 | b64url)"
  echo "Vapid__Subject=https://habit.datmai.net"
} >> .env
rm vapid.pem
docker compose up -d --wait
docker compose logs streak-api | grep "Reminders are off"   # prints nothing when the keys work
```

You can do this before or after deploying the version with reminders. Keep the pair: with a new one, every device has to subscribe again. `.env` is the only copy, so save it somewhere safe.

## What `deploy.yml` still needs from you

The workflow SSHs in and runs `cd /opt/streak`, edits `IMAGE_TAG` in `.env`, then `docker compose pull` and `up --wait`. Create `/opt/streak` first. Manual **Deploy** still works. Auto deploy on `master` uses the API path filter above. The VPS job still needs a `production` Environment approval after you configure required reviewers.

---

## Optional later

| Follow-up | Why wait |
|---|---|
| Path-filter CI | CI still runs on every PR and non-`master` push. |
| Litestream | Before real synced user data lives on `streak_data`. |
| ADR-0013 hostname in git | Docs still say `api.datmai.net`. |
| Auth / CORS / sync | UI does not call the API yet. |
| Delete habitkit data dir | After you no longer want `/home/ubuntu/bak/habitkit-app.db.*` or the original files. |

When `https://api.habit.datmai.net/healthz` and `/readyz` both return `ok`, this ops slice is deployed.
