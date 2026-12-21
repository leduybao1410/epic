import { describe, expect, it } from "vitest";
import { NEWS_TABLE_WRAP_CLASS, wrapNewsTables } from "../news-tables";

describe("wrapNewsTables", () => {
  it("wraps each journal table in a labelled keyboard-scrollable region without changing the table markup", () => {
    const table = '<table>\n<thead><tr><th>Stage</th><th>Goal</th></tr></thead>\n<tbody><tr><td>Sample</td><td>Profile</td></tr></tbody>\n</table>';
    const html = `<p>Intro</p>\n${table}\n<p>After</p>`;
    const wrapped = wrapNewsTables(html, "Article table — scroll horizontally to see more");
    expect(wrapped).toContain(
      `<div class="${NEWS_TABLE_WRAP_CLASS}" role="region" aria-label="Article table — scroll horizontally to see more" tabindex="0">${table}</div>`,
    );
    expect(wrapped.match(/<table\b/g)).toHaveLength(1);
    expect(wrapped).toContain("<p>Intro</p>");
    expect(wrapped).toContain("<p>After</p>");
  });

  it("wraps multiple tables and preserves attributes and cell content", () => {
    const html = '<table class="wp-block-table"><tbody><tr><td>A &amp; B</td></tr></tbody></table><table id="second"><tbody><tr><td>2</td></tr></tbody></table>';
    const wrapped = wrapNewsTables(html, "Bảng trong bài viết");
    expect(wrapped.match(/role="region"/g)).toHaveLength(2);
    expect(wrapped).toContain('<table class="wp-block-table">');
    expect(wrapped).toContain('<table id="second">');
    expect(wrapped).toContain("A &amp; B");
  });

  it("escapes the accessible label and leaves table-free content untouched", () => {
    expect(wrapNewsTables("<p>No table</p>", "Table")).toBe("<p>No table</p>");
    const wrapped = wrapNewsTables("<table><tbody><tr><td>1</td></tr></tbody></table>", 'Bảng "bài" & <viết>');
    expect(wrapped).toContain('aria-label="Bảng &quot;bài&quot; &amp; &lt;viết&gt;"');
  });
});
