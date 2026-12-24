# Plan

Review of the whole codebase on the `redesign-and-optimize` branch: `index.html`, `styles.css`, `script.js`, `calendar.js`, `calendar.test.js` and the live course feed.

Status: `[x]` done on this branch, `[ ]` not done yet.

## 1. Where it started

Measured in headless Chrome at 390 px wide with the CPU slowed 4 times, against the live feed. "Previous" is the first rewrite, which this branch also contains.

| | `main` | Previous | This branch |
|---|---|---|---|
| First paint, first visit | 1008 ms | 348 ms | 120 to 128 ms |
| Main thread blocked while loading | 932 ms | 156 ms | 97 to 102 ms |
| Layout shift | 0.87 | 0 | 0.008 |
| Elements on the page | 25,698 | 142 | 153 |
| Typing "c", "cs", "cse" | 718, 391, 266 ms | 70, 50, 43 ms | about 60, 40, 35 ms |
| Downloaded, first visit | 612 KB | 327 KB | 286 KB |

The site files came from a local server, so real first paint also depends on the host. Of the 286 KB, about 175 KB is the live course feed and 43 KB is the font.

## 2. Bugs

### Fixed in the first rewrite

- [x] Classes started next week and ran for 15 weeks. They now follow each section's real start and end dates.
- [x] Section cards never showed the class time.
- [x] The reminder setting was ignored; every export said 10 minutes.
- [x] "Exam" repeated weekly for 15 weeks. Midterms and finals are now single events on their real dates.
- [x] "Add Course" left the lab out without saying so.
- [x] Course titles and edited text were inserted as raw HTML, so a title could run a script.
- [x] Instructor emails were invented.
- [x] Course data was cached forever, so seats and rooms went stale.
- [x] The section filter kept filtering after it showed "All sections".
- [x] A failed refresh hid courses that were already loaded.
- [x] Copied text contained a literal `\n`.
- [x] The `.ics` file lacked `DTSTAMP`, escaping and line folding.
- [x] An impossible date in the feed could freeze the page.
- [x] Two open tabs overwrote each other's courses.

### Found in this review

- [x] **Undo hides the "browser blocked saving" warning.** `script.js` shows "Undone" twice, and the second message replaces the warning.
- [x] **A damaged saved course can still stop the page.** `readPicks` checks that `meetings` is a list, not what is in it. A bad time or exam date throws while drawing.
- [x] **Section numbers sort as text**, so section 100 comes before 12.
- [x] **A class and its lab get different colours** when they come from the old saved format.
- [x] **A first visit that fails offline never retries** when the connection returns.

## 3. Speed

- [x] Host the font with the site, cut to the characters and widths in use. Removes two outside servers and a render-blocking stylesheet.
- [x] Start downloading the course feed while the HTML is still being read.
- [x] Load scripts from the head with `defer`.
- [x] Write the 1 MB course cache when the browser is idle, not while the page is drawing.
- [x] Prepare the search text once per refresh instead of on every key press.

Checked and left alone: hovering a section redraws the whole week, but that takes 3.9 ms with the CPU slowed 4 times, so splitting it would add code for nothing.

## 4. Design

**What is wrong with the previous look.** It is tidy, but black text on white with thin rules in a newspaper layout is itself a common generated style. Every row has the same weight, sixteen black "Add" buttons shout at once, exam dates repeat on every section, and the routine scrolls inside its own box.

**Direction**

- **Product:** BRACU students choose sections and put the semester in their calendar.
- **Use:** a few intense sessions during advising, comparing sections against a week that is filling up, on laptops and phones.
- **Character:** classroom, sturdy, bright.
- **Bright spot:** the week. It is a green classroom board that fills its side of the screen, with courses as solid chalk-coloured tiles.
- **Signature:** a course keeps its chalk colour everywhere: tile, exam and course list.

**Tokens**

| Name | Value | Use |
|---|---|---|
| Board | `#1d4d3e` | The week, primary buttons |
| Board line | `#3f6a5c` | Time slots |
| Panel | `#ffffff` | Search and courses |
| Wash | `#e9f0ec` | Hover, notices |
| Ink | `#17332a` | Text |
| Alarm | `#b9251c` | Clashes only |
| Chalks | 8 tints | One per course |

**Type:** Anek Latin, from a family drawn in India for Latin and Bangla scripts together. Its width can change, so narrow tiles use narrow letters instead of cut-off text.

**Layout**

```
Laptop                                    Phone
+----------------+---------------------+  +-----------+
| Name, refresh  | Your routine  [Add] |  | Name      |
| [ search     ] | Sun Mon Tue Wed ... |  | [search]  |
| filters        | [tiles on the board]|  | sections  |
| sections, or   |                     |  | or courses|
| your courses   | Midterm  [][][][]   |  +-----------+
|                | Final    [][][][]   |  | board     |
+----------------+---------------------+  +-----------+
```

