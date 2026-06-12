module.exports = {
  apps: [
    {
      name: "terminal-billing-service",
      cwd: __dirname,
      script: "server.js",
      env: {
        NODE_ENV: "production",
        PORT: process.env.PORT || 3000,
        DATA_DIR: process.env.DATA_DIR || "/home/dan/terminal-billing-service/shared/data"
      }
    }
  ]
};
