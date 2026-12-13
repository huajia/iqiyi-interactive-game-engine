"""Local scoring worker for the engine's video-quality plugin. Standard library only."""
import concurrent.futures
import hashlib
import json
import math
import os
from pathlib import Path
import statistics
import subprocess
import sys
import tempfile
import zipfile

FF = os.environ.get("QA_FFMPEG") or os.environ.get("FFMPEG") or "ffmpeg"
PROBE = os.environ.get("QA_FFPROBE") or os.environ.get("FFPROBE") or "ffprobe"


def execute(args, cwd=None):
    p = subprocess.run(args, cwd=cwd, capture_output=True, timeout=600)
    if p.returncode:
        raise ValueError(p.stderr.decode("utf8", "replace")[-1200:] or "tool failed")
    return p.stdout.decode("utf8", "replace")


def digest(file):
    with file.open("rb") as stream:
        h = hashlib.sha256()
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
        return h.hexdigest()


def fast_start(file):
    """Check top-level MP4 boxes, not occurrences in the encoded payload."""
    total = file.stat().st_size
    with file.open("rb") as src:
        while src.tell() + 8 <= total:
            start = src.tell()
            length = int.from_bytes(src.read(4), "big")
            kind = src.read(4)
            if length == 1:
                length = int.from_bytes(src.read(8), "big")
            if length < src.tell() - start or start + length > total:
                return False
            if kind in (b"moov", b"mdat"):
                return kind == b"moov"
            src.seek(start + length)
    return False


def probe(spec):
    file = Path(spec["path"])
    sha = digest(file)
    if spec.get("sha256") and spec["sha256"] != sha:
        raise ValueError("SHA256 mismatch: " + spec["name"])
    fields = ("stream=index,codec_name,codec_type,width,height,pix_fmt,color_range,color_space,"
              "color_transfer,color_primaries,sample_aspect_ratio,avg_frame_rate,start_time,duration,"
              "sample_rate,channels,extradata_hash:stream_side_data=rotation:"
              "packet=stream_index,pts_time,duration_time,data_hash")
    data = json.loads(execute([PROBE, "-v", "error", "-show_streams", "-show_packets",
                              "-show_data_hash", "sha256", "-show_entries", fields, "-of", "json", file]))
    streams = data["streams"]
    video = [s for s in streams if s["codec_type"] == "video"]
    if len(video) != 1:
        raise ValueError("Expected a single video track")
    v = video[0]
    if any(s.get("rotation", 0) for s in v.get("side_data_list", [])) or v.get("sample_aspect_ratio", "1:1") not in ("1:1", "N/A"):
        raise ValueError("Normalize rotation and non-square pixels first")
    if v.get("color_transfer") in ("smpte2084", "arib-std-b67"):
        raise ValueError("HDR needs a separate model and viewing pipeline")
    w, h = v["width"], v["height"]
    rect = spec.get("rect") or [0, 0, w, h]
    x, y, rw, rh = rect
    if x + rw > w or y + rh > h:
        raise ValueError("Crop outside decoded picture: " + spec["name"])
    packets = data["packets"]
    pts = sorted(float(p["pts_time"]) for p in packets if p["stream_index"] == v["index"])
    if not pts or not all(math.isfinite(t) for t in pts) or any(a >= b for a, b in zip(pts, pts[1:])):
        raise ValueError("Missing or ambiguous video timestamps")
    audio = []
    for s in streams:
        if s["codec_type"] != "audio":
            continue
        ap = [(p["pts_time"], p.get("duration_time"), p["data_hash"])
              for p in packets if p["stream_index"] == s["index"]]
        if not ap:
            raise ValueError("Empty audio track")
        audio.append({k: s.get(k) for k in ("codec_name", "sample_rate", "channels", "start_time", "duration", "extradata_hash")})
        audio[-1]["packetTimelineSHA256"] = hashlib.sha256(json.dumps(ap).encode()).hexdigest()
    return dict(name=spec["name"], sha256=sha, bytes=file.stat().st_size, rect=rect,
                dimensions=[w, h], codec=v["codec_name"], fps=v.get("avg_frame_rate"),
                duration=float(v["duration"]), start=pts[0], frames=len(pts),
                color=[v.get(k) for k in ("pix_fmt", "color_range", "color_space", "color_transfer", "color_primaries")],
                audio=audio, faststart=fast_start(file)), pts


def align(master, times, variant, pts):
    if len(pts) != len(times) or abs(master["duration"] - variant["duration"]) > .001 or any(
            abs(a - b) > .001 for a, b in zip(times, pts)):
        raise ValueError("Frame count, duration or timestamps differ: " + variant["name"])
    w, h = master["rect"][2:]
    a, b = variant["rect"][2:]
    if abs(a * h / (b * w) - 1) > .01:
        raise ValueError("Visible aspect ratio differs by more than 1%: " + variant["name"])
    if master["color"] != variant["color"]:
        raise ValueError("Check pixel format and color metadata: " + variant["name"])


def p05(values):
    ordered = sorted(values)
    pos = (len(values) - 1) * .05
    i = math.floor(pos)
    return ordered[i] + (ordered[math.ceil(pos)] - ordered[i]) * (pos - i)


