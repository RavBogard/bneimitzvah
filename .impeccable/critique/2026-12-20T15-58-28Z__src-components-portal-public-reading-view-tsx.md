---
target: First visit to CRC Torah and the reading menu
total_score: 25
max_score: 40
na_heuristics:
p0_count: 0
p1_count: 3
target_identity: "file:C:\\Users\\dsbog\\bm-read-deploy\\src\\components\\portal\\public-reading\\view.tsx"
target_fingerprint: "sha256:5d905770e9e9c6558650a2a6c66265e1f9ebc7aa2d8a432a28c358abc6312a84"
target_path: "C:\\Users\\dsbog\\bm-read-deploy\\src\\components\\portal\\public-reading\\view.tsx"
timestamp: 2026-12-20T15-58-28Z
slug: src-components-portal-public-reading-view-tsx
---
# First visit to CRC Torah
Independent Impeccable design and technical assessments on December 20, 2026, before edits. Desktop and 375px observations on the public reader. Static detector clean on view.tsx. No browser overlay or performance profile.

The Hebrew reading, quiet paper, familiar colors and prominent first lesson feel specific to Torah study. Keep them. The interface asks new readers to pick a range before they know whether they need one.

|Nielsen heuristic|Score /4|Finding|
|---|---|---|
|Status|3|Current tab and reading are clear.|
|Language|2|Explain aliyah and Tikkun in context.|
|Control|3|Direct tabs and history work. Range choices feel consequential.|
|Consistency|2|Saved competes with My Readings.|
|Prevention|2|An optional range feels required.|
|Recognition|2|Read and Chant need an explanation.|
|Efficiency|3|Retain direct links and advanced choices.|
|Minimalism|3|Calm text beneath competing controls.|
|Recovery|3|Retry states exist. Service prayer loading failed in production before the text import.|
|Help|2|Strong first Learn card. Reader needs local guidance.|

## Priority issues
P1. Read offers a ten-option portion picker, commentary choices, eight section buttons and a range instruction above the Hebrew. Prioritize the text, especially on phones.
P1. Explain when to choose Sources, Read or Chant. Give beginners a clear listening action.
P1. Keep the visible My Readings label consistent for families.
P2. Expand compact 36px commentary targets and explain specialist terms. Group Learn resources so parents and new learners can distinguish practice from lessons. Preserve the tutor's direct shortcuts.

## Technical audit
Accessibility 3, performance 3, responsive 3, theming 4, implementation 4. At 375px the viewport had no page overflow and tabs measured 78 by 44. The long mounted passage trees warrant observation. No claim of WCAG conformance.
## Decisions
Should the reader start with text or an open range picker? Should explanations appear in context or as introductory help?
