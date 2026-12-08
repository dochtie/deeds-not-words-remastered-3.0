#!/usr/bin/env python3
"""
Deterministic Edwardian-meets-GTA III art asset generator for DEEDS NOT WORDS: 1909.

Renders 6 multi-layer SVG-2 comic-inked illustrations at 2x supersampling using
pre-installed Playwright Chromium (PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright)
and downsamples with Pillow LANCZOS + optimization to Chromebook-friendly PNGs.

Outputs under public/assets/art/:
  - title_splash.png       (1280x720, <= 450 KB)
  - portrait_pankhurst.png (512x512,  <= 150 KB)
  - portrait_inglis.png    (512x512,  <= 150 KB)
  - portrait_dunlop.png    (512x512,  <= 150 KB)
  - portrait_macleod.png   (512x512,  <= 150 KB)
  - poster_votes.png       (512x768,  <= 150 KB)
"""

from __future__ import annotations

import io
import os
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = PROJECT_ROOT / "public" / "assets" / "art"

# Core Edwardian-GTA Palette
INK = "#141019"
PURPLE = "#6A1B9A"
PURPLE_DARK = "#3F0E60"
PURPLE_LIGHT = "#9C4DCC"
CREAM = "#FAF8F2"
PARCHMENT = "#EFE6D2"
GREEN = "#1B7A43"
GREEN_DARK = "#0F4D29"
GREEN_LIGHT = "#3AA867"
AMBER = "#E89D3C"
AMBER_LIGHT = "#F8CC74"
GOLD = "#F0B429"
BRICK = "#9C3B2B"
BRICK_DARK = "#6B2318"
SANDSTONE = "#D9C39A"
SANDSTONE_DARK = "#AE9367"
NAVY = "#1C2942"
NAVY_LIGHT = "#2F456E"
CRIMSON = "#B81D24"
SKY_TOP = "#3C557F"
SKY_MID = "#C97C4B"
SKY_LOW = "#F4C26B"

SERIF = "'Liberation Serif', 'DejaVu Serif', Georgia, serif"
SANS = "'Liberation Sans', 'DejaVu Sans', sans-serif"


def shared_defs(prefix: str) -> str:
    """Shared comic halftone patterns, Edwardian paper grain filter, and gradients."""
    return f"""
    <defs>
      <pattern id="{prefix}_dots_dark" width="8" height="8" patternUnits="userSpaceOnUse">
        <circle cx="4" cy="4" r="1.45" fill="{INK}" fill-opacity="0.16"/>
      </pattern>
      <pattern id="{prefix}_dots_light" width="10" height="10" patternUnits="userSpaceOnUse">
        <circle cx="5" cy="5" r="1.7" fill="{CREAM}" fill-opacity="0.22"/>
      </pattern>
      <pattern id="{prefix}_dots_purple" width="9" height="9" patternUnits="userSpaceOnUse">
        <circle cx="4.5" cy="4.5" r="1.8" fill="{PURPLE_DARK}" fill-opacity="0.28"/>
      </pattern>
      <pattern id="{prefix}_hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
        <line x1="0" y1="0" x2="0" y2="8" stroke="{INK}" stroke-width="1.2" stroke-opacity="0.18"/>
      </pattern>
      <filter id="{prefix}_grain" x="0%" y="0%" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.78" numOctaves="3" seed="1909" result="noise"/>
        <feColorMatrix type="matrix"
          values="0 0 0 0 0.94
                  0 0 0 0 0.90
                  0 0 0 0 0.80
                  0 0 0 0.08 0" in="noise" result="tinted"/>
        <feComposite in="tinted" in2="SourceGraphic" operator="atop"/>
      </filter>
      <filter id="{prefix}_shadow" x="-10%" y="-10%" width="125%" height="125%">
        <feDropShadow dx="4" dy="5" stdDeviation="0" flood-color="{INK}" flood-opacity="0.65"/>
      </filter>
      <linearGradient id="{prefix}_golden_sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#2E456B"/>
        <stop offset="48%" stop-color="#B96444"/>
        <stop offset="82%" stop-color="{AMBER}"/>
        <stop offset="100%" stop-color="{AMBER_LIGHT}"/>
      </linearGradient>
      <linearGradient id="{prefix}_purple_gold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="{PURPLE_DARK}"/>
        <stop offset="55%" stop-color="{PURPLE}"/>
        <stop offset="100%" stop-color="{AMBER}"/>
      </linearGradient>
      <linearGradient id="{prefix}_gold_bar" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#FFE082"/>
        <stop offset="50%" stop-color="{GOLD}"/>
        <stop offset="100%" stop-color="#B87614"/>
      </linearGradient>
      <linearGradient id="{prefix}_parchment_bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#FBF6E8"/>
        <stop offset="55%" stop-color="#EFE4C9"/>
        <stop offset="100%" stop-color="#DFCFA9"/>
      </linearGradient>
    </defs>
    """


def sunburst_rays(cx: float, cy: float, radius: float, count: int, fill: str, opacity: float = 0.25) -> str:
    """Generate clean radial comic-poster sunburst wedges."""
    import math

    paths = []
    step = 2 * math.pi / count
    for i in range(0, count, 2):
        a0 = i * step
        a1 = (i + 0.85) * step
        x1 = cx + math.cos(a0) * radius
        y1 = cy + math.sin(a0) * radius
        x2 = cx + math.cos(a1) * radius
        y2 = cy + math.sin(a1) * radius
        paths.append(f'<polygon points="{cx:.1f},{cy:.1f} {x1:.1f},{y1:.1f} {x2:.1f},{y2:.1f}" fill="{fill}" fill-opacity="{opacity}"/>')
    return "\n".join(paths)


