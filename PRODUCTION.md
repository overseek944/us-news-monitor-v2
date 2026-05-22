# Production deployment

Single-user, always-on local server with PM2 + nginx. No Docker (which would
break the `claude` CLI integration), no cloud, no API keys.

## Prerequisites on your server

```bash
# Node 22+
node --version           # should be v22.x

# Claude Code CLI signed in
claude --version

# PM2 globally
npm install -g pm2

# nginx
sudo apt install nginx   # or `brew install nginx` on mac
```

## One-time setup

```bash
cd /path/to/us-news-monitor-v2
npm install
npm run build            # builds api/dist + web/dist
```

## Run with PM2

```bash
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup              # follow the instructions it prints — makes pm2 boot with system
```

PM2 keeps the API process alive, restarts on crash, and tails logs:

```bash
pm2 logs usnm-api          # follow logs
pm2 status                 # process list
pm2 restart usnm-api       # after config changes
pm2 reload usnm-api        # zero-downtime restart
```

## Serve the frontend with nginx

Edit `nginx.conf` in this repo — set `root` to the absolute path of
`web/dist` and pick a `server_name`/port. Then:

```bash
sudo cp nginx.conf /etc/nginx/conf.d/us-news-monitor.conf
sudo nginx -t            # test config
sudo systemctl reload nginx
```

Open <http://your-server:8080>.

## TLS (optional but recommended if exposed beyond LAN)

Use Cloudflare Tunnel for the simplest path — no port forwarding, no
public IP, TLS terminated at Cloudflare:

```bash
brew install cloudflared
cloudflared tunnel login
cloudflared tunnel create us-news-monitor
cloudflared tunnel route dns us-news-monitor news.yourdomain.com
cloudflared tunnel run --url http://localhost:8080 us-news-monitor
```

Add Cloudflare Access in the dashboard to gate by email/SSO for free.

## Backups

The entire app state is in one file: `data/monitor.db`. Back it up nightly:

```bash
crontab -e
# Add:
0 3 * * * sqlite3 /path/to/us-news-monitor-v2/data/monitor.db ".backup /path/to/backups/monitor-$(date +\%F).db"
```

SQLite WAL mode is on, so `.backup` is safe even while the API is writing.

## Updating

```bash
cd /path/to/us-news-monitor-v2
git pull                       # if you've git-tracked it
npm install                    # if package.json changed
npm run build
pm2 reload usnm-api
sudo systemctl reload nginx    # only if web/dist changed materially
```