- [x] The board fills its side of the window, edge to edge, without a box inside a box.
- [x] Phones get the real weekly grid, not only a list.
- [x] Midterms and finals are two rows under the week, in date order.
- [x] The left side shows your courses when the search is empty, and results when it is not.
- [x] Exam dates appear once per course when all its sections share them.
- [x] "Add" is quiet until you point at a row. "Class only" and "Lab only" do the same.
- [x] A new tile drops into place once; nothing else moves on its own. Reduced motion is respected.
- [x] Printing gives the routine on one page, without the search side.
- [x] Add a site icon and a link preview title and description.

## 5. Second pass

- [x] **Switch sections.** Adding another section of a course you already have now replaces it. Name, title, reminder and colour carry over, and Undo brings the old one back.
- [x] **Hide clashes.** A filter that leaves only sections that fit the current routine.
- [x] A clash on two days is one line, not two, so a crowded routine no longer pushes the week off the screen.
- [x] An evening class made every tile too short to read. The week now grows with its hours.
- [x] Long custom names no longer break exam tiles.
- [x] Screen reader headings are in order. The axe accessibility checker reports no problems on the results, course list, edit and export views.
- [x] Firefox opens the page, adds courses and opens the export window correctly, on laptop and phone sizes.
- [x] A separate calendar library read all 6,017 events from the live feed without errors, and expanded one course to the right dates.
- [x] Tests run on GitHub for each push.

## 6. Speed pass

Time per step with the CPU slowed 4 times, five courses added:

| Step | Before | After |
|---|---|---|
| Check and convert the course feed | 31 ms | 6 ms |
| Show results for "c" | 48 ms | 20 ms |
| Show results for "cse" | 35 ms | 16 ms |
| Redraw everything after a change | 48 ms | 28 ms |
| Redraw when nothing changed | 48 ms | 8 ms |

- [x] **Bug: a background refresh rebuilt every button**, so a click that landed at that moment was lost. Parts of the page that did not change are now left alone.
- [x] Dates in the feed are checked once each instead of thousands of times.
- [x] Sections are sorted once per refresh, not on every key press.
- [x] Results show 20 sections at a time instead of 40.

Left alone: saving the 1 MB offline copy takes about 45 ms, but it waits until the browser is idle. "Hide clashes" on a one-letter search takes about 40 ms, only while the box is ticked.

The slowest part of a first visit is now the course feed server, which took 0.7 seconds to start answering from here. The site cannot fix that. Repeat visits show the saved copy while it loads.

## 7. Routine as an image

- [x] "Download image" saves the week and exams as a PNG, 2400 pixels wide. It is the same on phones and laptops, and needs no library.

## 8. Overlapping text

- [x] Long section names such as "01 (BDM)" and "53(Closed)" ran into the room. The note now sits in small text under the number.
- [x] The clash box slid under the board header when the header wrapped.
- [x] Long custom names in the clash box ran into the next column.
- [x] Three classes at the same time showed chopped room text. Those tiles now show only the course code.

## 9. Missing values

- [x] A blank seat count showed as free seats or "No seats offered". It now says "Seats not listed", and "Hide full" keeps the section.
- [x] Missing semester dates were reported as a missing class time.
- [x] The export window now says which courses have no midterm or final date.
- [x] Blank credits and section names are shown as unknown.

## 10. Before publishing

The live site is served from the `deploy` branch, not `main`, and `deploy` has files this branch does not.

- [x] Labs saved on the live site lost the "L" in their name after the upgrade. Tested by opening the real `deploy` version, adding courses, then switching to this one.
- [x] File addresses carry a version (`?v=2`), so a browser cannot mix an old cached script with the new page. Raise it when the files change.
- [x] The routine image failed in Safari before version 16.
- [x] The course cache and page view logs the live site left in the browser are deleted.
- [x] Kept Google Analytics, the canonical link, the tutorial link, `sitemap.xml` and `robots.txt` from `deploy`. Dropped its unused scripts and files.
- [ ] Move this version onto `deploy`. Pushing it to `main` does not change the live site.

## 11. Kept on purpose

- The button that opens one Google Calendar tab per event. Chrome allows one tab per click until pop-ups are allowed, so each event also has its own link.
- No build step and no libraries. `index.html` opens straight from disk.

## 12. Not done, for later

- [ ] Import a real `.ics` into Google, Outlook and Apple Calendar and check the result by hand.
- [ ] Test in Safari, on a real phone, and with a real screen reader.
- [ ] Holidays and exam weeks. The feed has none, so weekly classes still appear on those days.
- [ ] A share link that carries the chosen sections.
- [ ] Full link preview (image and address) once the public address is decided.
- [ ] A content security policy, set by the host rather than the page.
