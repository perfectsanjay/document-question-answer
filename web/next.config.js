/** Same-origin proxy to the Express API, so the session cookie is first-party and no CORS is needed. */
module.exports = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${process.env.API_URL ?? "http://localhost:4000"}/api/:path*` }];
  },
};
