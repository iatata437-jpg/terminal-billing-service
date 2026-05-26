module.exports = {
  apps: [
    {
      name: "terminal-billing-service",
      script: "server.js",
      env: {
        NODE_ENV: "production",
        PORT: process.env.PORT || 3000
      }
    }
  ]
};
