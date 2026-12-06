/**
 * Storybook 10 sends `frame-ancestors` loopback only; Granule (app.wrenautomation.com/granule)
 * frames this Storybook as its live preview, so the portal joins the list. Runs after
 * Storybook's own header middleware: setHeader replaces its value.
 */
const FRAME_ANCESTORS = [
  "'self'",
  "http://localhost:*",
  "http://127.0.0.1:*",
  "https://app.wrenautomation.com",
].join(" ");

export default function middleware(app) {
  app.use((_req, res, next) => {
    res.setHeader("Content-Security-Policy", `frame-ancestors ${FRAME_ANCESTORS}`);
    next();
  });
}
