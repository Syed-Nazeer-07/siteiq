import type { QuickCheckResult } from "@/lib/quick-check";

/** A recorded free check of a real page, shown before the visitor runs one. */
export const EXAMPLE_RESULT: QuickCheckResult = {
  url: "https://actionbridge-sigma.vercel.app/",
  status: 200,
  ms: 58,
  score: 100,
  items: [
    {"id":"status","group":"Availability","status":"pass","title":"The page loads","detail":"Answered with HTTP 200."},
    {"id":"speed","group":"Availability","status":"pass","title":"Responds quickly","detail":"The first response took 58 ms."},
    {"id":"title","group":"Search and sharing","status":"pass","title":"Has a page title","detail":"\"ActionBridge: one MCP endpoint, with your approval built in\""},
    {"id":"description","group":"Search and sharing","status":"pass","title":"Has a meta description","detail":"\"Connect your apps once, give Claude Code, Cursor or VS Code a single scoped MCP endpoint, and approve writes before they\""},
    {"id":"social","group":"Search and sharing","status":"pass","title":"Has a link preview image","detail":"Shared links will show a picture."},
    {"id":"viewport","group":"Accessibility","status":"pass","title":"Set up for phones","detail":"A viewport tag is present."},
    {"id":"lang","group":"Accessibility","status":"pass","title":"Page language is declared","detail":"Declared as \"en\"."},
    {"id":"alt","group":"Accessibility","status":"pass","title":"Images have alt text","detail":"Checked 0 image tags."},
    {"id":"heading","group":"Accessibility","status":"pass","title":"Has one main heading","detail":"Screen readers use the <h1> to identify the page."},
    {"id":"https","group":"Security","status":"pass","title":"Served over HTTPS","detail":"The connection is encrypted."},
    {"id":"hsts","group":"Security","status":"pass","title":"Browsers are told to stay on HTTPS","detail":"HSTS is set."},
    {"id":"csp","group":"Security","status":"pass","title":"Has a content security policy","detail":"A Content-Security-Policy header is set."},
    {"id":"framing","group":"Security","status":"pass","title":"Protected against being framed","detail":"Framing is restricted."},
    {"id":"links","group":"Links","status":"pass","title":"Sampled links all work","detail":"Opened 2 links on your own site."},
  ],
};
