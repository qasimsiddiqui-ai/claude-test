import { describe, expect, it } from "vitest";
import { sanitizeCss, sanitizeSvg } from "./svg";

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const XL = 'xmlns:xlink="http://www.w3.org/1999/xlink"';
const wrap = (body: string, attrs = 'viewBox="0 0 100 100"') => `<svg ${NS} ${XL} ${attrs}>${body}</svg>`;

/** Nothing in the output can run, fetch or embed: checked on the text, whatever the parser did. */
function assertInert(svg: string) {
  const s = svg.replace(/xmlns(:xlink)?="http:\/\/www\.w3\.org\/(2000\/svg|1999\/xlink)"/g, "");
  const lower = s.toLowerCase();
  for (const bad of ["<script", "<foreignobject", "<iframe", "<object", "<embed", "<animate", "<set", "<handler", "<listener", "<feimage", "<a ", "<a>", "javascript:", "vbscript:", "@import", "<!doctype", "<!entity", "<?xml-stylesheet", "data:text", "data:image/svg"]) {
    expect(lower, `output contains ${bad}`).not.toContain(bad);
  }
  expect(lower).not.toMatch(/\son[a-z]+\s*=/);
  expect(lower).not.toMatch(/(https?:)?\/\/[a-z0-9]/);
  for (const m of lower.matchAll(/url\(([^)]*)\)/g)) expect(m[1]).toMatch(/^['"]?#/);
  // The output is itself a clean SVG: sanitising it again changes nothing.
  const again = sanitizeSvg(svg);
  expect(again.ok).toBe(true);
  expect(again.svg).toBe(svg);
}

/** Hostile inputs that must come out inert (or be refused). */
const HOSTILE: [string, string][] = [
  ["script element", wrap('<script>alert(1)</script><rect width="10" height="10"/>')],
  ["script with CDATA", wrap("<script><![CDATA[ alert(document.cookie) ]]></script><circle r='4'/>")],
  ["script in a nested svg", wrap('<svg><g><script type="text/javascript">alert(1)</script></g></svg>')],
  ["script with xlink:href", wrap('<script xlink:href="https://evil.example/x.js"/>')],
  ["onload on the root", `<svg ${NS} onload="alert(1)" viewBox="0 0 1 1"><rect/></svg>`],
  ["ONLOAD upper case", `<svg ${NS} ONLOAD="alert(1)"><rect/></svg>`],
  ["event handlers everywhere", wrap('<rect onclick="x()" onmouseover="y()" width="1" height="1"/><g onfocusin="z()"><path d="M0 0" onbegin="a()"/></g>')],
  ["foreignObject with HTML", wrap('<foreignObject width="100" height="100"><div xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="alert(1)"/></div></foreignObject>')],
  ["iframe, object, embed", wrap('<iframe src="https://evil.example"/><object data="https://evil.example/x.swf"/><embed src="https://evil.example"/>')],
  ["javascript link", wrap('<a href="javascript:alert(1)"><text x="0" y="10">click</text></a>')],
  ["xlink javascript link, mixed case and spaces", wrap('<a xlink:href=" JaVaScRiPt:alert(1)"><rect width="5" height="5"/></a>')],
  ["entity-encoded javascript", wrap('<a href="&#106;avascript&#58;alert(1)"><rect/></a><use href="&#x6a;avascript:alert(1)"/>')],
  ["tab inside javascript:", wrap('<use href="java&#9;script:alert(1)"/>')],
  ["animate rewrites href", wrap('<a><animate attributeName="href" values="javascript:alert(1)"/><text>x</text></a>')],
  ["set rewrites href", wrap('<use href="#a"><set attributeName="href" to="javascript:alert(1)"/></use><g id="a"/>')],
  ["animateMotion and animateTransform", wrap('<rect width="1" height="1"><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="1s"/><animateMotion path="M0 0 L1 1"/></rect>')],
  ["external use", wrap('<use href="https://evil.example/sprite.svg#icon"/><use xlink:href="//evil.example/s.svg#i"/>')],
  ["external image", wrap('<image href="https://evil.example/track.png" width="10" height="10"/>')],
  ["svg data image", wrap('<image href="data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+" width="10" height="10"/>')],
  ["html data link", wrap('<a href="data:text/html,<script>alert(1)</script>"><rect/></a>'.replace("<script>", "&lt;script&gt;").replace("</script>", "&lt;/script&gt;"))],
  ["feImage external", wrap('<filter id="f"><feImage href="https://evil.example/x.png"/></filter><rect filter="url(#f)" width="1" height="1"/>')],
  ["css url in a presentation attribute", wrap('<rect fill="url(https://evil.example/x)" width="1" height="1"/><rect filter="url(//evil.example/f.svg#a)"/>')],
  ["css url in style attribute", wrap('<rect style="fill: url( \'https://evil.example/a\' ); stroke: red" width="1" height="1"/>')],
  ["css escapes", wrap('<rect style="fill: u\\72l(https://evil.example)" width="1" height="1"/>')],
  ["style element with import and font-face", wrap('<style>@import url("https://evil.example/x.css"); @font-face { font-family: x; src: url(https://evil.example/f.woff) } .a { fill: red; background: url(https://evil.example) } .b { behavior: url(x.htc); stroke: blue }</style><rect class="a"/>')],
  ["style element with expression", wrap("<style>rect { width: expression(alert(1)); fill: #f00 }</style><rect/>")],
  ["style closing trick in CDATA", wrap("<style><![CDATA[ .a{fill:red} </style><script>alert(1)</script> ]]></style><rect/>")],
  ["comment hiding markup", wrap("<!-- --><script>alert(1)</script><!-- --><rect/>")],
  ["stylesheet processing instruction", `<?xml version="1.0"?><?xml-stylesheet href="https://evil.example/x.css"?>${wrap("<rect/>")}`],
  ["namespaced script", `<svg ${NS} xmlns:x="http://www.w3.org/2000/svg"><x:script>alert(1)</x:script><rect/></svg>`],
  ["html namespace element", wrap('<g><script xmlns="http://www.w3.org/1999/xhtml">alert(1)</script></g>')],
  ["inkscape and sodipodi junk", `<svg ${NS} xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" sodipodi:docname="x.svg"><sodipodi:namedview inkscape:zoom="1"/><g inkscape:label="L"><rect/></g></svg>`],
  ["xml:base redirect", `<svg ${NS} xml:base="https://evil.example/"><use href="#a"/></svg>`],
  ["handler and listener (SVG Tiny)", wrap('<handler type="application/ecmascript">alert(1)</handler><listener event="click" handler="#h"/>')],
  ["mask and clip from outside", wrap('<rect mask="url(https://evil.example/m.svg#m)" clip-path="url(data:image/svg+xml,x)" width="1" height="1"/>')],
  ["textPath external", wrap('<text><textPath href="https://evil.example/p.svg#p">x</textPath></text>')],
  ["switch and unknown elements", wrap('<switch><foreignObject><p>html</p></foreignObject><blink><rect/></blink><rect width="2" height="2"/></switch>')],
  ["cursor and view", wrap('<cursor href="https://evil.example/c.png"/><view id="v" viewBox="0 0 1 1"/>')],
  ["values with javascript", wrap('<feColorMatrix values="javascript:alert(1)"/>')],
  ["control characters in text", wrap("<text>a\u0001b\u0008c</text>")],
  ["discard", wrap('<discard href="#r"/><rect id="r"/>')],
];

/** Inputs that must be refused outright. */
const REFUSED: [string, string][] = [
  ["billion laughs", `<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;">]><svg ${NS}><text>&lol2;</text></svg>`],
  ["external entity", `<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg ${NS}><text>&xxe;</text></svg>`],
  ["undeclared entity", wrap("<text>&nbsp;</text>")],
  ["bare ampersand", wrap("<text>a & b</text>")],
  ["unclosed element", `<svg ${NS}><g><rect/></svg>`],
  ["mismatched close", `<svg ${NS}><g></rect></svg>`],
  ["unquoted attribute", `<svg ${NS}><rect width=10/></svg>`],
  ["attribute without value", `<svg ${NS}><rect hidden/></svg>`],
  ["duplicate attribute", `<svg ${NS}><rect width="1" width="2"/></svg>`],
  ["lt in attribute", `<svg ${NS}><rect id="a<b"/></svg>`],
  ["not an svg", '<html><body onload="alert(1)"></body></html>'],
  ["two roots", `<svg ${NS}/><svg ${NS}/>`],
  ["root in the XHTML namespace", '<svg xmlns="http://www.w3.org/1999/xhtml"><script>alert(1)</script></svg>'],
  ["text outside the root", `hello<svg ${NS}/>`],
  ["empty", ""],
  ["unclosed comment", `<svg ${NS}><!-- </svg>`],
  ["invalid char reference", wrap("<text>&#0;</text>")],
];

describe("SVG sanitiser: hostile corpus", () => {
  for (const [name, input] of HOSTILE) {
    it(`makes inert: ${name}`, () => {
      const r = sanitizeSvg(input);
      expect(r.ok, JSON.stringify(r.issues)).toBe(true);
      assertInert(r.svg!);
    });
  }
  for (const [name, input] of REFUSED) {
    it(`refuses: ${name}`, () => {
      const r = sanitizeSvg(input);
      expect(r.ok).toBe(false);
      expect(r.svg).toBeNull();
      expect(r.issues[0]!.severity).toBe("error");
    });
  }

  it("says what it removed, as warnings", () => {
    const r = sanitizeSvg(HOSTILE.find(([n]) => n === "event handlers everywhere")![1]);
    expect(r.summary!.removed).toMatchObject({ "attribute onclick": 1, "attribute onmouseover": 1, "attribute onfocusin": 1, "attribute onbegin": 1 });
    expect(r.issues.filter((i) => i.code === "svg.removed").every((i) => i.severity === "warning")).toBe(true);
    const s = sanitizeSvg(HOSTILE[0]![1]);
    expect(s.issues.map((i) => i.message)).toContain("Removed element <script>.");
  });

  it("keeps a link's content when it removes the link", () => {
    const r = sanitizeSvg(wrap('<a href="javascript:x"><text x="1" y="2">kept</text></a>'));
    expect(r.svg).toContain('<text x="1" y="2">kept</text>');
  });
});

describe("SVG sanitiser: what it keeps", () => {
  const drawing = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Made by hand -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="200px" height="100" viewBox="0 0 200 100">
  <title>Padlock</title>
  <defs>
    <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fc0"/><stop offset="1" stop-color="#a60"/></linearGradient>
    <clipPath id="c"><rect width="200" height="100"/></clipPath>
    <symbol id="bolt" viewBox="0 0 10 10"><path d="M0 0 L10 10"/></symbol>
    <style><![CDATA[ .body { fill: url(#g1); stroke: #222; stroke-width: 2 } .label > tspan { font-family: "Press Start 2P", monospace } ]]></style>
  </defs>
  <g clip-path="url(#c)" transform="translate(10 10)">
    <rect class="body" x="10" y="10" width="80" height="60" rx="4"/>
    <circle cx="50" cy="40" r="8" style="fill: #111; opacity: 0.8"/>
    <use xlink:href="#bolt" x="120" y="20" width="20" height="20"/>
    <text class="label" x="100" y="90" text-anchor="middle">A &amp; B &lt; C<tspan dx="2">!</tspan></text>
    <image href="data:image/png;base64,iVBORw0KGgo=" width="4" height="4"/>
  </g>
</svg>`;

  it("keeps a normal drawing: shapes, gradients, clips, symbols, internal links, classes, text and a raster data image", () => {
    const r = sanitizeSvg(drawing);
    expect(r.ok).toBe(true);
    const svg = r.svg!;
    for (const kept of ['<linearGradient id="g1"', '<stop offset="0" stop-color="#fc0"/>', 'clip-path="url(#c)"', '<use xlink:href="#bolt"', '<symbol id="bolt" viewBox="0 0 10 10">', 'style="fill:#111;opacity:0.8"', "A &amp; B &lt; C", '<image href="data:image/png;base64,iVBORw0KGgo="', ".body{fill:url(#g1);stroke:#222;stroke-width:2}", ".label &gt; tspan{font-family:\"Press Start 2P\", monospace}", "<title>Padlock</title>"]) {
      expect(svg).toContain(kept);
    }
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="200px"')).toBe(true);
    expect(svg).toContain('xmlns:xlink="http://www.w3.org/1999/xlink"');
    expect(svg).not.toContain("<?xml");
    expect(svg).not.toContain("Made by hand");
    expect(r.summary).toMatchObject({ width: 200, height: 100, viewBox: [0, 0, 200, 100], paths: 1, texts: 1, images: 1 });
    expect(r.issues.map((i) => i.code)).toEqual(["svg.raster"]);
    assertInert(svg);
  });

  it("adds the SVG namespace when the file leaves it out, and warns without a viewBox", () => {
    const r = sanitizeSvg('<svg width="10" height="10"><rect width="10" height="10"/></svg>');
    expect(r.svg).toBe('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>');
    expect(r.issues.map((i) => i.code)).toContain("svg.no_viewbox");
  });

  it("enforces size, element count and depth", () => {
    expect(sanitizeSvg(wrap("<rect/>".repeat(20)), { maxBytes: 100, maxElements: 10_000, maxDepth: 64, maxAttributeLength: 1000, warnElements: 3000 }).issues[0]!.code).toBe("svg.too_large");
    const many = sanitizeSvg(wrap("<rect/>".repeat(20)), { maxBytes: 1e6, maxElements: 10, maxDepth: 64, maxAttributeLength: 1000, warnElements: 3000 });
    expect(many.ok).toBe(false);
    expect(many.issues[0]!.message).toMatch(/More than 10 elements/);
    const deep = sanitizeSvg(wrap("<g>".repeat(70) + "</g>".repeat(70)));
    expect(deep.ok).toBe(false);
    expect(deep.issues[0]!.message).toMatch(/deeper than 64/);
    const warn = sanitizeSvg(wrap("<rect/>".repeat(20)), { maxBytes: 1e6, maxElements: 100, maxDepth: 64, maxAttributeLength: 1000, warnElements: 10 });
    expect(warn.issues.map((i) => i.code)).toContain("svg.complex");
  });

  it("reads bytes, refuses bad UTF-8", () => {
    expect(sanitizeSvg(new TextEncoder().encode(wrap("<rect/>"))).ok).toBe(true);
    expect(sanitizeSvg(new Uint8Array([0x3c, 0xff, 0xfe])).issues[0]!.code).toBe("svg.encoding");
  });
});

describe("CSS reduction", () => {
  it("keeps plain rules with allowed properties and drops at-rules, urls and unknown properties", () => {
    const removed: string[] = [];
    const css = sanitizeCss("/* c */ .a{fill:red;position:fixed} @media print{.b{fill:blue}} .c{stroke:url(#g);fill:url(http://x)} .d{}", (w) => removed.push(w));
    expect(css).toBe(".a{fill:red}\n.c{stroke:url(#g)}");
    expect(removed).toEqual(expect.arrayContaining(["css position", "css @-rule", "css fill"]));
  });
});
