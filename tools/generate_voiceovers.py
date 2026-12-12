#!/usr/bin/env python3
"""
Zoey’s Sparkle Studio — Studio Multi-Voice Neural Voiceover Generator
Uses Microsoft Neural TTS (`edge-tts`) + `ffmpeg` normalization/compression to pre-render
warm, natural, expressive MP3 voiceover clips for:
  - Runway Host:   en-US-AriaNeural (bright, warm, enthusiastic TV fashion host)
  - Coco the Cat:  en-US-AnaNeural  (playful, cute, bubbly young voice)
  - Grandma Pearl: en-GB-SoniaNeural (warm, loving, classy grandmotherly voice)
  - Rocky:         en-US-GuyNeural   (upbeat, cool, supportive rockstar judge)

Outputs compressed 48kbps 24kHz mono MP3s into `audio/vo/` + `audio/vo/manifest.json`.
"""

import asyncio
import json
import os
import subprocess
import tempfile
from pathlib import Path
import edge_tts

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "audio" / "vo"

VOICES = {
    "host":  {"voice": "en-US-AriaNeural",  "rate": "+4%", "pitch": "+4Hz"},
    "coco":  {"voice": "en-US-AnaNeural",   "rate": "+4%", "pitch": "+8Hz"},
    "pearl": {"voice": "en-GB-SoniaNeural", "rate": "-2%", "pitch": "+2Hz"},
    "rocky": {"voice": "en-US-GuyNeural",   "rate": "+6%", "pitch": "+2Hz"},
}

STARS = [
    ("zoey",  "Zoey"),
    ("maya",  "Maya"),
    ("luna",  "Luna"),
    ("chloe", "Chloe"),
    ("hana",  "Hana"),
    ("leo",   "Leo"),
]

THEMES = [
    ("beach",     "Today's challenge is Beach Day! Sunshine, splashes, and flip-flop fun!"),
    ("princess",  "Today's challenge is Princess Ball! Gowns, crowns, and royal sparkle!"),
    ("rockstar",  "Today's challenge is Rock Star! Loud, bold, and ready to shred!"),
    ("mermaid",   "Today's challenge is Mermaid Magic! Shimmery scales under the sea!"),
    ("unicorn",   "Today's challenge is Unicorn Dreams! Rainbows, magic, and all the colors!"),
    ("winter",    "Today's challenge is Winter Wonderland! Snowy sparkle and cozy style!"),
    ("pajama",    "Today's challenge is Pajama Party! Comfy, cute, and up past bedtime!"),
    ("garden",    "Today's challenge is Garden Party! Flowers, butterflies, and fresh air!"),
    ("disco",     "Today's challenge is Neon Disco! Glitter ball spinning, lights flashing!"),
    ("moviestar", "Today's challenge is Movie Star Night! Red carpet, flashing cameras, fancy fancy!"),
]

VENUES = [
    ("mall",  "Nashua Mall Show",      "Live from the Nashua Mall Show!"),
    ("city",  "Boston Style Show",     "Live from the Boston Style Show!"),
    ("tv",    "Sunshine TV Show",      "Live from the Sunshine TV Show!"),
    ("ny",    "New York Fashion Week", "Live from New York Fashion Week!"),
    ("paris", "Paris Fashion Week",    "Live from Paris Fashion Week!"),
]

RIVALS = [
    ("sally",    "Sparkle Sally"),
    ("bella",    "Robo-Bella"),
    ("tessa",    "Tessa Twirl"),
    ("nina",     "Neon Nina"),
    ("gwen",     "Glitter Gwen"),
    ("cocochic", "Coco Chic"),
    ("ruby",     "Ruby Runway"),
    ("mystique", "Madame Mystique"),
]


