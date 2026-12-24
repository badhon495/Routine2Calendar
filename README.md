# Routine2Calendar

Plan your BRAC University class routine and put the whole semester in your calendar.

**[Open the site](https://badhon495.github.io/Routine2Calendar/)**

![A weekly routine with four courses, next to the search results for CSE230](screenshots/routine.png)

## Features

**Plan your routine**

- Search by course code or title, and filter by section or day.
- See each section's class time, room, faculty, seats and exam dates before you add it.
- See class and exam clashes, or hide every section that clashes with your routine.
- Add the class and lab together, or only one of them.
- Switch to another section of the same course in one click, and undo any change.
- Change a course's name, title, room, faculty or reminder.

**Take it with you**

- Download one calendar file (`.ics`) for Google Calendar, Outlook or Apple Calendar. It has every class, lab, midterm and final, with reminders.
- Or open each event in its own Google Calendar tab and save them one by one.
- Download the routine as an image.
- Copy the routine as text, or print it.

**Keep it up to date**

- Your courses are saved in your browser. There is no account.
- If the university changes a time, room, faculty or exam date, the site tells you what changed.
- After the first visit, the last downloaded course list is still there if the course server is down.

| Export | Phone |
|---|---|
| <img src="screenshots/export.png" alt="The export window, with the calendar file button and a list of Google Calendar links" width="600"> | <img src="screenshots/phone.png" alt="The same routine on a phone" width="240"> |

## Run it locally

You need a modern browser and an internet connection for the course list. There is nothing to install or build.

1. Get the code:

   ```bash
   git clone https://github.com/badhon495/Routine2Calendar.git
   cd Routine2Calendar
   ```

2. Open `index.html` in your browser.

To run it from a local server instead, which is closer to the real site, use Python 3:

```bash
python3 -m http.server 8123 --bind 127.0.0.1
```

Then open <http://localhost:8123>. On Windows, the command may be `python` instead of `python3`. Press Ctrl+C to stop the server.

## Run the tests

The tests need [Node.js](https://nodejs.org) 18 or newer, and no packages:

```bash
node --test
```

## Project files

| File | What it does |
|---|---|
| `index.html` | The page |
| `styles.css` | The design |
| `script.js` | Search, the weekly routine, editing, export and the image |
| `calendar.js` | Reads the course list, finds clashes and builds calendar events |
| `calendar.test.js` | Tests for `calendar.js` |
| `fonts/` | The Anek Latin font and its license |

If you change `styles.css`, `script.js` or `calendar.js`, raise the `?v=` number for them in `index.html`, so visitors do not keep an old copy.

## Good to know

- The course list has no holidays, so weekly classes also appear on those days. Delete them in your calendar.
- Some sections have no class time or exam date yet. The site names them before you export.
- Google Calendar tabs use your own default reminder. Only the calendar file carries the reminders you set here.
- If your browser blocks the Google Calendar tabs, allow pop-ups for the site, or use the link for each event.

## Contributing

Pull requests are welcome. Please run the tests first.

## Credits

Course data comes from eniamza's course list. This is not an official BRAC University site.

## License

The code is under the [MIT License](LICENSE). The Anek Latin font is under the [SIL Open Font License](fonts/OFL.txt).