# ---------------------------------------------------------------------------
# 1. TITLE SPLASH (1280x720) — Iconic GTA 5-Panel Edwardian Collage
# ---------------------------------------------------------------------------
def svg_title_splash() -> str:
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
  {shared_defs("ts")}
  <defs>
    <!-- 5 GTA Collage Panel Clips with dynamic angled gutters -->
    <clipPath id="panel_tl">
      <polygon points="18,18 410,18 378,365 18,342"/>
    </clipPath>
    <clipPath id="panel_tc">
      <polygon points="424,18 854,18 874,344 392,366"/>
    </clipPath>
    <clipPath id="panel_tr">
      <polygon points="868,18 1262,18 1262,364 888,344"/>
    </clipPath>
    <clipPath id="panel_bl">
      <polygon points="18,358 632,380 598,702 18,702"/>
    </clipPath>
    <clipPath id="panel_br">
      <polygon points="646,380 1262,380 1262,702 612,702"/>
    </clipPath>
    <linearGradient id="tl_sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#273D66"/>
      <stop offset="55%" stop-color="#B95D3E"/>
      <stop offset="100%" stop-color="#F7C768"/>
    </linearGradient>
    <linearGradient id="tc_sky" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#3F1C5E"/>
      <stop offset="55%" stop-color="#9A4578"/>
      <stop offset="100%" stop-color="#F1B862"/>
    </linearGradient>
    <linearGradient id="tr_sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#175436"/>
      <stop offset="55%" stop-color="#3E8F60"/>
      <stop offset="100%" stop-color="#EFE2BD"/>
    </linearGradient>
    <linearGradient id="bl_sky" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="{PURPLE_DARK}"/>
      <stop offset="60%" stop-color="#7E2B8C"/>
      <stop offset="100%" stop-color="#DF9145"/>
    </linearGradient>
    <linearGradient id="br_sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1D2A44"/>
      <stop offset="52%" stop-color="#5B446A"/>
      <stop offset="100%" stop-color="#E69B46"/>
    </linearGradient>
  </defs>

  <!-- Deep Comic-Ink Background Gutter Frame -->
  <rect width="1280" height="720" fill="{INK}"/>

  <!-- ==================== PANEL 1: TOP-LEFT — PARLIAMENT CLOCKTOWER ==================== -->
  <g clip-path="url(#panel_tl)">
    <rect x="0" y="0" width="430" height="390" fill="url(#tl_sky)"/>
    {sunburst_rays(235, 210, 340, 24, AMBER_LIGHT, 0.28)}
    <rect x="0" y="0" width="430" height="390" fill="url(#ts_dots_dark)"/>
    <!-- Golden clouds -->
    <path d="M 10,120 Q 85,88 155,115 Q 205,95 270,122 L 270,152 L 10,152 Z" fill="#F6D08A" fill-opacity="0.45"/>
    <!-- Distant Parliament Wings -->
    <path d="M 18,245 L 155,245 L 155,215 L 168,200 L 180,215 L 180,245 L 420,245 L 420,375 L 18,375 Z"
          fill="{SANDSTONE_DARK}" stroke="{INK}" stroke-width="5"/>
    <path d="M 18,265 L 420,265" stroke="{INK}" stroke-width="4"/>
    <!-- Gothic windows on wing -->
    <g fill="{AMBER_LIGHT}" stroke="{INK}" stroke-width="2.5">
      <rect x="36" y="280" width="16" height="38" rx="8"/>
      <rect x="64" y="280" width="16" height="38" rx="8"/>
      <rect x="92" y="280" width="16" height="38" rx="8"/>
      <rect x="120" y="280" width="16" height="38" rx="8"/>
      <rect x="305" y="280" width="16" height="38" rx="8"/>
      <rect x="333" y="280" width="16" height="38" rx="8"/>
    </g>
    <!-- Grand Elizabeth / Parliament Clocktower -->
    <rect x="172" y="138" width="118" height="232" fill="{SANDSTONE}" stroke="{INK}" stroke-width="6"/>
    <!-- Shadow right half of tower -->
    <rect x="242" y="138" width="48" height="232" fill="#B29463" stroke="none"/>
    <!-- Vertical Gothic ribs -->
    <line x1="194" y1="150" x2="194" y2="365" stroke="{INK}" stroke-width="3"/>
    <line x1="216" y1="150" x2="216" y2="365" stroke="{INK}" stroke-width="3"/>
    <line x1="244" y1="150" x2="244" y2="365" stroke="{INK}" stroke-width="3"/>
    <line x1="266" y1="150" x2="266" y2="365" stroke="{INK}" stroke-width="3"/>
    <!-- Belfry Roof & Spire -->
    <polygon points="164,138 298,138 268,90 194,90" fill="{NAVY}" stroke="{INK}" stroke-width="5"/>
    <polygon points="194,90 268,90 231,26" fill="#2A3E5C" stroke="{INK}" stroke-width="5"/>
    <line x1="231" y1="12" x2="231" y2="30" stroke="{GOLD}" stroke-width="4"/>
    <circle cx="231" cy="26" r="5" fill="{GOLD}" stroke="{INK}" stroke-width="2.5"/>
    <!-- Glowing Clock Dial -->
    <rect x="182" y="150" width="98" height="98" rx="4" fill="#7D5E38" stroke="{INK}" stroke-width="5"/>
    <circle cx="231" cy="199" r="39" fill="{CREAM}" stroke="{INK}" stroke-width="5"/>
    <circle cx="231" cy="199" r="32" fill="none" stroke="{GOLD}" stroke-width="3"/>
    <!-- Clock ticks & hands (10:10) -->
    <line x1="231" y1="164" x2="231" y2="171" stroke="{INK}" stroke-width="3.5"/>
    <line x1="231" y1="227" x2="231" y2="234" stroke="{INK}" stroke-width="3.5"/>
    <line x1="196" y1="199" x2="203" y2="199" stroke="{INK}" stroke-width="3.5"/>
    <line x1="259" y1="199" x2="266" y2="199" stroke="{INK}" stroke-width="3.5"/>
    <line x1="231" y1="199" x2="213" y2="184" stroke="{INK}" stroke-width="5" stroke-linecap="round"/>
    <line x1="231" y1="199" x2="253" y2="181" stroke="{INK}" stroke-width="3.5" stroke-linecap="round"/>
    <circle cx="231" cy="199" r="4.5" fill="{INK}"/>
    <!-- Wrought-iron Parliament Railings Foreground -->
    <g stroke="{INK}" stroke-width="4.5">
      <line x1="15" y1="318" x2="405" y2="335"/>
      <line x1="42" y1="304" x2="42" y2="372"/><line x1="72" y1="305" x2="72" y2="372"/>
      <line x1="102" y1="306" x2="102" y2="372"/><line x1="132" y1="307" x2="132" y2="372"/>
      <line x1="162" y1="308" x2="162" y2="372"/><line x1="192" y1="309" x2="192" y2="372"/>
      <line x1="222" y1="311" x2="222" y2="372"/><line x1="252" y1="312" x2="252" y2="372"/>
      <line x1="282" y1="313" x2="282" y2="372"/><line x1="312" y1="314" x2="312" y2="372"/>
      <line x1="342" y1="316" x2="342" y2="372"/><line x1="372" y1="317" x2="372" y2="372"/>
    </g>
    <!-- Small WSPU Pennant tied to railings -->
    <polygon points="72,318 145,305 138,334 72,334" fill="{PURPLE}" stroke="{INK}" stroke-width="3"/>
    <polygon points="72,324 142,314 140,324 72,329" fill="{CREAM}"/>
    <polygon points="72,329 140,324 138,334 72,334" fill="{GREEN}"/>
  </g>

  <!-- ==================== PANEL 2: TOP-CENTER — PRINCES PARADE TRAM ==================== -->
  <g clip-path="url(#panel_tc)">
    <rect x="380" y="0" width="510" height="390" fill="url(#tc_sky)"/>
    {sunburst_rays(635, 165, 340, 20, GOLD, 0.18)}
    <rect x="380" y="0" width="510" height="390" fill="url(#ts_dots_light)"/>
    <!-- Edinburgh Princes Street Monument & Castle Silhouette -->
    <polygon points="415,280 415,155 440,120 465,155 465,280" fill="#2A1E3B" stroke="{INK}" stroke-width="4"/>
    <polygon points="440,58 426,155 454,155" fill="#2A1E3B" stroke="{INK}" stroke-width="4"/>
    <rect x="750" y="130" width="120" height="160" fill="#4C3559" stroke="{INK}" stroke-width="4"/>
    <!-- Overhead tram wires -->
    <line x1="380" y1="54" x2="885" y2="82" stroke="{INK}" stroke-width="3"/>
    <line x1="380" y1="68" x2="885" y2="96" stroke="{INK}" stroke-width="2" stroke-opacity="0.7"/>
    <!-- Street & Twin Tram Rails -->
    <polygon points="380,285 890,262 890,380 380,380" fill="#5D534D" stroke="{INK}" stroke-width="5"/>
    <line x1="385" y1="336" x2="885" y2="300" stroke="#D5D2CB" stroke-width="4"/>
    <line x1="385" y1="354" x2="885" y2="314" stroke="#D5D2CB" stroke-width="4"/>
    <!-- Iconic Edwardian Double-Decker Tram (3/4 heroic view) -->
    <!-- Trolley Pole -->
    <line x1="650" y1="106" x2="736" y2="75" stroke="{INK}" stroke-width="5"/>
    <circle cx="736" cy="75" r="5" fill="{GOLD}" stroke="{INK}" stroke-width="2.5"/>
    <!-- Shadow under tram -->
    <ellipse cx="640" cy="316" rx="185" ry="18" fill="{INK}" fill-opacity="0.55"/>
    <!-- Tram Upper Deck -->
    <rect x="478" y="108" width="295" height="82" rx="10" fill="{CREAM}" stroke="{INK}" stroke-width="6"/>
    <!-- Upper Deck Side Band (Crimson & Gold) -->
    <rect x="478" y="160" width="295" height="30" fill="{BRICK}" stroke="{INK}" stroke-width="4"/>
    <text x="625" y="181" font-family="{SERIF}" font-weight="700" font-size="16" fill="{AMBER_LIGHT}" text-anchor="middle" letter-spacing="1.4">PRINCES PARADE TRAMWAY</text>
    <!-- Upper Windows -->
    <g fill="#F6D58E" stroke="{INK}" stroke-width="3.5">
      <rect x="494" y="118" width="44" height="36" rx="4"/>
      <rect x="546" y="118" width="44" height="36" rx="4"/>
      <rect x="598" y="118" width="44" height="36" rx="4"/>
      <rect x="650" y="118" width="44" height="36" rx="4"/>
      <rect x="702" y="118" width="54" height="36" rx="4"/>
    </g>
    <!-- Tram Lower Deck -->
    <rect x="472" y="190" width="310" height="106" rx="6" fill="{BRICK}" stroke="{INK}" stroke-width="6"/>
    <rect x="472" y="190" width="310" height="48" fill="#B54935" stroke="{INK}" stroke-width="4"/>
    <!-- Lower Glowing Windows -->
    <g fill="#FFE29A" stroke="{INK}" stroke-width="3.5">
      <rect x="492" y="198" width="48" height="36" rx="3"/>
      <rect x="550" y="198" width="48" height="36" rx="3"/>
      <rect x="608" y="198" width="48" height="36" rx="3"/>
      <rect x="666" y="198" width="48" height="36" rx="3"/>
    </g>
    <!-- Open Rear Boarding Platform + Brass Handrail -->
    <rect x="726" y="192" width="52" height="102" fill="{NAVY}" stroke="{INK}" stroke-width="5"/>
    <line x1="752" y1="192" x2="752" y2="294" stroke="{GOLD}" stroke-width="5"/>
    <!-- Front Brass Headlamp & Cowcatcher -->
    <circle cx="478" cy="264" r="14" fill="{GOLD}" stroke="{INK}" stroke-width="4"/>
    <circle cx="478" cy="264" r="7" fill="{CREAM}"/>
    <polygon points="462,296 492,296 485,314 452,314" fill="{INK}"/>
    <!-- Destination Board (widened so text fits cleanly with margin) -->
    <rect x="518" y="88" width="220" height="24" rx="4" fill="{PURPLE}" stroke="{INK}" stroke-width="4"/>
    <text x="628" y="105" font-family="{SANS}" font-weight="700" font-size="13" fill="{CREAM}" text-anchor="middle" letter-spacing="1">NO. 1909 • PARLIAMENT</text>
    <!-- Bogie Wheels -->
    <g fill="{INK}" stroke="#7A7570" stroke-width="3">
      <circle cx="534" cy="304" r="18"/><circle cx="590" cy="304" r="18"/>
      <circle cx="672" cy="304" r="18"/><circle cx="728" cy="304" r="18"/>
    </g>
  </g>

  <!-- ==================== PANEL 3: TOP-RIGHT — WSPU 1910 MOTORCAR ==================== -->
  <g clip-path="url(#panel_tr)">
    <rect x="860" y="0" width="420" height="385" fill="url(#tr_sky)"/>
    {sunburst_rays(1080, 150, 320, 20, CREAM, 0.22)}
    <rect x="860" y="0" width="420" height="385" fill="url(#ts_dots_dark)"/>
    <!-- Edwardian Row Houses Backdrop with Sash Windows -->
    <rect x="875" y="110" width="130" height="170" fill="{SANDSTONE}" stroke="{INK}" stroke-width="4.5"/>
    <rect x="1005" y="92" width="145" height="188" fill="#C9A875" stroke="{INK}" stroke-width="4.5"/>
    <rect x="1150" y="122" width="120" height="158" fill="{BRICK}" stroke="{INK}" stroke-width="4.5"/>
    <g fill="#F8D892" stroke="{INK}" stroke-width="3">
      <rect x="896" y="132" width="26" height="44"/><rect x="944" y="132" width="26" height="44"/>
      <rect x="1028" y="116" width="28" height="48"/><rect x="1076" y="116" width="28" height="48"/>
      <rect x="1172" y="144" width="26" height="42"/><rect x="1216" y="144" width="26" height="42"/>
    </g>
    <!-- Street Surface -->
    <polygon points="860,260 1280,275 1280,385 860,385" fill="#4B4542" stroke="{INK}" stroke-width="5"/>
    <!-- Car Shadow -->
    <ellipse cx="1072" cy="312" rx="160" ry="19" fill="{INK}" fill-opacity="0.58"/>
    <!-- WSPU 1910 Open-Top Tourer Motorcar -->
    <!-- Rear Folding Hood -->
    <path d="M 1164,194 C 1205,194 1222,222 1218,248 L 1164,248 Z" fill="#2A212C" stroke="{INK}" stroke-width="5"/>
    <!-- Driver Silhouette with Hat, Scarf, Face & Steering Wheel -->
    <line x1="1032" y1="242" x2="1054" y2="216" stroke="{INK}" stroke-width="5"/>
    <ellipse cx="1054" cy="216" rx="5" ry="14" fill="none" stroke="{GOLD}" stroke-width="3.5" transform="rotate(-24 1054 216)"/>
    <circle cx="1074" cy="190" r="17" fill="#F2CAA7" stroke="{INK}" stroke-width="4"/>
    <circle cx="1067" cy="188" r="2.5" fill="{INK}"/>
    <path d="M 1064,196 Q 1070,200 1076,196" fill="none" stroke="{INK}" stroke-width="2.2" stroke-linecap="round"/>
    <ellipse cx="1074" cy="175" rx="28" ry="8" fill="{PURPLE}" stroke="{INK}" stroke-width="4"/>
    <path d="M 1056,174 Q 1074,155 1092,174 Z" fill="{PURPLE_DARK}" stroke="{INK}" stroke-width="4"/>
    <path d="M 1088,198 Q 1122,188 1144,202 Q 1124,214 1088,208 Z" fill="{CREAM}" stroke="{INK}" stroke-width="3"/>
    <path d="M 1054,208 L 1096,208 L 1104,246 L 1046,246 Z" fill="{GREEN}" stroke="{INK}" stroke-width="4"/>
    <!-- Brass Windshield Frame -->
    <line x1="1014" y1="242" x2="1032" y2="178" stroke="{GOLD}" stroke-width="6"/>
    <line x1="1018" y1="242" x2="1036" y2="178" stroke="{INK}" stroke-width="2"/>
    <!-- Main Car Body (WSPU Purple & Cream Trim) -->
    <path d="M 918,242 L 1020,236 L 1030,248 L 1118,248 L 1128,224 L 1206,224 L 1212,284 L 914,284 Z"
          fill="{PURPLE}" stroke="{INK}" stroke-width="6"/>
    <!-- Cream & Green Side Stripe -->
    <rect x="920" y="256" width="286" height="9" fill="{CREAM}" stroke="{INK}" stroke-width="2"/>
    <rect x="920" y="265" width="286" height="9" fill="{GREEN}" stroke="{INK}" stroke-width="2"/>
    <!-- Brass Radiator Grille & Headlamps -->
    <rect x="904" y="228" width="18" height="58" rx="4" fill="{GOLD}" stroke="{INK}" stroke-width="4.5"/>
    <circle cx="905" cy="240" r="14" fill="{AMBER_LIGHT}" stroke="{INK}" stroke-width="4"/>
    <circle cx="905" cy="240" r="7" fill="{CREAM}"/>
    <!-- Curved Mudguards -->
    <path d="M 906,288 Q 954,234 1004,288 L 1126,288 Q 1170,234 1218,288"
          fill="none" stroke="{INK}" stroke-width="11" stroke-linecap="round"/>
    <path d="M 906,288 Q 954,234 1004,288 L 1126,288 Q 1170,234 1218,288"
          fill="none" stroke="#362842" stroke-width="5" stroke-linecap="round"/>
    <!-- Spoked Edwardian Wheels -->
    <g>
      <circle cx="956" cy="296" r="32" fill="{INK}" stroke="{INK}" stroke-width="3"/>
      <circle cx="956" cy="296" r="22" fill="{CREAM}" stroke="{INK}" stroke-width="3.5"/>
      <circle cx="956" cy="296" r="9" fill="{GOLD}" stroke="{INK}" stroke-width="3"/>
      <circle cx="1170" cy="296" r="32" fill="{INK}" stroke="{INK}" stroke-width="3"/>
      <circle cx="1170" cy="296" r="22" fill="{CREAM}" stroke="{INK}" stroke-width="3.5"/>
      <circle cx="1170" cy="296" r="9" fill="{GOLD}" stroke="{INK}" stroke-width="3"/>
    </g>
    <!-- Flying WSPU Pennant Flag on Car -->
    <line x1="1192" y1="224" x2="1208" y2="122" stroke="{INK}" stroke-width="4.5"/>
    <path d="M 1208,124 Q 1165,112 1122,128 L 1128,166 Q 1168,150 1202,162 Z" fill="{PURPLE}" stroke="{INK}" stroke-width="4"/>
    <path d="M 1205,137 Q 1166,125 1124,141 L 1126,153 Q 1167,138 1203,150 Z" fill="{CREAM}"/>
    <path d="M 1203,150 Q 1167,138 1126,153 L 1128,166 Q 1168,150 1202,162 Z" fill="{GREEN}"/>
    <!-- Horn Speech Burst -->
    <polygon points="884,190 916,174 910,196 942,186 924,208 948,216 916,220 904,234 896,214 872,210"
             fill="{GOLD}" stroke="{INK}" stroke-width="3.5"/>
  </g>

  <!-- ==================== PANEL 4: BOTTOM-LEFT — MARCHING SUFFRAGETTES ==================== -->
  <g clip-path="url(#panel_bl)">
    <rect x="0" y="340" width="650" height="380" fill="url(#bl_sky)"/>
    {sunburst_rays(260, 540, 440, 26, AMBER_LIGHT, 0.24)}
    <rect x="0" y="340" width="650" height="380" fill="url(#ts_dots_dark)"/>
    <!-- Giant Flowing Overhead Banner (positioned cleanly below center title plaque & above hats) -->
    <line x1="56" y1="440" x2="56" y2="700" stroke="#4D2E18" stroke-width="8"/>
    <line x1="418" y1="434" x2="418" y2="700" stroke="#4D2E18" stroke-width="8"/>
    <path d="M 56,442 Q 237,424 418,438 L 418,524 Q 237,510 56,528 Z" fill="{CREAM}" stroke="{INK}" stroke-width="5.5"/>
    <path d="M 56,442 Q 237,424 418,438 L 418,458 Q 237,444 56,462 Z" fill="{PURPLE}" stroke="{INK}" stroke-width="2.5"/>
    <path d="M 56,506 Q 237,490 418,504 L 418,524 Q 237,510 56,528 Z" fill="{GREEN}" stroke="{INK}" stroke-width="2.5"/>
    <text x="237" y="492" font-family="{SERIF}" font-weight="900" font-size="31" fill="{INK}" text-anchor="middle" letter-spacing="1.5">VOTES FOR WOMEN</text>

    <!-- Marching Crowd Row Behind (with faces & hats cleanly below banner) -->
    <g stroke="{INK}" stroke-width="4.5">
      <!-- Marcher Back Left -->
      <path d="M 28,708 L 44,610 Q 82,596 118,612 L 132,708 Z" fill="#2A3E5C"/>
      <circle cx="80" cy="574" r="22" fill="#F0C6A2"/>
      <ellipse cx="80" cy="557" rx="38" ry="10" fill="{GREEN}"/><path d="M 56,555 Q 80,534 104,555 Z" fill="{GREEN_DARK}"/>
      <!-- Marcher Back Right -->
      <path d="M 412,708 L 428,608 Q 470,594 508,610 L 524,708 Z" fill="{BRICK}"/>
      <circle cx="468" cy="572" r="22" fill="#E8BA94"/>
      <ellipse cx="468" cy="555" rx="40" ry="10" fill="{PURPLE}"/><path d="M 444,553 Q 468,532 492,553 Z" fill="{PURPLE_DARK}"/>
    </g>
    <!-- Expressive faces for background marchers -->
    <g fill="{INK}">
      <circle cx="72" cy="572" r="2.5"/><circle cx="88" cy="572" r="2.5"/>
      <circle cx="460" cy="570" r="2.5"/><circle cx="476" cy="570" r="2.5"/>
    </g>
    <path d="M 73,583 Q 80,588 87,583" fill="none" stroke="#8C3630" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M 461,581 Q 468,586 475,581" fill="none" stroke="#8C3630" stroke-width="2.5" stroke-linecap="round"/>

    <!-- Hero Foreground Suffragette Leader (Center-Left, cleanly below banner text) -->
    <g stroke="{INK}" stroke-width="5">
      <path d="M 150,710 L 174,600 Q 225,580 278,600 L 304,710 Z" fill="{NAVY}"/>
      <polygon points="208,592 246,592 232,646" fill="{CREAM}"/>
      <polygon points="182,598 208,592 272,710 242,710" fill="{PURPLE}"/>
      <polygon points="194,595 204,593 264,710 254,710" fill="{CREAM}"/>
      <polygon points="203,593 214,593 276,710 264,710" fill="{GREEN}"/>
      <circle cx="204" cy="624" r="13" fill="{PURPLE}"/><circle cx="204" cy="624" r="7" fill="{CREAM}"/><circle cx="204" cy="624" r="3" fill="{GREEN}"/>
      <rect x="216" y="572" width="22" height="22" fill="#F2C9A4"/>
      <ellipse cx="228" cy="552" rx="24" ry="27" fill="#F4CEAC"/>
      <path d="M 202,542 Q 228,522 254,542 Q 250,532 228,530 Q 206,532 202,542 Z" fill="#3B2314"/>
      <ellipse cx="228" cy="532" rx="48" ry="12" fill="{PURPLE_DARK}"/>
      <path d="M 194,528 Q 228,500 262,528 Z" fill="{PURPLE}"/>
      <path d="M 250,516 Q 282,498 288,520 Q 268,524 250,524 Z" fill="{CREAM}" stroke-width="3.5"/>
    </g>
    <circle cx="218" cy="550" r="3" fill="{INK}"/><circle cx="238" cy="550" r="3" fill="{INK}"/>
    <path d="M 212,543 Q 218,540 224,543" fill="none" stroke="{INK}" stroke-width="2.5"/>
    <path d="M 232,543 Q 238,540 244,543" fill="none" stroke="{INK}" stroke-width="2.5"/>
    <path d="M 220,564 Q 228,570 238,564" fill="none" stroke="#8C3630" stroke-width="3" stroke-linecap="round"/>

    <!-- Second Foreground Marcher + Unobstructed Raised Placard -->
    <g stroke="{INK}" stroke-width="4.5">
      <path d="M 294,710 L 312,612 Q 354,598 394,614 L 410,710 Z" fill="{GREEN_DARK}"/>
      <polygon points="322,608 342,604 388,710 364,710" fill="{CREAM}"/>
      <circle cx="354" cy="574" r="22" fill="#F2C8A0"/>
      <ellipse cx="354" cy="557" rx="36" ry="10" fill="{AMBER}"/>
      <path d="M 332,555 Q 354,536 376,555 Z" fill="#C97E28"/>
      <!-- Raised placard positioned cleanly below title shield -->
      <line x1="528" y1="502" x2="528" y2="700" stroke="#4D2E18" stroke-width="7"/>
      <rect x="466" y="454" width="122" height="66" rx="4" fill="{GOLD}" stroke="{INK}" stroke-width="5"/>
      <text x="527" y="484" font-family="{SERIF}" font-weight="900" font-size="20" fill="{INK}" text-anchor="middle" stroke="none">GUDE</text>
      <text x="527" y="508" font-family="{SERIF}" font-weight="900" font-size="20" fill="{PURPLE_DARK}" text-anchor="middle" stroke="none">CAUSE!</text>
    </g>
    <circle cx="346" cy="572" r="2.6" fill="{INK}"/><circle cx="362" cy="572" r="2.6" fill="{INK}"/>
    <path d="M 347,584 Q 354,589 361,584" fill="none" stroke="#8C3630" stroke-width="2.5" stroke-linecap="round"/>
  </g>

  <!-- ==================== PANEL 5: BOTTOM-RIGHT — COBBLESTONE STREET & GASLAMP ==================== -->
  <g clip-path="url(#panel_br)">
    <rect x="605" y="365" width="675" height="355" fill="url(#br_sky)"/>
    <rect x="605" y="365" width="675" height="355" fill="url(#ts_dots_dark)"/>
    <!-- Perspective Edwardian Street Facades -->
    <polygon points="615,380 860,440 860,600 615,660" fill="{BRICK}" stroke="{INK}" stroke-width="5"/>
    <polygon points="1265,380 990,445 990,600 1265,670" fill="{SANDSTONE_DARK}" stroke="{INK}" stroke-width="5"/>
    <!-- Warm Glowing Shopfront Windows with Sash Mullions -->
    <polygon points="650,475 745,495 745,575 650,592" fill="{AMBER_LIGHT}" stroke="{INK}" stroke-width="4"/>
    <line x1="697" y1="485" x2="697" y2="583" stroke="{INK}" stroke-width="3"/>
    <line x1="650" y1="534" x2="745" y2="536" stroke="{INK}" stroke-width="3"/>
    <polygon points="770,502 835,515 835,575 770,584" fill="#F8D27A" stroke="{INK}" stroke-width="4"/>
    <line x1="802" y1="508" x2="802" y2="579" stroke="{INK}" stroke-width="3"/>
    <polygon points="1030,506 1110,492 1110,580 1030,586" fill="{AMBER_LIGHT}" stroke="{INK}" stroke-width="4"/>
    <line x1="1070" y1="499" x2="1070" y2="583" stroke="{INK}" stroke-width="3"/>
    <!-- Poster pasted on wall with crisp mini typography -->
    <polygon points="1138,488 1228,472 1228,582 1138,590" fill="{CREAM}" stroke="{INK}" stroke-width="4"/>
    <polygon points="1138,488 1228,472 1228,498 1138,512" fill="{PURPLE}"/>
    <polygon points="1138,566 1228,558 1228,582 1138,590" fill="{GREEN}"/>
    <text x="1183" y="544" font-family="{SERIF}" font-weight="900" font-size="16" fill="{INK}" text-anchor="middle" transform="rotate(-7 1183 544)">VOTES!</text>
    <!-- Cobblestone Road in perspective -->
    <polygon points="860,600 990,600 1245,710 615,710" fill="#5A534E" stroke="{INK}" stroke-width="5"/>
    <g stroke="{INK}" stroke-width="2.5" stroke-opacity="0.55">
      <line x1="842" y1="622" x2="1015" y2="622"/>
      <line x1="800" y1="646" x2="1075" y2="646"/>
      <line x1="742" y1="674" x2="1150" y2="674"/>
      <line x1="925" y1="600" x2="925" y2="710"/>
      <line x1="885" y1="600" x2="770" y2="710"/>
      <line x1="965" y1="600" x2="1085" y2="710"/>
    </g>
    <!-- Distant Bobby Silhouette in Mist -->
    <g fill="{NAVY}" stroke="{INK}" stroke-width="3">
      <ellipse cx="928" cy="544" rx="10" ry="13"/>
      <path d="M 914,557 L 942,557 L 946,610 L 910,610 Z"/>
    </g>
    <!-- Iconic Red Royal Mail Pillar Box (Right Foreground) -->
    <g stroke="{INK}" stroke-width="4.5">
      <rect x="1095" y="552" width="66" height="148" rx="4" fill="{CRIMSON}"/>
      <ellipse cx="1128" cy="554" rx="38" ry="16" fill="#9E141B"/>
      <rect x="1108" y="576" width="40" height="12" rx="3" fill="{INK}"/>
      <text x="1128" y="618" font-family="{SERIF}" font-weight="700" font-size="16" fill="{GOLD}" text-anchor="middle" stroke="none">E VII R</text>
      <!-- Fluttering white Votes for Women leaflets poking out -->
      <polygon points="1114,578 1136,564 1142,580 1118,586" fill="{CREAM}" stroke-width="2.5"/>
      <polygon points="1128,582 1152,572 1154,588 1130,590" fill="{PURPLE_LIGHT}" stroke-width="2.5"/>
    </g>
    <!-- Tall Cast-Iron Glowing Gaslamp (Center-Right) -->
    <circle cx="1012" cy="442" r="56" fill="{AMBER_LIGHT}" fill-opacity="0.34"/>
    <circle cx="1012" cy="442" r="30" fill="#FFF2B8" fill-opacity="0.62"/>
    <rect x="1005" y="468" width="14" height="240" fill="#1E2028" stroke="{INK}" stroke-width="4"/>
    <line x1="990" y1="484" x2="1034" y2="484" stroke="{INK}" stroke-width="5"/>
    <polygon points="992,424 1032,424 1025,468 999,468" fill="#FFF3C4" stroke="{INK}" stroke-width="4.5"/>
    <polygon points="986,424 1038,424 1012,402" fill="#1E2028" stroke="{INK}" stroke-width="4"/>
  </g>

  <!-- ==================== CRISP GTA PANEL GUTTER OUTLINES ==================== -->
  <g fill="none" stroke="{INK}" stroke-width="12" stroke-linejoin="miter">
    <polygon points="18,18 410,18 378,365 18,342"/>
    <polygon points="424,18 854,18 874,344 392,366"/>
    <polygon points="868,18 1262,18 1262,364 888,344"/>
    <polygon points="18,358 632,380 598,702 18,702"/>
    <polygon points="646,380 1262,380 1262,702 612,702"/>
  </g>

  <!-- ==================== CENTER GTA TITLE EMBLEM ==================== -->
  <g filter="url(#ts_shadow)">
    <!-- Outer Comic Ink Shield Plaque -->
    <polygon points="274,274 1006,274 1030,356 996,426 284,426 250,356"
             fill="{INK}" stroke="{CREAM}" stroke-width="4"/>
    <!-- WSPU Tricolour Ribbon Stripes -->
    <polygon points="282,284 998,284 1004,300 276,300" fill="{PURPLE}"/>
    <polygon points="276,300 1004,300 1018,356 990,400 290,400 262,356" fill="{CREAM}"/>
    <polygon points="290,400 990,400 982,416 298,416" fill="{GREEN}"/>
    <!-- Main Title Typography -->
    <text x="640" y="357" font-family="{SERIF}" font-weight="900" font-size="66" fill="{INK}"
          text-anchor="middle" letter-spacing="4">DEEDS NOT WORDS</text>
    <!-- Year & City Subtitle Pill (generous width so text fits with clear margin) -->
    <rect x="394" y="366" width="492" height="30" rx="5" fill="{INK}"/>
    <text x="640" y="388" font-family="{SERIF}" font-weight="700" font-size="20" fill="{GOLD}"
          text-anchor="middle" letter-spacing="3.5">1909 • EDINBURGH &amp; LONDON</text>
  </g>

  <!-- Subtle aged lithograph paper grain overlay -->
  <rect width="1280" height="720" fill="transparent" filter="url(#ts_grain)" pointer-events="none"/>