def build_lines():
    lines = {}

    # 1. Core Host Lines
    lines["welcome_title"] = ("host", "Welcome to Zoey's Sparkle Studio!")
    lines["unlock_item"]   = ("host", "Yay! You unlocked something brand new!")
    lines["need_stars"]    = ("host", "Win a few more shows to earn stars for that one!")
    lines["fresh_start"]   = ("host", "All fresh and ready for a brand new look!")
    lines["photo_saved"]   = ("host", "Cheese! Superstar photo saved!")
    lines["bonus_hype"]    = ("host", "Superstar bonus! Extra points for nailing the theme and hyping the crowd!")
    lines["bonus_theme"]   = ("host", "Theme bonus! Extra points for nailing today's challenge!")

    # 2. Prize Wheel Lines
    lines["wheel_5"]       = ("host", "Woohoo! You won five bonus stars!")
    lines["wheel_10"]      = ("host", "Mega prize! Ten bonus stars!")
    lines["wheel_unlock"]  = ("host", "Awesome! You won a free surprise unlock!")
    lines["wheel_all_un"]  = ("host", "Everything is unlocked! Plus eight bonus stars!")
    lines["wheel_party"]   = ("host", "Confetti party! Plus four bonus stars!")
    lines["wheel_6"]       = ("host", "Sparkle win! Six bonus stars!")
    lines["wheel_pet"]     = ("host", "Yummy pet treat! Plus five bonus stars!")

    # 3. Per-Character Lines (Zoey, Maya, Luna, Chloe, Hana, Leo)
    for sid, sname in STARS:
        lines[f"starring_{sid}"]   = ("host", f"Starring {sname}!")
        lines[f"here_comes_{sid}"] = ("host", f"Here comes {sname}!")
        lines[f"go_{sid}"]         = ("host", f"Go {sname}, go! Work that runway and strike a pose!")
        lines[f"judges_ask_{sid}"] = ("host", f"Judges, what do we think of {sname}'s look?")
        lines[f"win_{sid}"]        = ("host", f"{sname} wins! What a total superstar!")
        lines[f"legend_{sid}"]     = ("host", f"{sname} wins! You are officially a fashion legend!")
        lines[f"close_{sid}"]      = ("host", f"Ooh, so close! Let's try one more walk, {sname}!")

    # 4. Venue Intros & Next-Stop Lines
    for vid, vname, vlive in VENUES:
        lines[f"venue_welcome_{vid}"] = ("host", vlive)
        lines[f"next_venue_{vid}"]    = ("host", f"Amazing win! Next stop: {vname}!")

    # 5. Challenge Theme Intros
    for tid, ttext in THEMES:
        lines[f"theme_{tid}"] = ("host", ttext)

    # 6. Rival Intros & Judge Rival Reactions
    for rid, rname in RIVALS:
        lines[f"rival_{rid}"] = ("host", f"Next on the runway, {rname}!")

    lines["cpu_silly_0"] = ("coco",  "Hmm... well, that is certainly an interesting choice!")
    lines["cpu_silly_1"] = ("rocky", "Whoa, bold! Very, very bold!")
    lines["cpu_silly_2"] = ("pearl", "Oh dear, maybe just a tiny bit more practice, sweetheart!")
    lines["cpu_nice"]    = ("pearl", "That was a lovely walk! Well done!")

    # 7. Distinct Multi-Voice Judge Compliments (all 7 categories x 3 judges!)
    # Coco the Cat (Judge 0 — cute, bubbly, fashion-obsessed)
    lines["coco_theme"]  = ("coco", "Purr-fection! You nailed today's challenge theme!")
    lines["coco_makeup"] = ("coco", "Ooh, I am obsessed with your makeup! Those colors pop!")
    lines["coco_outfit"] = ("coco", "That outfit is a total showstopper! Meow!")
    lines["coco_acc"]    = ("coco", "Look at those cute accessories! Every detail sparkles!")
    lines["coco_hair"]   = ("coco", "Ooh, your hair is so bouncy and fabulous! Love it!")
    lines["coco_shoes"]  = ("coco", "Those shoes are adorable! Total catwalk goals!")
    lines["coco_gen"]    = ("coco", "What a superstar smile! I love, love, love it!")

    # Grandma Pearl (Judge 1 — warm, sweet, proud grandma)
    lines["pearl_theme"]  = ("pearl", "Spot on for today's theme, darling! Simply magical!")
    lines["pearl_makeup"] = ("pearl", "Look at that glowing makeup, sweetheart! So glamorous!")
    lines["pearl_outfit"] = ("pearl", "Oh my, that outfit and fabric look gorgeous on you, dear!")
    lines["pearl_acc"]    = ("pearl", "Such charming accessories, sweetheart! Simply delightful!")
    lines["pearl_hair"]   = ("pearl", "Your hair looks absolutely wonderful today, darling!")
    lines["pearl_shoes"]  = ("pearl", "What lovely shoes, dear! You walked in them so gracefully!")
    lines["pearl_gen"]    = ("pearl", "Pure fashion magic! Grandma is so proud of you!")

    # Rocky (Judge 2 — energetic, cool, supportive rockstar)
    lines["rocky_theme"]  = ("rocky", "Boom! Totally crushed the challenge theme! Ten out of ten!")
    lines["rocky_makeup"] = ("rocky", "Fierce glam! The crowd is going wild for this look!")
    lines["rocky_outfit"] = ("rocky", "Whoa! That whole outfit rocks the runway!")
    lines["rocky_acc"]    = ("rocky", "Sweet accessories! That extra bling brings the star power!")
    lines["rocky_hair"]   = ("rocky", "Awesome hairstyle! Rock-star energy all the way!")
    lines["rocky_shoes"]  = ("rocky", "Check out those kicks! Serious superstar vibes!")
    lines["rocky_gen"]    = ("rocky", "The walk, the confidence, the style! You owned that stage!")

    return lines


