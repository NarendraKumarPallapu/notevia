function cleanHtml(html: string) {
  return html.replace(/<(script|style|noscript|svg|nav|footer|header)[^>]*>[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, " ").trim();
}
export async function POST(request: Request) {
  try {
    const body = await request.json() as { url?: string }; if (!body.url) return Response.json({ error: "Paste a website link first." }, { status: 400 });
    const url = new URL(body.url); if (!["http:", "https:"].includes(url.protocol)) return Response.json({ error: "Use a public http or https link." }, { status: 400 });
    if (["localhost","127.0.0.1","0.0.0.0","::1"].includes(url.hostname) || /^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(url.hostname)) return Response.json({ error: "Private network links are not supported." }, { status: 400 });
    const response = await fetch(url, { headers: { "User-Agent": "Notevia local learning companion" }, redirect: "follow" }); if (!response.ok) throw new Error("The website did not allow this page to be read.");
    const html = await response.text(); const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i); const title = cleanHtml(titleMatch?.[1] || "Untitled website").slice(0,120); const content = cleanHtml(html).slice(0,18000);
    if (content.length < 80) throw new Error("There was not enough readable text on this page."); return Response.json({ title, content });
  } catch (error) { return Response.json({ error: error instanceof Error ? error.message : "This page could not be read." }, { status: 422 }); }
}