</svg>"""


# ---------------------------------------------------------------------------
# PORTRAIT FRAME HELPER (512x512)
# ---------------------------------------------------------------------------
def portrait_nameplate(name: str, role: str, accent: str) -> str:
    return f"""
    <g>
      <rect x="24" y="418" width="464" height="72" rx="6" fill="{INK}" stroke="{CREAM}" stroke-width="3.5"/>
      <rect x="30" y="424" width="14" height="60" rx="2" fill="{accent}"/>
      <rect x="468" y="424" width="14" height="60" rx="2" fill="{accent}"/>
      <text x="256" y="455" font-family="{SERIF}" font-weight="900" font-size="27" fill="{CREAM}"
            text-anchor="middle" letter-spacing="1.6">{name}</text>
      <text x="256" y="479" font-family="{SANS}" font-weight="700" font-size="14" fill="{GOLD}"
            text-anchor="middle" letter-spacing="2.8">{role}</text>
    </g>
    <!-- Outer GTA Portrait Frame -->
    <rect x="10" y="10" width="492" height="492" rx="10" fill="none" stroke="{INK}" stroke-width="14"/>
    <rect x="16" y="16" width="480" height="480" rx="6" fill="none" stroke="{CREAM}" stroke-width="2.5" stroke-opacity="0.7"/>
    """


# ---------------------------------------------------------------------------
# 2. PORTRAIT: EMMELINE PANKHURST (512x512)
# ---------------------------------------------------------------------------
def svg_portrait_pankhurst() -> str:
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  {shared_defs("pk")}
  <defs>
    <clipPath id="pk_clip"><rect x="14" y="14" width="484" height="484" rx="8"/></clipPath>
    <radialGradient id="pk_bg" cx="50%" cy="42%" r="65%">
      <stop offset="0%" stop-color="#FFE090"/>
      <stop offset="52%" stop-color="{PURPLE_LIGHT}"/>
      <stop offset="100%" stop-color="{PURPLE_DARK}"/>
    </radialGradient>
  </defs>

  <g clip-path="url(#pk_clip)">
    <rect width="512" height="512" fill="url(#pk_bg)"/>
    {sunburst_rays(256, 220, 380, 22, GOLD, 0.25)}
    <rect width="512" height="512" fill="url(#pk_dots_dark)"/>

    <!-- Subtle Parliament Silhouette in Background -->
    <path d="M 16,385 L 105,385 L 116,248 L 138,195 L 160,248 L 168,385 L 496,385 L 496,498 L 16,498 Z"
          fill="{PURPLE_DARK}" fill-opacity="0.45"/>

    <!-- Shoulders & Edwardian Tailored Jacket -->
    <path d="M 74,470 C 86,356 146,326 256,326 C 366,326 426,356 438,470 Z"
          fill="#22192B" stroke="{INK}" stroke-width="6"/>
    <!-- Jacket Lapels & Shade -->
    <path d="M 184,328 L 256,435 L 146,435 Z" fill="#352544" stroke="{INK}" stroke-width="4.5"/>
    <path d="M 328,328 L 256,435 L 366,435 Z" fill="#352544" stroke="{INK}" stroke-width="4.5"/>
    <!-- High-Neck Edwardian Lace Blouse -->
    <path d="M 214,306 L 298,306 L 288,390 L 256,430 L 224,390 Z" fill="{CREAM}" stroke="{INK}" stroke-width="5"/>
    <path d="M 224,332 Q 256,348 288,332" fill="none" stroke="#C5B99F" stroke-width="3"/>
    <path d="M 226,354 Q 256,370 286,354" fill="none" stroke="#C5B99F" stroke-width="3"/>
    <!-- Brooch at Collar -->
    <ellipse cx="256" cy="336" rx="11" ry="8" fill="{GOLD}" stroke="{INK}" stroke-width="3"/>
    <circle cx="256" cy="336" r="4" fill="{PURPLE}"/>

    <!-- Diagonal WSPU Purple-White-Green Sash -->
    <polygon points="154,338 190,328 334,470 294,470" fill="{PURPLE}" stroke="{INK}" stroke-width="4"/>
    <polygon points="168,334 182,331 322,470 308,470" fill="{CREAM}"/>
    <polygon points="181,331 196,328 338,470 322,470" fill="{GREEN}"/>
    <!-- WSPU Rosette -->
    <circle cx="192" cy="378" r="22" fill="{PURPLE}" stroke="{INK}" stroke-width="4"/>
    <circle cx="192" cy="378" r="13" fill="{CREAM}" stroke="{INK}" stroke-width="3"/>
    <circle cx="192" cy="378" r="6" fill="{GREEN}"/>

    <!-- Neck & Shadow -->
    <path d="M 228,282 L 284,282 L 288,324 L 224,324 Z" fill="#ECC09C" stroke="{INK}" stroke-width="5"/>
    <path d="M 228,286 Q 256,306 284,286 L 284,302 Q 256,318 228,302 Z" fill="#C99672"/>

    <!-- Back Hair Bun -->
    <ellipse cx="186" cy="240" rx="26" ry="30" fill="#4B3B38" stroke="{INK}" stroke-width="5"/>
    <ellipse cx="326" cy="240" rx="26" ry="30" fill="#4B3B38" stroke="{INK}" stroke-width="5"/>

    <!-- Face (Cel-Shaded Edwardian Portrait) -->
    <path d="M 192,202 C 190,264 218,304 256,304 C 294,304 322,264 320,202 C 318,162 292,144 256,144 C 220,144 194,162 192,202 Z"
          fill="#F5D0B1" stroke="{INK}" stroke-width="5.5"/>
    <!-- Right-side Cel Shadow -->
    <path d="M 278,150 C 312,162 320,198 318,224 C 314,268 286,300 256,302 C 276,288 292,256 292,216 C 292,184 286,162 278,150 Z"
          fill="#DFAC88"/>
    <!-- Cheek highlights -->
    <ellipse cx="220" cy="242" rx="14" ry="8" fill="#E89A8A" fill-opacity="0.35"/>
    <ellipse cx="290" cy="242" rx="14" ry="8" fill="#D88878" fill-opacity="0.30"/>

    <!-- Wavy Edwardian Hair Frame (Streaked Silver-Dark Brown) -->
    <path d="M 186,214 C 186,158 220,136 256,136 C 292,136 326,158 326,214 C 314,186 286,174 256,178 C 226,174 198,186 186,214 Z"
          fill="#4A3A38" stroke="{INK}" stroke-width="5"/>
    <path d="M 206,164 Q 232,150 256,164 Q 280,150 306,164" fill="none" stroke="#A69A98" stroke-width="4" stroke-linecap="round"/>

    <!-- Determined Eyes, Brows, Nose & Mouth -->
    <path d="M 212,208 Q 228,200 242,207" fill="none" stroke="{INK}" stroke-width="4" stroke-linecap="round"/>
    <path d="M 270,207 Q 284,200 300,208" fill="none" stroke="{INK}" stroke-width="4" stroke-linecap="round"/>
    <!-- Eyes -->
    <ellipse cx="227" cy="222" rx="11" ry="7" fill="{CREAM}" stroke="{INK}" stroke-width="3"/>
    <circle cx="228" cy="222" r="4.5" fill="#2A3E5C"/><circle cx="229.5" cy="220.5" r="1.6" fill="{CREAM}"/>
    <ellipse cx="285" cy="222" rx="11" ry="7" fill="{CREAM}" stroke="{INK}" stroke-width="3"/>
    <circle cx="284" cy="222" r="4.5" fill="#2A3E5C"/><circle cx="285.5" cy="220.5" r="1.6" fill="{CREAM}"/>
    <!-- Nose -->
    <path d="M 256,214 L 252,244 Q 256,249 264,244" fill="none" stroke="{INK}" stroke-width="3.2" stroke-linecap="round"/>
    <!-- Resolute Mouth -->
    <path d="M 237,266 Q 256,261 275,266" fill="none" stroke="#8C3032" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M 244,272 Q 256,277 268,272" fill="none" stroke="#C06B66" stroke-width="2.5" stroke-linecap="round"/>

    <!-- Iconic Edwardian Wide-Brim Plumed Hat -->
    <ellipse cx="256" cy="144" rx="142" ry="34" fill="{PURPLE_DARK}" stroke="{INK}" stroke-width="6"/>
    <ellipse cx="256" cy="140" rx="126" ry="22" fill="{PURPLE}" stroke="{INK}" stroke-width="3"/>
    <!-- Crown & Satin Ribbon -->
    <path d="M 184,136 C 188,82 220,66 256,66 C 292,66 324,82 328,136 Z"
          fill="{PURPLE}" stroke="{INK}" stroke-width="6"/>
    <path d="M 186,120 Q 256,136 326,120 L 328,136 Q 256,152 184,136 Z" fill="{GREEN}" stroke="{INK}" stroke-width="4"/>
    <!-- Dramatic White & Purple Ostrich Plumes -->
    <path d="M 294,94 C 344,44 406,66 392,118 C 368,100 336,104 306,118 Z"
          fill="{CREAM}" stroke="{INK}" stroke-width="4.5"/>
    <path d="M 278,86 C 318,46 364,46 368,84 C 344,78 318,86 294,104 Z"
          fill="{PURPLE_LIGHT}" stroke="{INK}" stroke-width="4"/>
  </g>
  {portrait_nameplate("EMMELINE PANKHURST", "WSPU FOUNDER • DEEDS NOT WORDS", PURPLE)}
  <rect width="512" height="512" fill="transparent" filter="url(#pk_grain)" pointer-events="none"/>
</svg>"""