async def render_one(sem, key, role, text):
    cfg = VOICES[role]
    out_mp3 = OUT_DIR / f"{key}.mp3"
    if out_mp3.exists() and out_mp3.stat().st_size > 500:
        return key, text, role

    async with sem:
        with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tmp:
            tmp_path = tmp.name
        try:
            comm = edge_tts.Communicate(
                text=text,
                voice=cfg["voice"],
                rate=cfg["rate"],
                pitch=cfg["pitch"],
            )
            await comm.save(tmp_path)
            # Normalize loudness & encode compact crisp 48kbps 24kHz mono MP3
            subprocess.run(
                [
                    "ffmpeg", "-v", "error", "-y",
                    "-i", tmp_path,
                    "-af", "silenceremove=start_periods=1:start_silence=0.03:start_threshold=-42dB,areverse,silenceremove=start_periods=1:start_silence=0.08:start_threshold=-42dB,areverse,loudnorm=I=-16:TP=-1.5:LRA=11",
                    "-ac", "1", "-ar", "24000", "-b:a", "48k",
                    str(out_mp3),
                ],
                check=True,
            )
        finally:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
    return key, text, role


async def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    lines = build_lines()
    print(f"Generating {len(lines)} studio neural voiceover clips...")
    sem = asyncio.Semaphore(8)
    tasks = [render_one(sem, k, role, txt) for k, (role, txt) in lines.items()]
    results = await asyncio.gather(*tasks)

    manifest = {}
    total_bytes = 0
    for key, text, role in sorted(results):
        p = OUT_DIR / f"{key}.mp3"
        sz = p.stat().st_size if p.exists() else 0
        total_bytes += sz
        manifest[key] = {"file": f"audio/vo/{key}.mp3", "role": role, "text": text, "bytes": sz}

    (OUT_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2))
    print(f"Done! {len(manifest)} clips, total size: {total_bytes / 1024 / 1024:.2f} MB")


if __name__ == "__main__":
    asyncio.run(main())
