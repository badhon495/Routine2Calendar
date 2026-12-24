// Course data and calendar logic. No DOM access, so calendar.test.js can run it in Node.

const DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const DAY_LABELS = { SUNDAY: 'Sun', MONDAY: 'Mon', TUESDAY: 'Tue', WEDNESDAY: 'Wed', THURSDAY: 'Thu', FRIDAY: 'Fri', SATURDAY: 'Sat' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const CAMPUS = 'BRAC University, Kha 224, Progati Sarani, Merul Badda, Dhaka 1212';

// ---------- Reading the feed ----------

// Rejects impossible dates such as 2027-02-30, which would otherwise shift or never match a weekday.
// The feed repeats a few dozen dates thousands of times, so each is checked once.
const checkedDates = new Map();
function isDate(value) {
    if (!checkedDates.has(value)) {
        const date = /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? new Date(`${value}T00:00:00Z`) : new Date(NaN);
        checkedDates.set(value, !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value));
    }
    return checkedDates.get(value);
}
const isTime = value => /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value || '');
const isTimeRange = (start, end) => isTime(start) && isTime(end) && start.slice(0, 5) < end.slice(0, 5);

// A blank count stays null: showing it as 0 would claim that seats are free, or that there are none.
const readCount = value => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value));

function readMeetings(list) {
    return (Array.isArray(list) ? list : [])
        .filter(m => m && DAYS.includes(m.day) && isTimeRange(m.startTime, m.endTime))
        .map(m => ({ day: m.day, start: m.startTime.slice(0, 5), end: m.endTime.slice(0, 5) }))
        .sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.start.localeCompare(b.start));
}

function readExam(date, start, end) {
    return isDate(date) && isTimeRange(start, end)
        ? { date, start: start.slice(0, 5), end: end.slice(0, 5) }
        : null;
}

// Throws when the response is not a usable course list, so it never replaces good cached data.
function readSections(data) {
    if (!Array.isArray(data)) throw new Error('Course feed is not a list');

    const sections = data.filter(c => c && c.sectionId && c.courseCode).map(c => {
        const schedule = c.sectionSchedule || {};
        return {
            id: String(c.sectionId),
            code: String(c.courseCode),
            title: String(c.courseName || c.courseCode),
            credit: readCount(c.courseCredit),
            section: String(c.sectionName || '?'),
            faculty: c.faculties && c.faculties !== 'TBA' ? String(c.faculties) : '',
            capacity: readCount(c.capacity),
            taken: readCount(c.consumedSeat),
            room: String(c.roomName || ''),
            prerequisite: String(c.prerequisiteCourses || ''),
            semester: String(c.semesterSessionId || ''),
            startDate: isDate(schedule.classStartDate) ? schedule.classStartDate : '',
            endDate: isDate(schedule.classEndDate) ? schedule.classEndDate : '',
            meetings: readMeetings(schedule.classSchedules),
            mid: readExam(schedule.midExamDate, schedule.midExamStartTime, schedule.midExamEndTime),
            final: readExam(schedule.finalExamDate, schedule.finalExamStartTime, schedule.finalExamEndTime),
            lab: c.labName || c.labCourseCode ? {
                code: String(c.labCourseCode || `${c.courseCode}L`),
                title: String(c.labName || `${c.courseName || c.courseCode} Lab`),
                room: String(c.labRoomName || ''),
                meetings: readMeetings(c.labSchedules)
            } : null
        };
    });

    if (sections.length === 0) throw new Error('Course feed is empty');
    return sections;
}

// ---------- Formatting ----------

function formatTime(time) {
    const [hours, minutes] = time.split(':').map(Number);
    return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

function formatDate(date) {
    const [year, month, day] = date.split('-').map(Number);
    const weekday = DAY_LABELS[DAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]];
    return `${weekday} ${day} ${MONTHS[month - 1]} ${year}`;
}

// "2:00-3:20 PM", or "11:00 AM-12:20 PM" when the range crosses noon.
function formatRange(start, end) {
    const from = formatTime(start);
    const to = formatTime(end);
    return `${from.slice(-2) === to.slice(-2) ? from.slice(0, -3) : from}-${to}`;
}

// Meetings that share a time become one group: "Sun Tue 2:00-3:20 PM".
function groupMeetings(meetings) {
    const groups = new Map();
    meetings.forEach(m => {
        const key = `${m.start}-${m.end}`;
        if (!groups.has(key)) groups.set(key, { start: m.start, end: m.end, days: [] });
        groups.get(key).days.push(m.day);
    });
    return [...groups.values()];
}

function formatMeetings(meetings) {
    return groupMeetings(meetings)
        .map(g => `${g.days.map(d => DAY_LABELS[d]).join(' ')} ${formatRange(g.start, g.end)}`)
        .join(', ');
}