# ---------------------------------------------------------------------------
# 3. PORTRAIT: DR ELSIE INGLIS (512x512)
# ---------------------------------------------------------------------------
def svg_portrait_inglis() -> str:
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  {shared_defs("ig")}
  <defs>
    <clipPath id="ig_clip"><rect x="14" y="14" width="484" height="484" rx="8"/></clipPath>
    <radialGradient id="ig_bg" cx="50%" cy="40%" r="68%">
      <stop offset="0%" stop-color="#FFF5DC"/>
      <stop offset="58%" stop-color="#60A87A"/>
      <stop offset="100%" stop-color="{GREEN_DARK}"/>
    </radialGradient>
  </defs>

  <g clip-path="url(#ig_clip)">
    <rect width="512" height="512" fill="url(#ig_bg)"/>
    {sunburst_rays(256, 215, 360, 20, CREAM, 0.24)}
    <rect width="512" height="512" fill="url(#ig_dots_dark)"/>

    <!-- Edinburgh Sandstone Arch Backdrop -->
    <path d="M 48,440 L 48,180 C 48,70 464,70 464,180 L 464,440 L 414,440 L 414,190 C 414,120 98,120 98,190 L 98,440 Z"
          fill="{SANDSTONE}" fill-opacity="0.58" stroke="{INK}" stroke-width="4.5"/>

    <!-- Doctor's Edwardian Coat & Shoulders -->
    <path d="M 78,470 C 90,354 148,324 256,324 C 364,324 422,354 434,470 Z"
          fill="#2B4B3E" stroke="{INK}" stroke-width="6"/>
    <!-- Crisp Cream Physician Over-Collar / Lapels -->
    <path d="M 164,328 L 256,442 L 194,452 L 136,386 Z" fill="{CREAM}" stroke="{INK}" stroke-width="4.5"/>
    <path d="M 348,328 L 256,442 L 318,452 L 376,386 Z" fill="{CREAM}" stroke="{INK}" stroke-width="4.5"/>
    <!-- Edwardian High-Collar Blouse -->
    <path d="M 218,308 L 294,308 L 284,405 L 256,440 L 228,405 Z" fill="#F4EDE0" stroke="{INK}" stroke-width="4.5"/>
    <!-- Brass/Dark Stethoscope Draped Around Collar -->
    <path d="M 186,334 C 176,386 196,420 218,422" fill="none" stroke="{INK}" stroke-width="7" stroke-linecap="round"/>
    <circle cx="218" cy="422" r="12" fill="{GOLD}" stroke="{INK}" stroke-width="3.5"/>
    <!-- NUWSS Suffragist Green-White-Red Rosette & Ribbon -->
    <polygon points="310,368 338,368 346,436 324,424 302,436" fill="{CRIMSON}" stroke="{INK}" stroke-width="3.5"/>
    <polygon points="318,368 330,368 334,430 314,430" fill="{CREAM}"/>
    <circle cx="324" cy="368" r="22" fill="{GREEN}" stroke="{INK}" stroke-width="4"/>
    <circle cx="324" cy="368" r="13" fill="{CREAM}" stroke="{INK}" stroke-width="3"/>
    <circle cx="324" cy="368" r="6" fill="{CRIMSON}"/>

    <!-- Neck -->
    <path d="M 228,282 L 284,282 L 288,324 L 224,324 Z" fill="#ECC09C" stroke="{INK}" stroke-width="5"/>
    <path d="M 228,288 Q 256,306 284,288 L 284,302 Q 256,316 228,302 Z" fill="#C99672"/>

    <!-- Edwardian Upswept Hair (Warm Chestnut with Top Bun) -->
    <ellipse cx="256" cy="96" rx="52" ry="30" fill="#5A3926" stroke="{INK}" stroke-width="5.5"/>
    <path d="M 176,204 C 172,130 208,104 256,104 C 304,104 340,130 336,204 C 334,238 320,256 306,256 L 206,256 C 192,256 178,238 176,204 Z"
          fill="#6C452E" stroke="{INK}" stroke-width="5.5"/>

    <!-- Face -->
    <path d="M 192,196 C 190,262 218,302 256,302 C 294,302 322,262 320,196 C 318,156 292,138 256,138 C 220,138 194,156 192,196 Z"
          fill="#F6D4B6" stroke="{INK}" stroke-width="5.5"/>
    <!-- Cel Shading -->
    <path d="M 280,146 C 314,160 320,194 318,224 C 314,266 286,298 256,300 C 276,284 294,254 294,214 C 294,180 288,158 280,146 Z"
          fill="#E0AF8C"/>
    <!-- Hair Part & Waves Over Forehead -->
    <path d="M 188,194 C 194,146 224,132 256,144 C 288,132 318,146 324,194 C 304,168 278,164 256,154 C 234,164 208,168 188,194 Z"
          fill="#5A3926" stroke="{INK}" stroke-width="4.5"/>
    <path d="M 206,146 Q 232,136 254,148" fill="none" stroke="#8C6044" stroke-width="3.5" stroke-linecap="round"/>

    <!-- Kind, Intelligent Eyes & Brows -->
    <path d="M 210,198 Q 226,192 242,198" fill="none" stroke="{INK}" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M 270,198 Q 286,192 302,198" fill="none" stroke="{INK}" stroke-width="3.5" stroke-linecap="round"/>
    <ellipse cx="226" cy="216" rx="10" ry="7" fill="{CREAM}" stroke="{INK}" stroke-width="2.8"/>
    <circle cx="227" cy="216" r="4.5" fill="#2A5440"/><circle cx="228.5" cy="214.5" r="1.5" fill="{CREAM}"/>
    <ellipse cx="286" cy="216" rx="10" ry="7" fill="{CREAM}" stroke="{INK}" stroke-width="2.8"/>
    <circle cx="285" cy="216" r="4.5" fill="#2A5440"/><circle cx="286.5" cy="214.5" r="1.5" fill="{CREAM}"/>

    <!-- Iconic Gold Wire Edwardian Spectacles -->
    <g fill="#E8F6FF" fill-opacity="0.22" stroke="{GOLD}" stroke-width="4">
      <circle cx="226" cy="216" r="21"/>
      <circle cx="286" cy="216" r="21"/>
    </g>
    <g fill="none" stroke="{INK}" stroke-width="1.6">
      <circle cx="226" cy="216" r="22.5"/>
      <circle cx="286" cy="216" r="22.5"/>
    </g>
    <path d="M 247,214 Q 256,208 265,214" fill="none" stroke="{GOLD}" stroke-width="4"/>
    <line x1="194" y1="212" x2="205" y2="215" stroke="{GOLD}" stroke-width="3.5"/>
    <line x1="307" y1="215" x2="318" y2="212" stroke="{GOLD}" stroke-width="3.5"/>
    <!-- Subtle lens glints -->
    <line x1="214" y1="205" x2="222" y2="200" stroke="{CREAM}" stroke-width="2.5" stroke-linecap="round"/>
    <line x1="274" y1="205" x2="282" y2="200" stroke="{CREAM}" stroke-width="2.5" stroke-linecap="round"/>

    <!-- Nose & Warm Confident Smile -->
    <path d="M 256,214 L 253,242 Q 257,247 263,242" fill="none" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>
    <path d="M 236,262 Q 256,274 276,262" fill="none" stroke="#99423E" stroke-width="4.2" stroke-linecap="round"/>
  </g>
  {portrait_nameplate("DR ELSIE INGLIS", "SCOTTISH SUFFRAGIST • NUWSS", GREEN)}
  <rect width="512" height="512" fill="transparent" filter="url(#ig_grain)" pointer-events="none"/>
