import http from "node:http";

const PORT = Number(process.env.FIXTURE_PORT ?? 4100);
let competitorVersion: "1" | "1b" | "2" = "1";
let monitorOutage = false;

export function startFixtureServer(): Promise<http.Server> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);

      if (url.pathname === "/robots.txt") {
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.end("User-agent: *\nAllow: /competitor\nDisallow: /private-disallowed\n");
        return;
      }

      // Control endpoints for E2E verification
      if (url.pathname === "/control/competitor") {
        const v = url.searchParams.get("v");
        if (v === "1" || v === "1b" || v === "2") competitorVersion = v;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ competitorVersion }));
        return;
      }

      if (url.pathname === "/control/outage") {
        monitorOutage = url.searchParams.get("down") === "1";
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ monitorOutage }));
        return;
      }

      if (url.pathname === "/monitor-target") {
        if (monitorOutage) {
          res.writeHead(500, { "Content-Type": "text/plain" });
          res.end("Simulated 500 Internal Server Error");
        } else {
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end(
            `<!DOCTYPE html><html lang="en"><head><title>Healthy Monitor Target</title></head><body><h1>Service Operational</h1><p>Updated 2 seconds ago</p></body></html>`
          );
        }
        return;
      }

      if (url.pathname === "/site-a/slow-hang") {
        // Deliberately stalls to verify worker execution timeout enforcement
        setTimeout(() => {
          if (!res.writableEnded) {
            res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
            res.end("<html><body>Too slow</body></html>");
          }
        }, 35_000);
        return;
      }

      // Site A: Defective controlled website
      if (url.pathname === "/site-a" || url.pathname === "/site-a/") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(`<!DOCTYPE html>
<html>
<head>
  <title>SiteA Fixture App</title>
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    body { font-family: sans-serif; margin: 0; padding: 20px; background: #ffffff; color: #0f172a; }
    .low-contrast { color: #d4d4d4; background: #ffffff; }
    .overflow-box { width: 920px; background: #f1f5f9; padding: 12px; }
  </style>
</head>
<body>
  <header>
    <nav>
      <a href="/site-a/pricing">Pricing</a>
      <a href="/site-a/redir-1">Redirect Chain</a>
      <a href="/site-a/does-not-exist">Broken Docs Link</a>
      <a href="#" role="button">Dead Button</a>
    </nav>
  </header>
  <main>
    <h1>SiteA Fixture Home</h1>
    <h3>Skipped Heading Level</h3>
    <p class="low-contrast">Low contrast accessibility warning text</p>
    <img src="/site-a/missing-hero.png" />
    <form>
      <input type="text" name="newsletter_unlabeled" placeholder="Unlabeled input" />
    </form>
    <div class="overflow-box">Wide element triggering 390px mobile horizontal overflow</div>
  </main>
  <script>
    setTimeout(function () {
      fetch('/site-a/api/fail').catch(function () {});
      throw new Error('Deliberate Fixture JS Exception');
    }, 50);
  </script>
</body>
</html>`);
        return;
      }

      if (url.pathname === "/site-a/api/fail") {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Deliberate fixture API 500" }));
        return;
      }

      if (url.pathname === "/site-a/redir-1") {
        res.writeHead(302, { Location: "/site-a/redir-2" });
        res.end();
        return;
      }

      if (url.pathname === "/site-a/redir-2") {
        res.writeHead(302, { Location: "/site-a/pricing" });
        res.end();
        return;
      }

      if (url.pathname === "/site-a/pricing") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(`<!DOCTYPE html>
<html lang="en">
<head><title>SiteA Pricing</title><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
<body>
  <h1>Pricing Plans</h1>
  <div>
    <h2>Starter - $19/mo</h2>
    <a href="/site-a/signup">Sign Up</a>
  </div>
</body>
</html>`);
        return;
      }

      if (url.pathname === "/site-a/signup") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(`<!DOCTYPE html>
<html lang="en">
<head><title>SiteA Sign Up</title><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
<body>
  <h1>Create Account</h1>
  <form id="reg-form" novalidate>
    <label for="email">Work Email</label>
    <input id="email" type="email" name="email" required />
    <button type="submit">Register</button>
    <p id="msg"></p>
  </form>
  <script>
    document.getElementById('reg-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var val = document.getElementById('email').value;
      if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(val)) {
        document.getElementById('msg').textContent = 'Please enter a valid email address';
        return;
      }
      document.getElementById('msg').textContent = 'Registered successfully';
    });
  </script>
</body>
</html>`);
        return;
      }

      // Site B: Competitor snapshots v1 / v1b (noise only) / v2 (meaningful business changes)
      if (url.pathname === "/competitor") {
        const v = (url.searchParams.get("v") as "1" | "1b" | "2" | null) ?? competitorVersion;
        if (v === "1" || v === "1b") {
          const ts = v === "1" ? "2026-12-21T10:00:00Z" : "2026-12-21T10:15:00Z";
          const ago = v === "1" ? "Updated 3 seconds ago" : "Updated 9 minutes ago";
          const ad = v === "1" ? "Sponsored: Promo A" : "Advertisement: Promo B";
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end(`<!DOCTYPE html>
<html lang="en">
<head>
  <title>RivalCloud — Automated QA Platform</title>
  <meta name="description" content="Fast cloud QA for teams." />
</head>
<body>
  <header>
    <nav>
      <a href="/features">Features</a>
      <a href="/pricing">Pricing</a>
      <a href="/docs">Docs</a>
    </nav>
  </header>
  <main>
    <h1>Automated testing for web apps</h1>
    <section class="plan">
      <h3>Pro</h3>
      <p>$79/mo for 5 team seats</p>
    </section>
    <p>${ago}</p>
    <p>${ts}</p>
    <p>${ad}</p>
  </main>
  <script src="https://js.stripe.com/v3/"></script>
</body>
</html>`);
          return;
        }

        // Version 2: Real pricing, feature, nav, announcement & title changes
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(`<!DOCTYPE html>
<html lang="en">
<head>
  <title>RivalCloud — AI Quality Copilot</title>
  <meta name="description" content="Enterprise AI testing and observability." />
</head>
<body>
  <div class="announcement">Introducing RivalCloud Enterprise AI Copilot</div>
  <header>
    <nav>
      <a href="/features">Features</a>
      <a href="/pricing">Pricing</a>
      <a href="/docs">Docs</a>
      <a href="/changelog">Changelog</a>
    </nav>
  </header>
  <main>
    <h1>AI-powered quality copilot for engineering teams</h1>
    <section class="plan">
      <h3>Pro</h3>
      <p>$99/mo with AI Workflow Credits</p>
    </section>
    <section>
      <h2>Enterprise AI Copilot</h2>
      <p>Automated failure triage and multi-region browser grids.</p>
    </section>
  </main>
  <script src="https://js.stripe.com/v3/"></script>
</body>
</html>`);
        return;
      }

      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not Found");
    });

    server.listen(PORT, "127.0.0.1", () => {
      console.log(`[fixture-server] Listening on http://127.0.0.1:${PORT}`);
      resolve(server);
    });
  });
}

if (require.main === module) {
  void startFixtureServer();
}
