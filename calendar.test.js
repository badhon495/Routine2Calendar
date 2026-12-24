// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const cal = require('./calendar.js');

const raw = (overrides = {}) => ({
    sectionId: 192163, courseCode: 'PHY111', courseName: 'PHYSICS; WAVES, HEAT', courseCredit: 3,
    sectionName: '20', faculties: 'TBA', capacity: 40, consumedSeat: 12, roomName: '12A-07C',
    semesterSessionId: 20271, prerequisiteCourses: null,
    sectionSchedule: {
        classStartDate: '2027-01-26', classEndDate: '2027-05-04',
        classSchedules: [
            { day: 'SATURDAY', startTime: '14:00:00', endTime: '15:20:00' },
            { day: 'THURSDAY', startTime: '14:00:00', endTime: '15:20:00' }
        ],
        midExamDate: '2027-03-18', midExamStartTime: '14:00:00', midExamEndTime: '16:00:00',
        finalExamDate: '2027-05-06', finalExamStartTime: '14:00:00', finalExamEndTime: '16:00:00'
    },
    labName: 'PHYSICS LAB', labCourseCode: 'PHY111L', labRoomName: '10B-14L',
    labSchedules: [{ day: 'WEDNESDAY', startTime: '08:00:00', endTime: '10:50:00' }],
    ...overrides
});
const setup = (rows, picks) => {
    const byId = new Map(cal.readSections(rows).map(s => [s.id, s]));
    return { byId, courses: picks.map(p => cal.resolvePick({ kind: 'class', reminder: 10, edits: {}, snap: byId.get(p.id), ...p }, byId)) };
};
const unfold = ics => ics.replace(/\r\n /g, '');

test('classes run from the first class day to the section end date', () => {
    const [event] = cal.buildEvents(setup([raw()], [{ id: '192163' }]).courses[0]);
    // 26 Jan 2027 is a Tuesday, so the first Thursday or Saturday is 28 Jan.
    assert.equal(event.start, '20270128T140000');
    assert.equal(event.end, '20270128T152000');
    assert.equal(event.rule, 'FREQ=WEEKLY;BYDAY=TH,SA;UNTIL=20270504T175959Z');
});

test('exams are single events on their real date', () => {
    const exams = cal.buildEvents(setup([raw()], [{ id: '192163' }]).courses[0]).slice(1);
    assert.deepEqual(exams.map(e => [e.title, e.start, e.rule]), [
        ['PHY111 Midterm exam', '20270318T140000', ''],
        ['PHY111 Final exam', '20270506T140000', '']
    ]);
});

test('lab uses its own code, room and time, and has no exams', () => {
    const events = cal.buildEvents(setup([raw()], [{ id: '192163', kind: 'lab' }]).courses[0]);
    assert.equal(events.length, 1);
    assert.equal(events[0].title, 'PHY111L (10B-14L)');
    assert.equal(events[0].start, '20270127T080000');
});

test('ICS escapes text, folds long lines and keeps UIDs stable', () => {
    const { courses } = setup([raw()], [{ id: '192163', edits: { room: 'রুম '.repeat(30) } }]);
    const ics = cal.buildICS(cal.buildEvents(courses[0]), new Date('2026-12-24T10:00:00.123Z'));
    ics.split('\r\n').forEach(line => assert.ok(Buffer.byteLength(line) <= 75, line));
    assert.match(unfold(ics), /DESCRIPTION:Course: PHYSICS\\; WAVES\\, HEAT\\nSection: 20/);
    assert.match(ics, /DTSTAMP:20261224T100000Z\r\n/);
    assert.match(ics, /UID:192163-class-0@routine2calendar\r\n/);
    assert.equal(ics.match(/BEGIN:VEVENT/g).length, 3);
});

test('reminder follows the pick, and null means no alarm', () => {
    const { courses } = setup([raw()], [{ id: '192163', reminder: 60 }, { id: '192163', reminder: null }]);
    assert.match(cal.buildICS(cal.buildEvents(courses[0])), /TRIGGER:-PT60M/);
    assert.doesNotMatch(cal.buildICS(cal.buildEvents(courses[1])), /VALARM/);
});

test('Google link carries Dhaka time, the repeat rule and real line breaks', () => {
    const url = new URL(cal.buildGoogleURL(cal.buildEvents(setup([raw()], [{ id: '192163' }]).courses[0])[0]));
    assert.equal(url.searchParams.get('dates'), '20270128T140000/20270128T152000');
    assert.equal(url.searchParams.get('ctz'), 'Asia/Dhaka');
    assert.equal(url.searchParams.get('recur'), 'RRULE:FREQ=WEEKLY;BYDAY=TH,SA;UNTIL=20270504T175959Z');
    assert.match(url.searchParams.get('details'), /WAVES, HEAT\nSection/);
});