</svg>"""


# ---------------------------------------------------------------------------
# 4. PORTRAIT: MARION WALLACE DUNLOP (512x512)
# ---------------------------------------------------------------------------
def svg_portrait_dunlop() -> str:
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  {shared_defs("dn")}
  <defs>
    <clipPath id="dn_clip"><rect x="14" y="14" width="484" height="484" rx="8"/></clipPath>
    <linearGradient id="dn_bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="{PURPLE}"/>
      <stop offset="50%" stop-color="#356C56"/>
      <stop offset="100%" stop-color="{AMBER}"/>
    </linearGradient>
  </defs>

  <g clip-path="url(#dn_clip)">
    <rect width="512" height="512" fill="url(#dn_bg)"/>
    {sunburst_rays(256, 220, 360, 18, CREAM, 0.2)}
    <rect width="512" height="512" fill="url(#dn_dots_dark)"/>

    <!-- Arts & Crafts Scottish Thistle Ornamental Motif (Left & Right) -->
    <g stroke="{INK}" stroke-width="3.5" opacity="0.72">
      <path d="M 68,260 Q 74,210 88,165" fill="none" stroke="{GREEN_LIGHT}" stroke-width="6"/>
      <ellipse cx="88" cy="156" rx="18" ry="15" fill="{GREEN_DARK}"/>
      <path d="M 70,152 L 66,130 L 80,142 L 88,122 L 96,142 L 110,130 L 106,152 Z" fill="{PURPLE_LIGHT}"/>
      <path d="M 442,268 Q 436,216 422,170" fill="none" stroke="{GREEN_LIGHT}" stroke-width="6"/>
      <ellipse cx="422" cy="162" rx="18" ry="15" fill="{GREEN_DARK}"/>
      <path d="M 404,158 L 400,136 L 414,148 L 422,128 L 430,148 L 444,136 L 440,158 Z" fill="{PURPLE_LIGHT}"/>
    </g>

    <!-- Flowing Edwardian Artist's Coat & Scarf -->
    <path d="M 76,472 C 92,356 146,326 256,326 C 366,326 420,356 436,472 Z"
          fill="#4A245C" stroke="{INK}" stroke-width="6"/>
    <!-- Flowing Emerald & Cream Artist's Scarf -->
    <path d="M 188,314 Q 256,356 324,314 L 348,370 Q 256,412 164,370 Z"
          fill="{GREEN}" stroke="{INK}" stroke-width="5"/>
    <path d="M 206,338 Q 256,368 306,338" fill="none" stroke="{CREAM}" stroke-width="6"/>
    <path d="M 218,374 L 182,456 L 236,464 L 256,384 Z" fill="{GREEN_DARK}" stroke="{INK}" stroke-width="4.5"/>

    <!-- Rolled Banner Scroll & Artist Brush Held in Foreground Right -->
    <g transform="translate(342,354) rotate(-14)">
      <rect x="-12" y="-44" width="28" height="118" rx="8" fill="{CREAM}" stroke="{INK}" stroke-width="4.5"/>
      <rect x="-12" y="-12" width="28" height="16" fill="{PURPLE}" stroke="{INK}" stroke-width="3"/>
      <rect x="-12" y="14" width="28" height="16" fill="{GREEN}" stroke="{INK}" stroke-width="3"/>
      <ellipse cx="2" cy="-44" rx="14" ry="6" fill="#D5C6A5" stroke="{INK}" stroke-width="3.5"/>
    </g>
    <!-- Paintbrush -->
    <g transform="translate(384,344) rotate(18)">
      <rect x="-4" y="-36" width="8" height="112" rx="3" fill="#B8762C" stroke="{INK}" stroke-width="3.5"/>
      <rect x="-6" y="-48" width="12" height="15" fill="#C9C4BA" stroke="{INK}" stroke-width="3"/>
      <path d="M -6,-48 Q 0,-74 6,-48 Z" fill="{PURPLE}" stroke="{INK}" stroke-width="3.5"/>
    </g>

    <!-- Neck -->
    <path d="M 228,284 L 284,284 L 288,324 L 224,324 Z" fill="#ECC09C" stroke="{INK}" stroke-width="5"/>
    <path d="M 228,290 Q 256,308 284,290 L 284,304 Q 256,318 228,304 Z" fill="#C99672"/>

    <!-- Flowing Auburn/Dark Hair Behind -->
    <path d="M 178,224 C 174,158 212,126 256,126 C 300,126 338,158 334,224 C 332,272 314,292 296,292 L 216,292 C 198,292 180,272 178,224 Z"
          fill="#4A271E" stroke="{INK}" stroke-width="5.5"/>

    <!-- Face -->
    <path d="M 194,198 C 192,262 220,302 256,302 C 292,302 320,262 318,198 C 316,158 292,140 256,140 C 220,140 196,158 194,198 Z"
          fill="#F7D4B8" stroke="{INK}" stroke-width="5.5"/>
    <!-- Cel Shadow -->
    <path d="M 282,148 C 312,162 318,196 316,224 C 312,266 286,298 256,300 C 276,284 294,254 294,214 C 294,182 288,160 282,148 Z"
          fill="#E1B08E"/>
    <!-- Swept Hair Fringe -->
    <path d="M 190,198 C 198,156 232,142 268,146 C 296,150 314,166 320,196 C 296,174 268,166 236,172 C 214,176 200,186 190,198 Z"
          fill="#4A271E" stroke="{INK}" stroke-width="4.5"/>

    <!-- Expressive Bold Artistic Eyes & Slight Smirk -->
    <path d="M 212,206 Q 228,197 242,206" fill="none" stroke="{INK}" stroke-width="4" stroke-linecap="round"/>
    <path d="M 270,206 Q 284,197 300,206" fill="none" stroke="{INK}" stroke-width="4" stroke-linecap="round"/>
    <ellipse cx="227" cy="221" rx="11" ry="7.5" fill="{CREAM}" stroke="{INK}" stroke-width="3"/>
    <circle cx="229" cy="221" r="4.8" fill="#4A2D1E"/><circle cx="230.5" cy="219.5" r="1.7" fill="{CREAM}"/>
    <ellipse cx="285" cy="221" rx="11" ry="7.5" fill="{CREAM}" stroke="{INK}" stroke-width="3"/>
    <circle cx="286" cy="221" r="4.8" fill="#4A2D1E"/><circle cx="287.5" cy="219.5" r="1.7" fill="{CREAM}"/>
    <path d="M 256,214 L 252,243 Q 257,248 264,243" fill="none" stroke="{INK}" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M 238,266 Q 258,274 276,262" fill="none" stroke="#9B3736" stroke-width="4.2" stroke-linecap="round"/>

    <!-- Stylish Jaunty Velvet Artist's Beret with WSPU Pin -->
    <path d="M 164,166 C 154,104 222,74 294,88 C 350,98 360,148 320,168 C 282,148 218,144 164,166 Z"
          fill="{PURPLE_DARK}" stroke="{INK}" stroke-width="6"/>
    <path d="M 184,132 C 212,96 276,90 326,114" fill="none" stroke="{PURPLE_LIGHT}" stroke-width="6" stroke-linecap="round"/>
    <!-- Beret Stem & Tricolour Badge -->
    <path d="M 264,84 Q 272,66 286,70" fill="none" stroke="{INK}" stroke-width="5" stroke-linecap="round"/>
    <circle cx="212" cy="134" r="14" fill="{GOLD}" stroke="{INK}" stroke-width="3.5"/>
    <circle cx="212" cy="134" r="7" fill="{GREEN}"/>
  </g>
  {portrait_nameplate("MARION WALLACE DUNLOP", "SCOTTISH ARTIST • SUFFRAGETTE", AMBER)}
  <rect width="512" height="512" fill="transparent" filter="url(#dn_grain)" pointer-events="none"/>
</svg>"""