// ---------- Selected courses ----------

// Saved meetings and exams go through the same checks as the feed.
function readSnap(snap) {
    const meetings = list => readMeetings(list.map(m => ({ day: m?.day, startTime: m?.start, endTime: m?.end })));
    return {
        ...snap,
        startDate: isDate(snap.startDate) ? snap.startDate : '',
        endDate: isDate(snap.endDate) ? snap.endDate : '',
        meetings: meetings(snap.meetings),
        mid: readExam(snap.mid?.date, snap.mid?.start, snap.mid?.end),
        final: readExam(snap.final?.date, snap.final?.start, snap.final?.end),
        lab: snap.lab ? { ...snap.lab, meetings: meetings(snap.lab.meetings) } : null
    };
}

// Drops saved picks that are damaged, so one bad entry cannot stop the page from loading.
function readPicks(saved) {
    return (Array.isArray(saved) ? saved : [])
        .filter(p => p && p.id && ['class', 'lab'].includes(p.kind) && p.snap && p.snap.code && Array.isArray(p.snap.meetings)
            && (!p.snap.lab || Array.isArray(p.snap.lab.meetings)))
        .map((p, index) => ({
            id: String(p.id),
            kind: p.kind,
            color: Number.isInteger(p.color) && p.color >= 0 && p.color < 8 ? p.color : index % 8,
            reminder: p.reminder === null || (Number.isInteger(p.reminder) && p.reminder >= 0) ? p.reminder : 10,
            edits: Object.fromEntries(Object.entries(p.edits || {})
                .filter(([field, value]) => ['name', 'title', 'faculty', 'room', 'email'].includes(field) && typeof value === 'string')),
            snap: readSnap(p.snap)
        }));
}

// A pick is { id, kind: 'class' | 'lab', color, reminder, edits, snap }.
// snap is the section as it was when picked; `sections` holds the live copy.
function resolvePick(pick, sectionsById) {
    const live = sectionsById.get(pick.id);
    const source = live || pick.snap;
    const isLab = pick.kind === 'lab';
    const part = isLab ? source.lab || { code: `${source.code}L`, title: source.title, room: '', meetings: [] } : source;
    const base = { name: part.code, title: part.title, faculty: source.faculty, room: part.room, email: '' };

    return {
        ...base,
        ...pick.edits,
        base,
        pick,
        isLab,
        id: source.id,
        code: source.code,
        section: source.section,
        credit: isLab ? 0 : source.credit,
        startDate: source.startDate,
        endDate: source.endDate,
        meetings: part.meetings,
        // The feed never names lab faculty, so a lab shows the theory teacher and says so.
        facultyLabel: isLab && pick.edits.faculty === undefined ? 'Theory faculty' : 'Faculty',
        exams: isLab ? [] : [['Midterm', source.mid], ['Final', source.final]]
            .filter(([, exam]) => exam)
            .map(([type, exam]) => ({ type, ...exam })),
        missing: !live
    };
}

// Exams the feed does not list: '' for none, 'exam' for both, or the one that is missing.
function missingExam(course) {
    if (course.isLab) return '';
    const missing = ['Midterm', 'Final'].filter(type => !course.exams.some(e => e.type === type));
    return missing.length === 2 ? 'exam' : missing.join('').toLowerCase();
}

// Lists what the university changed since the student picked the section.
function changesSincePick(pick, sectionsById) {
    const live = sectionsById.get(pick.id);
    if (!live || !pick.snap) return [];
    const now = resolvePick(pick, sectionsById);
    const before = resolvePick(pick, new Map([[pick.id, pick.snap]]));
    const examText = c => c.exams.map(e => `${e.type} ${formatDate(e.date)} ${formatRange(e.start, e.end)}`).join(', ');

    return [
        ['Time', formatMeetings(before.meetings), formatMeetings(now.meetings)],
        ['Room', before.base.room, now.base.room],
        ['Faculty', before.base.faculty, now.base.faculty],
        ['Exams', examText(before), examText(now)],
        ['Classes start', before.startDate, now.startDate],
        ['Classes end', before.endDate, now.endDate]
    ]
        .filter(([, from, to]) => from !== to)
        .map(([label, from, to]) => `${label}: ${from || 'none'} is now ${to || 'none'}`);
}

// Courses from different semesters share weekdays but never meet.
const sameWeeks = (a, b) => !a.startDate || !b.startDate || (a.startDate <= b.endDate && b.startDate <= a.endDate);
const overlaps = (a, b) => a.start < b.end && b.start < a.end;

