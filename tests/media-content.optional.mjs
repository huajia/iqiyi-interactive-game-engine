import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import { milestoneArgs } from "./milestone-fixture.mjs";

test("pack refuses image labels, animated and inline frames and AV1, and keeps a clean H.264 control", () => {
  const base = fs.mkdtempSync(path.resolve("work/media-guard-"));
  function run(exe, args) {
    const p = spawnSync(exe, args, {
      encoding: "utf8",
      windowsHide: true,
      timeout: 180000,
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
    });
    assert.ifError(p.error);
    return p;
  }
  const python = process.env.QA_PYTHON || "python";
  const milestone = milestoneArgs();
  const pack = (folder, key) =>
    run(process.execPath, [
      "tools/pack.mjs",
      path.join(base, folder),
      path.join(base, key + ".zip"),
      ...milestone,
    ]);
  const read = (key) =>
    JSON.parse(
      fs.readFileSync(path.join(base, key + ".zip.encoding.json"), "utf8"),
    );
  try {
    const setup = run(python, [
      "-X",
      "utf8",
      "-c",
      String.raw`
import os, sys, base64, subprocess
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
root=Path(sys.argv[1])
def text(label,background='white',color='black'):
    img=Image.new('RGBA',(365,110),background)
    face=ImageFont.load_default(size=54)
    ImageDraw.Draw(img).text((14,14),label,fill=color,font=face)
    return img
def encode(folder,codec):
    subprocess.run([os.getenv('QA_FFMPEG') or os.getenv('FFMPEG') or 'ffmpeg','-v','error','-f','lavfi','-i','color=c=blue:s=64x64:r=4','-frames:v','2','-c:v',codec,'-threads','1','-pix_fmt','yuv420p',str(folder/'clip.mp4')],check=True)
for name in ['images','movie','clean']:
    d=root/name
    d.mkdir()
    (d/'index.html').write_text('<!doctype html><html><title>Test</title></html>',encoding='utf-8')
d=root/'images'
text('GaMe').convert('RGB').save(d/'label.jpg',quality=86)
text('$25',(0,0,0,0),'white').save(d/'cost.png')
# The built-in Latin test font has no yen glyph. Draw actual fork and crossbars.
price=text('');pen=ImageDraw.Draw(price)
pen.line([(18,18),(38,46),(58,18)],'black',5)
pen.line([(38,44),(38,76)],'black',5)
for y in (46,57): pen.line([(21,y),(55,y)],'black',5)
pen.text((62,19),'88',fill='black',font=ImageFont.load_default(size=65))
price.save(d/'price.webp',lossless=True)
(d/'mark.svg').write_text('<svg viewBox="0 0 128 128" xmlns="http://www.w3.org/2000/svg"><path d="M10 10L64 62L118 10M64 62V116M15 62H113M15 83H113" stroke="black" fill="none" stroke-width="9"/></svg>',encoding='utf-8')
text('START').save(d/'later.gif',save_all=True,append_images=[text('GAME')],duration=250)
(d/'asset.json').write_text('{"image":"data:image/png;base64,'+base64.b64encode((d/'cost.png').read_bytes()).decode()+'"}',encoding='utf-8')
encode(root/'movie','libaom-av1')
text('START').save(root/'clean'/'play.png')
encode(root/'clean','libx264')
`,
      base,
    ]);
    assert.equal(setup.status, 0, setup.stderr);
    for (const kind of ["images", "movie"]) {
      const p = pack(kind, kind);
      assert.notEqual(p.status, 0);
      assert.ok(!fs.existsSync(path.join(base, kind + ".zip")));
      const report = read(kind);
      assert.equal(report.passed, false);
      assert.ok(report.contentAudit.imageScan);
      if (kind === "movie") {
        assert.ok(
          report.findings.some((f) => f.code === "VIDEO_AV1_FORBIDDEN"),
        );
      } else {
        for (const [file, term, frame] of [
          ["label.jpg", "game", 0],
          ["cost.png", "$", 0],
          ["price.webp", "¥", 0],
          ["mark.svg", "¥", 0],
          ["later.gif", "game", 1],
          ["asset.json", "$", 0],
        ]) {
          assert.ok(
            report.findings.some(
              (f) =>
                f.code === "IMAGE_TEXT_FORBIDDEN" &&
                f.evidence.file === file &&
                f.evidence.term === term &&
                f.evidence.frame === frame,
            ),
            file + " " + JSON.stringify(report.findings),
          );
        }
      }
    }
    const p = pack("clean", "clean");
    assert.equal(p.status, 0, p.stderr + p.stdout);
    assert.equal(read("clean").contentAudit.frames, 1);
    assert.ok(fs.statSync(path.join(base, "clean.zip")).size > 0);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