# ---------------------------------------------------------------------------
# 5. PORTRAIT: INSPECTOR MACLEOD (512x512)
# ---------------------------------------------------------------------------
def svg_portrait_macleod() -> str:
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  {shared_defs("mc")}
  <defs>
    <clipPath id="mc_clip"><rect x="14" y="14" width="484" height="484" rx="8"/></clipPath>
    <radialGradient id="mc_bg" cx="50%" cy="42%" r="65%">
      <stop offset="0%" stop-color="#F7C772"/>
      <stop offset="55%" stop-color="#39527A"/>
      <stop offset="100%" stop-color="#141E33"/>
    </radialGradient>
  </defs>

  <g clip-path="url(#mc_clip)">
    <rect width="512" height="512" fill="url(#mc_bg)"/>
    {sunburst_rays(256, 224, 360, 22, AMBER_LIGHT, 0.22)}
    <rect width="512" height="512" fill="url(#mc_dots_dark)"/>

    <!-- Glowing Edwardian Gaslamp Silhouette in Background Left -->
    <circle cx="94" cy="166" r="46" fill="{AMBER_LIGHT}" fill-opacity="0.32"/>
    <rect x="89" y="182" width="10" height="220" fill="#182133" stroke="{INK}" stroke-width="3"/>
    <polygon points="80,152 108,152 103,182 85,182" fill="#FFF1BD" stroke="{INK}" stroke-width="3.5"/>
    <polygon points="74,152 114,152 94,134" fill="#182133" stroke="{INK}" stroke-width="3"/>

    <!-- Broad Navy Edwardian Constabulary Tunic -->
    <path d="M 62,472 C 74,352 140,322 256,322 C 372,322 438,352 450,472 Z"
          fill="{NAVY}" stroke="{INK}" stroke-width="6"/>
    <!-- Standing Uniform Collar & Silver Chevrons/Buttons -->
    <rect x="210" y="314" width="92" height="36" rx="4" fill="#141F35" stroke="{INK}" stroke-width="5"/>
    <text x="256" y="338" font-family="{SANS}" font-weight="700" font-size="15" fill="#D9E2EC" text-anchor="middle" letter-spacing="3">E•1909</text>
    <!-- Center Tunic Placket & Silver Buttons -->
    <line x1="256" y1="350" x2="256" y2="465" stroke="{INK}" stroke-width="5"/>
    <circle cx="240" cy="374" r="7" fill="#DCE3EB" stroke="{INK}" stroke-width="3"/>
    <circle cx="272" cy="374" r="7" fill="#DCE3EB" stroke="{INK}" stroke-width="3"/>
    <circle cx="240" cy="404" r="7" fill="#DCE3EB" stroke="{INK}" stroke-width="3"/>
    <circle cx="272" cy="404" r="7" fill="#DCE3EB" stroke="{INK}" stroke-width="3"/>
    <!-- Epaulettes -->
    <rect x="116" y="330" width="66" height="16" rx="6" fill="#2B3F66" stroke="{INK}" stroke-width="4" transform="rotate(-12 149 338)"/>
    <rect x="330" y="330" width="66" height="16" rx="6" fill="#2B3F66" stroke="{INK}" stroke-width="4" transform="rotate(12 363 338)"/>
    <!-- Brass Whistle Chain & Pea-Whistle -->
    <path d="M 272,374 Q 324,412 356,368" fill="none" stroke="{GOLD}" stroke-width="4.5" stroke-dasharray="5 3"/>
    <g transform="translate(358,368) rotate(24)">
      <rect x="-12" y="-6" width="28" height="13" rx="6" fill="{GOLD}" stroke="{INK}" stroke-width="3.5"/>
      <circle cx="14" cy="0" r="4" fill="{INK}"/>
    </g>

    <!-- Strong Neck & Square-Jawed Face -->
    <rect x="218" y="280" width="76" height="42" fill="#E6B28D" stroke="{INK}" stroke-width="5"/>
    <!-- Ears -->
    <ellipse cx="184" cy="236" rx="14" ry="20" fill="#EBB995" stroke="{INK}" stroke-width="4.5"/>
    <ellipse cx="328" cy="236" rx="14" ry="20" fill="#D59D77" stroke="{INK}" stroke-width="4.5"/>
    <!-- Head -->
    <path d="M 188,196 C 188,266 208,308 256,308 C 304,308 324,266 324,196 C 324,166 296,154 256,154 C 216,154 188,166 188,196 Z"
          fill="#F2C4A0" stroke="{INK}" stroke-width="5.5"/>
    <!-- Cel Shadow Right -->
    <path d="M 284,162 C 316,174 322,202 322,228 C 320,270 298,304 256,306 C 282,292 296,262 296,220 C 296,188 292,172 284,162 Z"
          fill="#D9A17A"/>
    <!-- Rosy Scottish cheeks -->
    <ellipse cx="216" cy="248" rx="16" ry="10" fill="#DF8574" fill-opacity="0.34"/>
    <ellipse cx="296" cy="248" rx="16" ry="10" fill="#CE7666" fill-opacity="0.30"/>

    <!-- Stern yet Storybook-Friendly Brows & Eyes -->
    <path d="M 206,204 Q 226,196 244,210" fill="none" stroke="#5A3C26" stroke-width="7" stroke-linecap="round"/>
    <path d="M 306,204 Q 286,196 268,210" fill="none" stroke="#5A3C26" stroke-width="7" stroke-linecap="round"/>
    <ellipse cx="226" cy="224" rx="10.5" ry="6.5" fill="{CREAM}" stroke="{INK}" stroke-width="3"/>
    <circle cx="227" cy="224" r="4.5" fill="#233952"/><circle cx="228.5" cy="222.5" r="1.5" fill="{CREAM}"/>
    <ellipse cx="286" cy="224" rx="10.5" ry="6.5" fill="{CREAM}" stroke="{INK}" stroke-width="3"/>
    <circle cx="285" cy="224" r="4.5" fill="#233952"/><circle cx="286.5" cy="222.5" r="1.5" fill="{CREAM}"/>
    <!-- Sturdy Nose -->
    <path d="M 256,214 L 249,246 Q 256,254 266,246 L 260,220" fill="#E3AD87" stroke="{INK}" stroke-width="3.5" stroke-linejoin="round"/>

    <!-- Magnificent Edwardian Handlebar Moustache -->
    <path d="M 256,258 C 234,250 212,262 192,276 C 176,284 166,268 178,262 C 194,264 210,248 236,248 C 246,248 252,252 256,256
             C 260,252 266,248 276,248 C 302,248 318,264 334,262 C 346,268 336,284 320,276 C 300,262 278,250 256,258 Z"
          fill="#634128" stroke="{INK}" stroke-width="4.5" stroke-linejoin="round"/>
    <path d="M 204,266 Q 230,252 254,259" fill="none" stroke="#8C6242" stroke-width="2.5"/>
    <path d="M 308,266 Q 282,252 258,259" fill="none" stroke="#8C6242" stroke-width="2.5"/>
    <!-- Chin crease -->
    <path d="M 244,290 Q 256,294 268,290" fill="none" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>

    <!-- Chinstrap -->
    <path d="M 188,186 C 188,266 218,308 256,308 C 294,308 324,266 324,186"
          fill="none" stroke="{INK}" stroke-width="4.5"/>

    <!-- Iconic Tall British Custodian Bobby Helmet -->
    <path d="M 176,178 C 178,86 210,44 256,44 C 302,44 334,86 336,178 Z"
          fill="#1B2740" stroke="{INK}" stroke-width="6"/>
    <!-- Helmet Highlight & Center Comb -->
    <path d="M 202,162 C 206,96 226,64 252,58 C 232,76 224,116 222,164 Z" fill="#32476F"/>
    <!-- Top Rose / Spike Finial -->
    <ellipse cx="256" cy="48" rx="20" ry="10" fill="#D5DEE8" stroke="{INK}" stroke-width="4"/>
    <circle cx="256" cy="42" r="7" fill="#F2F6FA" stroke="{INK}" stroke-width="3"/>
    <!-- Helmet Brim -->
    <path d="M 164,174 Q 256,204 348,174 Q 344,192 256,206 Q 168,192 164,174 Z"
          fill="#11192B" stroke="{INK}" stroke-width="5"/>
    <!-- Silver Crown Star Badge on Helmet Front -->
    <polygon points="256,88 265,108 286,108 270,122 276,144 256,131 236,144 242,122 226,108 247,108"
             fill="#E1E8F0" stroke="{INK}" stroke-width="3.5"/>
    <circle cx="256" cy="118" r="9" fill="{GOLD}" stroke="{INK}" stroke-width="2.5"/>
  </g>
  {portrait_nameplate("INSPECTOR MACLEOD", "CHIEF CONSTABLE • CITY WATCH", NAVY_LIGHT)}
  <rect width="512" height="512" fill="transparent" filter="url(#mc_grain)" pointer-events="none"/>