// Returns [{ text, exams }], where exams is set only for an exam clash. Days on which two courses collide at the same time share one entry.
function findClashes(courses) {
    const clashes = [];
    courses.forEach((a, i) => courses.slice(i + 1).forEach(b => {
        const daysByTime = new Map();
        if (sameWeeks(a, b)) a.meetings.forEach(m => b.meetings.forEach(n => {
            if (m.day !== n.day || !overlaps(m, n)) return;
            const time = m.start > n.start ? m.start : n.start;
            daysByTime.set(time, [...(daysByTime.get(time) || []), DAY_LABELS[m.day]]);
        }));
        daysByTime.forEach((days, time) =>
            clashes.push({ text: `${a.name} and ${b.name}, ${days.join(' ')} ${formatTime(time)}` }));
        // Two sections of one course share an exam, which is not a clash.
        if (a.code !== b.code) a.exams.forEach(m => b.exams.forEach(n => {
            if (m.date === n.date && overlaps(m, n)) {
                clashes.push({ exams: [m, n], text: `${a.name} ${m.type.toLowerCase()} and ${b.name} ${n.type.toLowerCase()}, ${formatDate(m.date)}` });
            }
        }));
    }));
    return clashes;
}

// Picks that adding these parts of a section replaces: a student takes one section of a course.
// Taking the whole section replaces the other section completely; taking one part replaces only that part.
function replacedPicks(picks, section, kinds, sectionsById) {
    const whole = kinds.includes('class') && (!section.lab || kinds.includes('lab'));
    return picks.filter(p => p.id !== section.id && (whole || kinds.includes(p.kind))
        && resolvePick(p, sectionsById).code === section.code);
}

// Picks saved by the first version of the app: flat course objects with editable* fields.
function migrateOldPicks(oldPicks, sectionsById) {
    const ids = [];
    return (Array.isArray(oldPicks) ? oldPicks : []).filter(o => o && o.id && o.courseCode).map(o => {
        const isLab = Boolean(o.isLabOnly);
        const generatedEmail = o.empShortName && o.empShortName !== 'TBA'
            ? `${o.empShortName.toLowerCase()}@bracu.ac.bd`
            : 'instructor@bracu.ac.bd';
        const edits = {};
        const keep = (field, value, ...originals) => {
            if (value && !originals.includes(value)) edits[field] = value;
        };
        // Depending on its version, the old site named a lab CSE110_Lab or just CSE110.
        keep('name', o.editableCourseName, o.courseCode, isLab && `${o.courseCode}_Lab`);
        keep('title', o.editableCourseTitle, isLab ? o.labName || `${o.courseTitle} Lab` : o.courseTitle);
        keep('faculty', o.editableFacultyName, o.empName);
        // Without a room, the old site cut one out of the schedule text with this pattern.
        keep('room', o.editableRoomNumber, isLab ? o.labRoomName : o.roomName, 'Lab TBA', 'TBA',
            String(o.classSchedule || '').match(/-([^,)]+)\)/)?.[1]);
        keep('email', o.editableInstructorEmail, generatedEmail);

        const id = String(o.id);
        // A class and its lab share one colour.
        if (!ids.includes(id)) ids.push(id);
        return {
            id,
            kind: isLab ? 'lab' : 'class',
            color: ids.indexOf(id) % 8,
            reminder: 10,
            edits,
            snap: sectionsById.get(id) || {
                id, code: o.courseCode, title: o.courseTitle || o.courseCode, credit: readCount(o.courseCredit),
                section: o.sectionName || '', faculty: o.empName === 'TBA' ? '' : o.empName || '', capacity: 0, taken: 0,
                room: o.roomName || '', prerequisite: '', semester: '', startDate: '', endDate: '',
                meetings: [], mid: null, final: null,
                lab: isLab ? { code: `${o.courseCode}L`, title: o.labName || o.courseTitle, room: o.labRoomName || '', meetings: [] } : null
            }
        };
    });
}

// ---------- Calendar events ----------

// First date on or after startDate that falls on one of the days.
function firstClassDate(startDate, days) {
    const date = new Date(`${startDate}T00:00:00Z`);
    while (!days.includes(DAYS[date.getUTCDay()])) date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0, 10);
}

const stamp = (date, time) => `${date.replace(/-/g, '')}T${time.replace(':', '')}00`;

