"""Demo montajı: rec.mp4 (1920x900 kırpılmış ekran) + segments.json → demo.mp4 (1920x1080, alt altyazı şeridi).
segments.json: [{"start": s, "end": e, "caption": "...", "speed": 1.0}, ...] (saniye, kayıt başına göre)
"""
import json, subprocess, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

D = Path(__file__).parent
W, H, BAR = 1920, 1080, 180
FONT = "/Library/Fonts/Arial Unicode.ttf"
if not Path(FONT).exists():
    FONT = "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"
BG, INK, ACC, MUTED = (18, 18, 22), (240, 240, 244), (139, 133, 255), (160, 160, 170)


def font(sz):
    return ImageFont.truetype(FONT, sz)


def caption_png(i, step, text):
    im = Image.new("RGB", (W, BAR), BG)
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W, 4], fill=ACC)
    d.text((60, 40), step, font=font(30), fill=ACC)
    d.text((60, 88), text, font=font(44), fill=INK)
    d.text((W - 60, 48), "ai-native-tuval.vercel.app", font=font(26), fill=MUTED, anchor="ra")
    p = D / f"cap_{i:02d}.png"
    im.save(p)
    return p


def card_png(name, lines):
    im = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(im)
    y = 330
    for text, sz, col in lines:
        d.text((W // 2, y), text, font=font(sz), fill=col, anchor="ma")
        y += int(sz * 1.6)
    p = D / name
    im.save(p)
    return p


def run(cmd):
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


def main():
    segs = json.loads((D / "segments.json").read_text())
    parts = []
    intro = card_png("intro.png", [
        ("Tuval — niyetten kutuya", 84, INK),
        ("AI-native web sayfası · YZM301 Bonus Ödev, Kısım 2", 40, MUTED),
        ("https://ai-native-tuval.vercel.app", 40, ACC),
        ("Abdulkadir Elaldı · 231118077", 34, MUTED),
    ])
    outro = card_png("outro.png", [
        ("Z1–Z9 canlı sitede", 72, INK),
        ("Giriş · boş tuval · niyetten kutu · Saklayayım mı? · taşı/boyutlandır", 34, MUTED),
        ("iyileştir/sil · kalıcılık · LLM düşerse kural yedeği", 34, MUTED),
        ("github.com/abdulkadirelaldi/ai-native-tuval", 40, ACC),
        ("56 test · golden 15/15 · docs/eval.md", 34, MUTED),
    ])
    for name, img, dur in [("p_intro.mp4", intro, 4), ]:
        run(["ffmpeg", "-y", "-loop", "1", "-i", str(img), "-t", str(dur), "-r", "30", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(D / name)])
        parts.append(D / name)
    for i, s in enumerate(segs):
        cap = caption_png(i, f"{i + 1}/{len(segs)}", s["caption"])
        sp = s.get("speed", 1.0)
        out = D / f"p_{i:02d}.mp4"
        src = s.get("src", "rec.mp4")
        fit = f"scale={W}:900,setsar=1" if src == "rec.mp4" else f"scale=1768:900,setsar=1,pad={W}:900:76:0:color=0xf6f6f3"
        vf = (f"[0:v]trim={s['start']}:{s['end']},setpts=(PTS-STARTPTS)/{sp},{fit},pad={W}:{H}:0:0:color=0x121216[v];"
              f"[v][1:v]overlay=0:{H - BAR},fps=30,format=yuv420p")
        run(["ffmpeg", "-y", "-i", str(D / src), "-i", str(cap), "-filter_complex", vf, "-an", "-c:v", "libx264", "-crf", "20", str(out)])
        parts.append(out)
    run(["ffmpeg", "-y", "-loop", "1", "-i", str(outro), "-t", "5", "-r", "30", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(D / "p_outro.mp4")])
    parts.append(D / "p_outro.mp4")
    (D / "list.txt").write_text("".join(f"file '{p}'\n" for p in parts))
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(D / "list.txt"),
         "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-shortest",
         "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", str(D / "demo.mp4")])
    print("demo.mp4 hazır")


if __name__ == "__main__":
    main()