def score(spec, refspec, current, ref, pts):
    def crop(meta):
        x, y, w, h = meta["rect"]
        return f"crop={w}:{h}:{x}:{y}:exact=1"
    w, h = ref["rect"][2:]
    # PTS were checked first. Match frame i to frame i despite time-base rounding.
    match = "setsar=1,settb=AVTB,setpts=N*40000"
    graph = (f"[0:v]{crop(current)},scale={w}:{h}:flags=lanczos,{match}[d];"
             f"[1:v]{crop(ref)},{match}[r];[d][r]libvmaf=n_threads=2:n_subsample=1:"
             "feature=name=psnr|name=float_ssim:log_fmt=json:log_path=frames.json")
    with tempfile.TemporaryDirectory(dir=Path.cwd()) as temp:
        execute([FF, "-v", "error", "-xerror", "-nostdin", "-filter_complex_threads", "1",
                 "-threads", "1", "-i", spec["path"], "-threads", "1", "-i", refspec["path"],
                 "-filter_complex", graph, "-an", "-fps_mode", "passthrough", "-f", "null", "-"], temp)
        log = json.loads((Path(temp) / "frames.json").read_text("utf8"))
    frames = log["frames"]
    if [f["frameNum"] for f in frames] != list(range(len(pts))):
        raise ValueError("Incomplete VMAF frame coverage")
    def series(key):
        values = [f["metrics"][key] for f in frames]
        if not all(map(math.isfinite, values)):
            raise ValueError("Non-finite metric " + key)
        return values
    scores = series("vmaf")
    i = scores.index(min(scores))
    return dict(vmaf=statistics.fmean(scores), p05=p05(scores), ssim=statistics.fmean(series("float_ssim")),
                psnrY=statistics.fmean(series("psnr_y")), worstFrame=i, worstSeconds=pts[i] - pts[0],
                worstScore=scores[i], modelBuild=log.get("version")), scores


def evaluate(job):
    row = dict(file=job["current"]["name"], group=job["group"], findings=[])
    def flag(code, detail, level="error"):
        row["findings"].append(dict(code=code, severity=level, detail=detail))
    try:
        ref, times = probe(job["reference"])
        row["reference"] = ref
        cur, pts = probe(job["current"])
        row["current"] = cur
        align(ref, times, cur, pts)
        if job["h264"] and cur["codec"] != "h264":
            flag("CODEC", "Expected H.264")
        if job["faststart"] and not cur["faststart"]:
            flag("FASTSTART", "MP4 moov must precede mdat")
        previous = job.get("previous")
        if previous:
            old, old_pts = probe(previous)
            row["previous"] = old
            align(ref, times, old, old_pts)
            row["changed"] = old["sha256"] != cur["sha256"] or old["rect"] != cur["rect"]
            if old["audio"] != cur["audio"]:
                flag("AUDIO_CHANGED", "Audio track metadata, packets or timing changed", job["audioChange"])
        if cur["audio"]:
            execute([FF, "-v", "error", "-xerror", "-nostdin", "-threads", "1", "-i", job["current"]["path"],
                     "-map", "0:a", "-f", "null", "-"])
        after, scores = score(job["current"], job["reference"], cur, ref, pts)
        if previous:
            before, base = score(previous, job["reference"], old, ref, old_pts) if row["changed"] else (after, scores)
            row["before"] = before
            delta = {key: after[key] - before[key] for key in ("vmaf", "p05", "ssim", "psnrY")}
            diff = [b - a for a, b in zip(base, scores)]
            i = diff.index(min(diff))
            row["delta"] = dict(**delta, bytes=cur["bytes"] - old["bytes"],
                                worstFrame=i, worstSeconds=pts[i] - pts[0], worstDelta=diff[i])
            if row["changed"]:
                for name, minimum in job["minimumGain"].items():
                    if delta[name] < minimum:
                        flag("GAIN_" + name.upper(), f"{delta[name]:.6f} < {minimum}")
        measured = [(job["current"], cur), (job["reference"], ref)]
        if previous:
            measured.append((previous, old))
        for source, meta in measured:
            if digest(Path(source["path"])) != meta["sha256"]:
                raise ValueError("Input changed during analysis: " + meta["name"])
        row["after"] = after
    except Exception as exc:
        flag("UNSCORED", str(exc))
    return row


def verify_archive(file, expected):
    zip_path = Path(file)
    with zipfile.ZipFile(zip_path) as z:
        members = [entry for entry in z.infolist() if not entry.is_dir()]
        names = [entry.filename for entry in members]
        if len(names) != len(expected) or set(names) != set(expected):
            raise ValueError("Archive and runtime have different members")
        for info in members:
            entry = expected[info.filename]
            if entry["bytes"] != info.file_size or hashlib.sha256(z.read(info)).hexdigest() != entry["sha256"]:
                raise ValueError("Archive content mismatch: " + info.filename)
    return dict(bytes=zip_path.stat().st_size, sha256=digest(zip_path), matchedFiles=len(names))


def main(request):
    out = dict(rows=[], findings=[], tools={})
    try:
        for name, tool in (("ffmpeg", FF), ("ffprobe", PROBE)):
            out["tools"][name] = execute([tool, "-version"]).splitlines()[0]
        if " libvmaf " not in execute([FF, "-hide_banner", "-filters"]):
            raise ValueError("FFmpeg with libvmaf is required")
        with concurrent.futures.ThreadPoolExecutor(max_workers=request["workers"]) as pool:
            out["rows"] = list(pool.map(evaluate, request["jobs"]))
    except Exception as exc:
        out["findings"].append(dict(code="MEASUREMENT_FAILED", severity="error", detail=str(exc)))
    if request.get("archive"):
        try:
            out["archive"] = verify_archive(request["archive"], request["expected"])
        except Exception as exc:
            out["findings"].append(dict(code="ARCHIVE_MISMATCH", severity="error", detail=str(exc)))
    print(json.dumps(out, ensure_ascii=True, allow_nan=False))


if __name__ == "__main__":
    main(json.load(sys.stdin))
