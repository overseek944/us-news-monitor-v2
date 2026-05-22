/**
 * PM2 ecosystem for production-style local deployment.
 *
 *   pm2 start ecosystem.config.cjs
 *   pm2 status
 *   pm2 logs
 *   pm2 save
 *   pm2 startup            # makes pm2 restart at boot
 *
 * Builds first:
 *   npm run build
 *
 * After build, `web/dist` is a static bundle served by nginx (see nginx.conf).
 * The API process loads compiled JS from api/dist.
 */
module.exports = {
  apps: [
    {
      name: "usnm-api",
      cwd: "./api",
      script: "./dist/index.js",
      interpreter: "node",
      env: {
        NODE_ENV: "production",
        PORT: "3001",
        POLL_INTERVAL_SECONDS: "300",
      },
      time: true,
      max_memory_restart: "512M",
      restart_delay: 4000,
    },
  ],
};