</svg>"""


# ---------------------------------------------------------------------------
# 6. POSTER: VOTES FOR WOMEN — DEEDS NOT WORDS — 1909 (512x768)
# ---------------------------------------------------------------------------
def svg_poster_votes() -> str:
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="512" height="768" viewBox="0 0 512 768">
  {shared_defs("pv")}
  <defs>
    <clipPath id="pv_inner"><rect x="38" y="38" width="436" height="692" rx="4"/></clipPath>
    <clipPath id="pv_scene_clip"><rect x="48" y="198" width="416" height="366"/></clipPath>
    <linearGradient id="pv_sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="{PURPLE}"/>
      <stop offset="48%" stop-color="#9A4C95"/>
      <stop offset="80%" stop-color="{AMBER}"/>
      <stop offset="100%" stop-color="#FBE2A4"/>
    </linearGradient>
  </defs>

  <!-- Aged Edwardian Lithograph Paper Stock -->
  <rect width="512" height="768" fill="url(#pv_parchment_bg)"/>

  <!-- Arts & Crafts Ornamental Outer Double Border -->
  <rect x="16" y="16" width="480" height="736" rx="4" fill="none" stroke="{INK}" stroke-width="8"/>
  <rect x="28" y="28" width="456" height="712" rx="2" fill="none" stroke="{GREEN}" stroke-width="6"/>
  <rect x="38" y="38" width="436" height="692" fill="{CREAM}" stroke="{INK}" stroke-width="3.5"/>

  <!-- Arts & Crafts Corner Flourishes -->
  <g fill="{PURPLE}" stroke="{INK}" stroke-width="2.5">
    <rect x="20" y="20" width="24" height="24"/>
    <rect x="468" y="20" width="24" height="24"/>
    <rect x="20" y="724" width="24" height="24"/>
    <rect x="468" y="724" width="24" height="24"/>
  </g>
  <g fill="{GOLD}">
    <circle cx="32" cy="32" r="5"/><circle cx="480" cy="32" r="5"/>
    <circle cx="32" cy="736" r="5"/><circle cx="480" cy="736" r="5"/>
  </g>

  <g clip-path="url(#pv_inner)">
    <!-- TOP HEADER BLOCK -->
    <rect x="38" y="38" width="436" height="148" fill="{PURPLE}"/>
    <rect x="38" y="38" width="436" height="148" fill="url(#pv_dots_light)"/>
    <line x1="38" y1="186" x2="474" y2="186" stroke="{INK}" stroke-width="5"/>
    <text x="256" y="108" font-family="{SERIF}" font-weight="900" font-size="68" fill="{CREAM}"
          text-anchor="middle" letter-spacing="6" stroke="{INK}" stroke-width="2.5" paint-order="stroke">VOTES</text>
    <text x="256" y="164" font-family="{SERIF}" font-weight="900" font-size="44" fill="{AMBER_LIGHT}"
          text-anchor="middle" letter-spacing="4" stroke="{INK}" stroke-width="2" paint-order="stroke">FOR WOMEN</text>

    <!-- CENTRAL ILLUSTRATED LITHOGRAPH SCENE (strictly clipped to inner frame!) -->
    <g clip-path="url(#pv_scene_clip)">
      <rect x="48" y="198" width="416" height="366" fill="url(#pv_sky)"/>
      {sunburst_rays(256, 465, 360, 24, AMBER_LIGHT, 0.34)}
      <rect x="48" y="198" width="416" height="366" fill="url(#pv_dots_dark)"/>

      <!-- Rising Golden Sun -->
      <circle cx="256" cy="462" r="94" fill="#FFE6A3" stroke="{INK}" stroke-width="4"/>

      <!-- Edwardian City Skyline Silhouette (Edinburgh Spire + Parliament Clocktower) -->
      <path d="M 48,564 L 48,478 L 86,478 L 96,422 L 106,478 L 146,478 L 146,456 L 194,456 L 194,500
               L 322,500 L 322,450 L 352,450 L 358,360 L 372,322 L 386,360 L 392,450 L 424,450 L 424,474 L 464,474 L 464,564 Z"
            fill="{PURPLE_DARK}" stroke="{INK}" stroke-width="4"/>
      <!-- Glowing Clock Dial on Distant Tower -->
      <circle cx="372" cy="396" r="11" fill="{AMBER_LIGHT}" stroke="{INK}" stroke-width="2.5"/>

      <!-- Heroic Suffragette Banner-Bearer Figure -->
      <!-- Tall Flagstaff -->
      <line x1="252" y1="224" x2="226" y2="558" stroke="{INK}" stroke-width="7"/>
      <circle cx="252" cy="222" r="8" fill="{GOLD}" stroke="{INK}" stroke-width="3"/>
      <!-- Giant Flowing WSPU Tricolour Flag -->
      <path d="M 252,232 Q 332,208 424,234 L 408,334 Q 326,308 244,334 Z" fill="{PURPLE}" stroke="{INK}" stroke-width="5"/>
      <path d="M 249,265 Q 330,241 419,267 L 414,301 Q 328,275 246,301 Z" fill="{CREAM}" stroke="{INK}" stroke-width="2.5"/>
      <path d="M 246,301 Q 328,275 414,301 L 408,334 Q 326,308 244,334 Z" fill="{GREEN}" stroke="{INK}" stroke-width="3"/>
      <text x="331" y="280" font-family="{SERIF}" font-weight="900" font-size="18" fill="{INK}" text-anchor="middle" letter-spacing="1.8" transform="rotate(-1 331 280)">JUSTICE</text>

      <!-- Stylized Edwardian Heroine Standing Proudly -->
      <g stroke="{INK}" stroke-width="4.8">
        <!-- Sweeping Edwardian Skirt & Tailored Coat -->
        <path d="M 164,564 L 198,434 Q 222,424 248,434 L 288,564 Z" fill="{NAVY}"/>
        <path d="M 194,434 L 250,434 L 260,508 L 182,508 Z" fill="{GREEN_DARK}"/>
        <!-- Flowing WSPU Sash -->
        <polygon points="200,434 216,434 264,564 246,564" fill="{CREAM}"/>
        <polygon points="210,434 222,434 274,564 258,564" fill="{PURPLE}"/>
        <!-- Tailored Raised Arm & Gloved Hand Holding Staff -->
        <path d="M 238,440 L 270,394 L 245,352" fill="none" stroke="{INK}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M 238,440 L 270,394 L 245,352" fill="none" stroke="{GREEN}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="245" cy="350" r="8" fill="{CREAM}" stroke="{INK}" stroke-width="3.5"/>
        <!-- Neck, Hair Bun & Expressive Portrait Head -->
        <rect x="214" y="416" width="16" height="18" fill="#EBBF9B" stroke-width="4"/>
        <circle cx="200" cy="404" r="12" fill="#4A2E20" stroke-width="4"/>
        <ellipse cx="222" cy="400" rx="19" ry="22" fill="#F5D0B1"/>
        <!-- Plumed Edwardian Hat -->
        <ellipse cx="220" cy="381" rx="35" ry="9" fill="{PURPLE}"/>
        <path d="M 198,379 Q 220,356 242,379 Z" fill="{PURPLE_DARK}"/>
        <path d="M 234,370 Q 258,354 264,372 Q 248,376 234,376 Z" fill="{CREAM}" stroke-width="3"/>
      </g>
      <!-- Crisp heroine facial features -->
      <circle cx="218" cy="398" r="2.4" fill="{INK}"/><circle cx="231" cy="398" r="2.4" fill="{INK}"/>
      <path d="M 218,410 Q 225,414 233,409" fill="none" stroke="#8C3630" stroke-width="2.5" stroke-linecap="round"/>
    </g>
    <!-- Crisp Frame Border Around Lithograph Scene -->
    <rect x="48" y="198" width="416" height="366" fill="none" stroke="{INK}" stroke-width="5"/>

    <!-- DEEDS NOT WORDS RIBBON BANNER -->
    <rect x="38" y="576" width="436" height="74" fill="{GREEN}" stroke="{INK}" stroke-width="5"/>
    <line x1="38" y1="585" x2="474" y2="585" stroke="{GOLD}" stroke-width="2.5"/>
    <line x1="38" y1="641" x2="474" y2="641" stroke="{GOLD}" stroke-width="2.5"/>
    <text x="256" y="627" font-family="{SERIF}" font-weight="900" font-size="38" fill="{CREAM}"
          text-anchor="middle" letter-spacing="3" stroke="{INK}" stroke-width="1.8" paint-order="stroke">DEEDS NOT WORDS</text>

    <!-- BOTTOM 1909 FOOTER -->
    <rect x="38" y="650" width="436" height="80" fill="{CREAM}"/>
    <text x="256" y="686" font-family="{SERIF}" font-weight="900" font-size="28" fill="{PURPLE_DARK}"
          text-anchor="middle" letter-spacing="5">★ 1909 ★</text>
    <text x="256" y="714" font-family="{SANS}" font-weight="700" font-size="13" fill="{INK}"
          text-anchor="middle" letter-spacing="1.6">EDINBURGH &amp; LONDON • GRAND PROCESSION</text>
  </g>

  <rect width="512" height="768" fill="transparent" filter="url(#pv_grain)" pointer-events="none"/>
</svg>"""