test('finds class and exam clashes, but not back-to-back classes', () => {
    const at = (id, startTime, endTime, mid) => raw({
        sectionId: id, courseCode: `C${id}`,
        sectionSchedule: { classSchedules: [{ day: 'SUNDAY', startTime, endTime }], midExamDate: mid, midExamStartTime: '09:00:00', midExamEndTime: '10:00:00' }
    });
    const { courses } = setup(
        [at(1, '08:00:00', '10:50:00', '2027-03-18'), at(2, '09:30:00', '10:50:00', '2027-03-19'), at(3, '10:50:00', '12:20:00', '2027-03-18')],
        [{ id: '1' }, { id: '2' }, { id: '3' }]
    );
    assert.deepEqual(cal.findClashes(courses).map(c => [Boolean(c.exams), c.text.split(/[ ,]/).filter(w => /^C\d$/.test(w)).join()]), [[false, 'C1,C2'], [true, 'C1,C3']]);
});

test('a clash on two days is reported once', () => {
    const { courses } = setup([raw(), raw({ sectionId: 2, courseCode: 'OTH101' })], [{ id: '192163' }, { id: '2' }]);
    assert.deepEqual(cal.findClashes(courses).filter(c => !c.exams).map(c => c.text), ['PHY111 and OTH101, Thu Sat 2:00 PM']);
});

test('switching sections replaces the whole course, or only the part taken', () => {
    const { byId } = setup([raw(), raw({ sectionId: 2 }), raw({ sectionId: 3, labName: null, labCourseCode: null }), raw({ sectionId: 4, courseCode: 'OTH101' })], []);
    const picks = [['192163', 'class'], ['192163', 'lab'], ['4', 'class']].map(([id, kind]) => ({ id, kind, edits: {}, snap: byId.get(id) }));
    const replaced = (id, kinds) => cal.replacedPicks(picks, byId.get(id), kinds, byId).map(p => p.kind);
    assert.deepEqual(replaced('2', ['class', 'lab']), ['class', 'lab']);
    assert.deepEqual(replaced('2', ['lab']), ['lab']);
    assert.deepEqual(replaced('3', ['class']), ['class', 'lab']);
    assert.deepEqual(replaced('192163', ['class', 'lab']), []);
});

test('two sections of one course do not count as an exam clash', () => {
    const { courses } = setup([raw(), raw({ sectionId: 2 })], [{ id: '192163' }, { id: '2' }]);
    assert.ok(cal.findClashes(courses).every(c => !c.exams));
});

test('reports feed changes since the pick, and keeps edits', () => {
    const snap = cal.readSections([raw()])[0];
    const { byId } = setup([raw({ roomName: '09B-12C' })], []);
    const pick = { id: '192163', kind: 'class', reminder: 10, edits: { title: 'Mine' }, snap };
    assert.deepEqual(cal.changesSincePick(pick, byId), ['Room: 12A-07C is now 09B-12C']);
    assert.equal(cal.resolvePick(pick, byId).title, 'Mine');
    assert.equal(cal.resolvePick(pick, new Map()).missing, true);
});

test('old saved courses keep user edits and lose generated values', () => {
    const { byId } = setup([raw()], []);
    const old = {
        id: 192163, courseCode: 'PHY111', courseTitle: 'OLD TITLE', empName: 'TBA', empShortName: 'TBA', roomName: '12A-07C',
        editableCourseName: 'Physics', editableCourseTitle: 'OLD TITLE', editableFacultyName: 'TBA',
        editableRoomNumber: '12A-07C', editableInstructorEmail: 'instructor@bracu.ac.bd', isLabOnly: false
    };
    const [known, unknown] = cal.migrateOldPicks([old, { ...old, id: 5 }], byId);
    assert.deepEqual(known.edits, { name: 'Physics' });
    assert.equal(known.snap, byId.get('192163'));
    assert.deepEqual(cal.buildEvents(cal.resolvePick(unknown, byId)), []);
});

test('blank numbers are not mistaken for zero', () => {
    const [blank, zero] = cal.readSections([
        raw({ capacity: null, consumedSeat: undefined, courseCredit: '', sectionName: null }),
        raw({ capacity: 0, consumedSeat: 0, courseCredit: 0 })
    ]);
    assert.deepEqual([blank.capacity, blank.taken, blank.credit, blank.section], [null, null, null, '?']);
    assert.deepEqual([zero.capacity, zero.taken, zero.credit], [0, 0, 0]);
});

test('missing exams are named', () => {
    const exam = { date: '2027-03-18', start: '08:30', end: '10:30' };
    const missing = (...types) => cal.missingExam({ isLab: false, exams: types.map(type => ({ type, ...exam })) });
    assert.deepEqual([missing('Midterm', 'Final'), missing('Final'), missing('Midterm'), missing()], ['', 'midterm', 'final', 'exam']);
    assert.equal(cal.missingExam({ isLab: true, exams: [] }), '');
});