// One weekly event per time slot, plus one single event per exam.
function buildEvents(course) {
    const details = [
        `Course: ${course.title}`,
        `Section: ${course.section}`,
        course.faculty && `${course.facultyLabel}: ${course.faculty}`,
        course.email && `Email: ${course.email}`,
        course.room && `Room: ${course.room}`
    ].filter(Boolean).join('\n');
    const classLocation = course.room ? `${course.room}, ${CAMPUS}` : CAMPUS;
    const prefix = `${course.id}-${course.pick.kind}`;
    const events = [];

    if (course.startDate && course.endDate) {
        groupMeetings(course.meetings).forEach((group, index) => {
            const date = firstClassDate(course.startDate, group.days);
            if (date > course.endDate) return;
            events.push({
                uid: `${prefix}-${index}@routine2calendar`,
                title: course.room ? `${course.name} (${course.room})` : course.name,
                when: `${group.days.map(d => DAY_LABELS[d]).join(' ')} ${formatTime(group.start)}`,
                start: stamp(date, group.start),
                end: stamp(date, group.end),
                // UNTIL must be UTC. 17:59:59Z is the end of the day in Dhaka (UTC+6, no DST).
                rule: `FREQ=WEEKLY;BYDAY=${group.days.map(d => d.slice(0, 2)).join(',')};UNTIL=${course.endDate.replace(/-/g, '')}T175959Z`,
                location: classLocation,
                details,
                reminder: course.pick.reminder
            });
        });
    }

    course.exams.forEach(exam => events.push({
        uid: `${prefix}-${exam.type.toLowerCase()}@routine2calendar`,
        title: `${course.name} ${exam.type} exam`,
        when: `${formatDate(exam.date)} ${formatTime(exam.start)}`,
        start: stamp(exam.date, exam.start),
        end: stamp(exam.date, exam.end),
        rule: '',
        // The feed has no exam room, and it is often not the classroom.
        location: CAMPUS,
        details: details.split('\n').filter(line => !line.startsWith('Room: ')).join('\n'),
        reminder: course.pick.reminder
    }));

    return events;
}

const escapeICS = text => String(text)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');

// RFC 5545: lines hold at most 75 bytes; continuation lines start with a space.
function foldLine(line) {
    const encoder = new TextEncoder();
    const lines = [];
    let current = '';
    let bytes = 0;
    for (const char of line) {
        const size = encoder.encode(char).length;
        if (bytes + size > 75) {
            lines.push(current);
            current = ' ';
            bytes = 1;
        }
        current += char;
        bytes += size;
    }
    return [...lines, current].join('\r\n');
}

function buildICS(events, now = new Date()) {
    const created = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Routine2Calendar//BRACU Schedule//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'X-WR-CALNAME:BRACU Schedule',
        'X-WR-TIMEZONE:Asia/Dhaka',
        'BEGIN:VTIMEZONE',
        'TZID:Asia/Dhaka',
        'BEGIN:STANDARD',
        'DTSTART:20230101T000000',
        'TZOFFSETFROM:+0600',
        'TZOFFSETTO:+0600',
        'TZNAME:+06',
        'END:STANDARD',
        'END:VTIMEZONE'
    ];

    events.forEach(event => {
        lines.push(
            'BEGIN:VEVENT',
            `UID:${event.uid}`,
            `DTSTAMP:${created}`,
            `DTSTART;TZID=Asia/Dhaka:${event.start}`,
            `DTEND;TZID=Asia/Dhaka:${event.end}`
        );
        if (event.rule) lines.push(`RRULE:${event.rule}`);
        lines.push(
            `SUMMARY:${escapeICS(event.title)}`,
            `DESCRIPTION:${escapeICS(event.details)}`,
            `LOCATION:${escapeICS(event.location)}`,
            'STATUS:CONFIRMED',
            'TRANSP:OPAQUE'
        );
        if (event.reminder !== null) {
            lines.push(
                'BEGIN:VALARM',
                'ACTION:DISPLAY',
                `DESCRIPTION:${escapeICS(event.title)}`,
                `TRIGGER:-PT${event.reminder}M`,
                'END:VALARM'
            );
        }
        lines.push('END:VEVENT');
    });

    lines.push('END:VCALENDAR');
    return lines.map(foldLine).join('\r\n') + '\r\n';
}

function buildGoogleURL(event) {
    const params = new URLSearchParams({
        action: 'TEMPLATE',
        text: event.title,
        dates: `${event.start}/${event.end}`,
        ctz: 'Asia/Dhaka',
        details: event.details,
        location: event.location
    });
    if (event.rule) params.set('recur', `RRULE:${event.rule}`);
    return `https://calendar.google.com/calendar/render?${params}`;
}

function buildText(courses) {
    return courses.map(c => [
        `${c.name}, section ${c.section}: ${c.title}`,
        `  ${formatMeetings(c.meetings) || 'No class time listed'}`,
        `  Room: ${c.room || 'not assigned'}`,
        `  ${c.facultyLabel}: ${c.faculty || 'not assigned'}`,
        ...c.exams.map(e => `  ${e.type}: ${formatDate(e.date)}, ${formatRange(e.start, e.end)}`)
    ].join('\n')).join('\n\n');
}

if (typeof module !== 'undefined') {
    module.exports = {
        readSections, readPicks, formatTime, formatRange, resolvePick, missingExam, changesSincePick, findClashes, replacedPicks,
        migrateOldPicks, buildEvents, buildICS, buildGoogleURL
    };
}
