# #89: Newfoundland and Labrador's December 2026 gasoline tax cut

Checked 2026-11-30 by Claude Opus 5.5 (medium effort).

## Result

The cut is law, and it matches the 2026 data: 0¢ a litre on gasoline from December 1, 2026 to March 31, 2027.
No rate or date in `data/years/2026/provinces/NL.yaml` changes, so no golden result moves.

## Enacted text

- **Bill 22, Revenue Administration Act No. 3 (Amdt.)**: first reading October 27, 2026, second reading
  November 17, third reading November 19, Royal Assent November 20, 2026, chapter 20 (House of Assembly Progress of
  Bills, as of November 26, 2026: `2026/sources/89-nl-progress-of-bills.txt`).
- **SNL 2026 c. 20** (`2026/sources/89-nl-revenue-admin-no3-2026.txt`). The web page's title says "Chapter 19",
  but the body says "CHAPTER 20", the URL is `2620.chp.htm` and the bill table lists c.20, so c. 20 is used.
  - New s. 51(2): a person who buys gasoline at retail "on or before March 31, 2027, shall not pay tax on the grades
    of gasoline referred to in paragraphs (1)(c) and (e)".
  - New s. 51(3)–(5): after March 31, 2027, the exemption applies for any calendar quarter in which the Brent
    average (20 trading days before the 16th of the preceding month) is at or above an amount set by regulation.
  - s. 3: "This Act comes into force on December 1, 2026."
- **Revenue Administration Act s. 51(1)** (consolidated, `2026/sources/89-nl-revenue-administration-act.txt`):
  paragraph (e), "all other grades of gasoline", is $0.075 a litre; (c) is diesel at $0.095. Paragraph (e) is the
  ordinary road gasoline the data models, so the 7.5¢ rate before December 1 is confirmed too.

## Pending

The page note on the December 1 entry still reads "announced October 26, 2026, legislation pending". Changing it
also means changing the expected text in `tests/engine-fuel.test.ts` (line 204), which this branch doesn't own yet.

## Out of scope here

The s. 51(3) oil-price trigger only matters from April 2027. The prescribed Brent threshold isn't set in the Act
(s. 108(k.1) leaves it to regulation); whoever collects 2027 fuel data needs that regulation.
