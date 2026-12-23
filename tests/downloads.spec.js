import { test, expect } from "@playwright/test";

function record(url, status, headers, body = "") {
  const response = `HTTP/1.1 ${status}\r\n${headers}\r\n\r\n${body}`;
  return [
    "WARC/1.0",
    "WARC-Type: response",
    `WARC-Target-URI: ${url}`,
    "WARC-Date: 2026-08-27T11:38:30Z",
    "Content-Type: application/http; msgtype=response",
    `Content-Length: ${new TextEncoder().encode(response).length}`,
    "",
    response,
    "",
    "",
  ].join("\r\n");
}

for (const [parameters, filename] of [
  ['filename="book.epub"', "book.epub"],
  ["filename=book.epub; filename*=UTF-8''caf%C3%A9.epub", "café.epub"],
]) {
  test(`a redirected EPUB download keeps ${parameters}`, async ({ page }) => {
    const index = "https://example.org/";
    const epub = `${index}book.epub`;
    const asset =
      "https://cdn.example.org/8cbb39c2-419e-4307-903c-7478ba1ef3c6";
    const disposition = `attachment; ${parameters}`;
    const warc = [
      record(
        index,
        "200 OK",
        'Content-Type: text/html\r\nContent-Disposition: attachment; filename="index.html"',
        `<a href="${epub}">EPUB 3.0</a>`,
      ),
      record(epub, "302 Found", `Location: ${asset}`),
      record(
        asset,
        "200 OK",
        `Content-Type: application/octet-stream\r\nContent-Disposition: ${disposition}`,
        "PK\x03\x04",
      ),
    ];

    await page.goto(`http://localhost:9990/?embed=replay#url=${index}`);
    await page.locator("wr-chooser").evaluate((chooser, records) => {
      chooser.droppedFile = new File(records, "downloads.warc");
    }, warc);

    const iframe = page.locator("wr-coll-replay iframe");
    const link = iframe.contentFrame().getByRole("link", { name: "EPUB 3.0" });
    await expect(link).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      link.click(),
    ]);
    expect(download.suggestedFilename()).toBe(filename);

    const replayUrl = await iframe.getAttribute("src");
    const downloadUrl = replayUrl.replace(/mp_\/.*$/, `dl_/${asset}`);
    const directDisposition = await page.evaluate(async (url) => {
      const response = await fetch(url);
      return response.headers.get("Content-Disposition");
    }, downloadUrl);
    expect(directDisposition).toBe(disposition);
  });
}