test('labels the old site made up are not kept as edits', () => {
    const old = { id: 1, courseCode: 'CSE110', editableCourseName: 'CSE110' };
    const [lab, olderLab, noRoom] = cal.migrateOldPicks([
        { ...old, isLabOnly: true, editableRoomNumber: 'Lab TBA' },
        { ...old, isLabOnly: true, editableCourseName: 'CSE110_Lab' },
        { ...old, classSchedule: 'Sunday(08:00 AM-09:20 AM-10B-18C)', editableRoomNumber: '09:20 AM-10B-18C' }
    ], new Map());
    assert.deepEqual([lab.edits, olderLab.edits, noRoom.edits], [{}, {}, {}]);
    assert.equal(cal.resolvePick(lab, new Map()).name, 'CSE110L');
});

test('an old class and its lab share a colour', () => {
    const old = { id: 192163, courseCode: 'PHY111' };
    assert.deepEqual(cal.migrateOldPicks([{ ...old, id: 1 }, old, { ...old, isLabOnly: true }], new Map()).map(p => p.color), [0, 1, 1]);
});

test('time ranges name AM or PM once unless they cross noon', () => {
    assert.equal(cal.formatRange('14:00', '15:20'), '2:00-3:20 PM');
    assert.equal(cal.formatRange('11:00', '12:20'), '11:00 AM-12:20 PM');
});

test('rejects a broken feed and drops malformed schedule parts', () => {
    assert.throws(() => cal.readSections({ error: 'down' }));
    assert.throws(() => cal.readSections([]));
    const [section] = cal.readSections([raw({ sectionSchedule: { classSchedules: [{ day: 'FUNDAY', startTime: '1', endTime: '2' }], midExamDate: '2027-03-18' } })]);
    assert.deepEqual([section.meetings, section.mid], [[], null]);
});

test('impossible dates and times are dropped instead of hanging or shifting', () => {
    const [section] = cal.readSections([raw({
        sectionSchedule: {
            classStartDate: '2027-13-45', classEndDate: '2027-02-30',
            classSchedules: [{ day: 'SUNDAY', startTime: '25:00:00', endTime: '26:00:00' }, { day: 'SUNDAY', startTime: '10:00:00', endTime: '09:00:00' }],
            midExamDate: '2027-02-30', midExamStartTime: '09:00:00', midExamEndTime: '10:00:00'
        }
    })]);
    assert.deepEqual([section.startDate, section.endDate, section.meetings, section.mid], ['', '', [], null]);
});

test('courses from different semesters do not clash', () => {
    const old = raw({ sectionId: 2, courseCode: 'OLD1' });
    old.sectionSchedule = { ...old.sectionSchedule, classStartDate: '2026-09-01', classEndDate: '2026-12-20', midExamDate: null, finalExamDate: null };
    assert.deepEqual(cal.findClashes(setup([raw(), old], [{ id: '192163' }, { id: '2' }]).courses), []);
});

test('damaged times inside a saved pick are cleaned, so drawing cannot fail', () => {
    const snap = cal.readSections([raw()])[0];
    const [pick] = cal.readPicks([{ id: 1, kind: 'class', edits: {}, snap: { ...snap, meetings: [null, { day: 'SUNDAY' }, snap.meetings[0]], mid: {}, startDate: 'x' } }]);
    assert.deepEqual([pick.snap.meetings.length, pick.snap.mid, pick.snap.startDate], [1, null, '']);
    const [same] = cal.readPicks([{ id: '192163', kind: 'class', reminder: 10, color: 0, edits: {}, snap }]);
    assert.deepEqual(same.snap, snap);
});

test('damaged saved picks are dropped or repaired', () => {
    const snap = cal.readSections([raw()])[0];
    const good = { id: 192163, kind: 'class', color: 99, edits: { name: 'Mine', meetings: 'x', room: 5 }, snap };
    const picks = cal.readPicks([null, {}, { id: 1, kind: 'class', snap: {} }, { ...good, kind: 'exam' }, good]);
    assert.equal(picks.length, 1);
    assert.deepEqual([picks[0].id, picks[0].color, picks[0].reminder, picks[0].edits], ['192163', 0, 10, { name: 'Mine' }]);
    assert.deepEqual(cal.readPicks({}), []);
});

test('lab details name the theory faculty as such', () => {
    const { courses } = setup([raw({ faculties: 'SMH' })], [{ id: '192163', kind: 'lab' }, { id: '192163', kind: 'lab', edits: { faculty: 'ABC' } }]);
    assert.match(cal.buildEvents(courses[0])[0].details, /^Theory faculty: SMH$/m);
    assert.match(cal.buildEvents(courses[1])[0].details, /^Faculty: ABC$/m);
});

test('formats noon and midnight', () => {
    assert.deepEqual(['00:05', '12:30', '13:00'].map(cal.formatTime), ['12:05 AM', '12:30 PM', '1:00 PM']);
});
