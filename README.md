<div align="center">

<img src="favicon.svg" alt="" width="88">

# Routine2Calendar

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat-square&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=flat-square&logo=css&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES6+-F7DF1E?style=flat-square&logo=javascript&logoColor=black)

Plan your BRAC University class routine and put the whole semester in your calendar.

[Live site](https://badhon495.github.io/Routine2Calendar/) · [Screenshots](#screenshots) · [Features](#features) · [Run it locally](#run-it-locally)

</div>

![A weekly routine with four courses, next to the search results for CSE230](screenshots/routine.png)

## Screenshots

The export window, and the routine on a phone:

<p>
  <img src="screenshots/export.png" alt="The export window, with the calendar file button and a list of Google Calendar links" width="70%">
  <img src="screenshots/phone.png" alt="The same routine on a phone" width="20%">
</p>

## Features

### Plan your routine

- **Search** by course code or title, and filter by section or day.
- **See it all before you add it:** class time, room, faculty, seats and exam dates.
- **Clashes:** see class and exam clashes, or hide every section that clashes with your routine.
- **Labs:** add the class and lab together, or only one of them.
- **Switch sections** of the same course in one click, and undo any change.
- **Edit** a course's name, title, room, faculty or reminder.

### Take it with you

- **One calendar file** (`.ics`) for Google Calendar, Outlook or Apple Calendar. It has the listed classes, labs, midterms and finals, with reminders.
- **Google Calendar tabs:** or open each event in its own tab and save them one by one.
- **Image:** download the routine as a picture.
- **Text and print:** copy the routine as text, or print it.

### Keep it up to date

- **No account.** Your courses are saved in your browser.
- **Changes are pointed out.** If the university changes a time, room, faculty or exam date, the site tells you what changed.
- **Works when the course server is down.** After the first visit, the last downloaded course list is still there.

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
| `favicon.svg` | The logo |
| `fonts/` | The Anek Latin font and its license |

If you change `styles.css`, `script.js` or `calendar.js`, raise the `?v=` number for them in `index.html`, so visitors do not keep an old copy.

## Good to know

- The course list has no holidays, so weekly classes also appear on those days. Delete them in your calendar.
- Some sections have no class time or exam date yet. The site names them before you export.
- Google Calendar tabs use your own default reminder. Only the calendar file carries the reminders you set here.
- If your browser blocks the Google Calendar tabs, allow pop-ups for the site, or use the link for each event.

## Special Thanks

- **eniamza**: For providing the course data API

## Contributing

Contributions are welcome! Please run the tests, then feel free to submit a Pull Request.

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details. The Anek Latin font in `fonts/` is licensed under the [SIL Open Font License](fonts/OFL.txt).

This is not an official BRAC University site.

---

<div align="center">
  <p>⭐ Star this repo if you found it helpful!</p>
</div>
