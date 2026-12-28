import { describe, expect, it } from "vitest";
import { nameFromAddress, nameFromHtml } from "@/lib/site-name";

describe("naming a website", () => {
  it("prefers the name the page gives itself", () => {
    expect(nameFromHtml(`<title>Pricing | Acme</title><meta property="og:site_name" content="Acme Cloud">`)).toBe("Acme Cloud");
  });

  it("takes the first meaningful part of the title", () => {
    expect(nameFromHtml("<title>ActionBridge — Turn support into action</title>")).toBe("ActionBridge");
    expect(nameFromHtml("<title>Home | Tom &amp; Jerry</title>")).toBe("Tom & Jerry");
    expect(nameFromHtml("<title>Self-serve billing</title>")).toBe("Self-serve billing");
    expect(nameFromHtml("<p>No title here</p>")).toBeNull();
  });

  it("falls back to the address", () => {
    expect(nameFromAddress("https://www.example.com/a")).toBe("Example");
    expect(nameFromAddress("https://shop.acme.co.uk")).toBe("Acme");
    expect(nameFromAddress("https://actionbridge-sigma.vercel.app/")).toBe("Actionbridge sigma");
    expect(nameFromAddress("http://127.0.0.1:4100/")).toBe("127.0.0.1");
  });
});