ASSETS = [
    ("title_splash.png", 1280, 720, 450 * 1024, svg_title_splash),
    ("portrait_pankhurst.png", 512, 512, 150 * 1024, svg_portrait_pankhurst),
    ("portrait_inglis.png", 512, 512, 150 * 1024, svg_portrait_inglis),
    ("portrait_dunlop.png", 512, 512, 150 * 1024, svg_portrait_dunlop),
    ("portrait_macleod.png", 512, 512, 150 * 1024, svg_portrait_macleod),
    ("poster_votes.png", 512, 768, 150 * 1024, svg_poster_votes),
]


def save_optimized_png(img: Image.Image, out_path: Path, max_bytes: int) -> int:
    """Save RGB PNG with LANCZOS crispness, falling back to 256-color adaptive palette only if over budget."""
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True, compress_level=9)
    data = buf.getvalue()
    if len(data) <= max_bytes:
        out_path.write_bytes(data)
        return len(data)

    # Adaptive palette quantization preserves sharp cel-shaded comic art while shrinking file size dramatically
    for colors in (256, 192, 128):
        quant = img.quantize(colors=colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG)
        buf = io.BytesIO()
        quant.save(buf, format="PNG", optimize=True, compress_level=9)
        data = buf.getvalue()
        if len(data) <= max_bytes:
            out_path.write_bytes(data)
            return len(data)

    out_path.write_bytes(data)
    return len(data)


def main() -> None:
    os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/ms-playwright")
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=[
                "--no-sandbox",
                "--disable-gpu-sandbox",
                "--font-render-hinting=none",
            ],
        )
        try:
            for filename, width, height, max_bytes, builder in ASSETS:
                svg_markup = builder()
                html = (
                    "<!doctype html><html><head><meta charset='utf-8'>"
                    "<style>html,body{margin:0;padding:0;overflow:hidden;background:#141019;}"
                    "svg{display:block;}</style></head><body>"
                    f"{svg_markup}</body></html>"
                )
                context = browser.new_context(
                    viewport={"width": width, "height": height},
                    device_scale_factor=2,
                )
                page = context.new_page()
                page.set_content(html, wait_until="load")
                raw_png = page.screenshot(type="png", full_page=False)
                context.close()

                with Image.open(io.BytesIO(raw_png)) as im:
                    rgb = im.convert("RGB")
                    downsampled = rgb.resize((width, height), Image.Resampling.LANCZOS)
                    out_path = OUT_DIR / filename
                    size = save_optimized_png(downsampled, out_path, max_bytes)
                    status = "OK" if size <= max_bytes else "OVER_BUDGET"
                    print(f"[{status}] {filename}: {width}x{height}, {size:,} bytes (budget <= {max_bytes:,})")
        finally:
            browser.close()


if __name__ == "__main__":
    main()
