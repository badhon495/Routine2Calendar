// Page behaviour. Course data and calendar rules live in calendar.js.

const FEED_URL = 'https://usis-cdn.eniamza.com/connect.json';
const PAGE_SIZE = 20;
// Class start times on the standard BRACU routine, in minutes.
const SLOTS = [480, 570, 660, 750, 840, 930, 1020];

let sections = [];
let sectionsById = new Map();
let picks = [];
let fetchedAt = 0;
let resultLimit = PAGE_SIZE;
let editing = null;
let previewId = null;
let freshId = null;
let searchTexts = new Map();
let toastTimer;

const squash = text => text.toLowerCase().replace(/[\s-]+/g, '');
const $ = id => document.getElementById(id);
// Skips the DOM when nothing changed. Besides the time saved, a background refresh
// then cannot swap a button between the press and the release of a click.
const drawn = new Map();
function draw(id, html) {
    if (drawn.get(id) === html) return;
    drawn.set(id, html);
    $(id).innerHTML = html;
}
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const shortDate = date => formatDate(date).replace(/ \d{4}$/, '');
const toMinutes = time => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const currentCourses = () => picks.map(p => resolvePick(p, sectionsById));
const hasPick = (id, kind) => picks.some(p => p.id === id && p.kind === kind);
const byNumber = new Intl.Collator('en', { numeric: true }).compare;
const whenIdle = window.requestIdleCallback || (task => setTimeout(task, 200));
const missingParts = s => (s.lab ? ['class', 'lab'] : ['class']).filter(kind => !hasPick(s.id, kind));

// ---------- Storage ----------

function readStore(key) {
    try {
        return JSON.parse(localStorage.getItem(key));
    } catch {
        return null;
    }
}

function writeStore(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch {
        return false;
    }
}

// Saves, then reports either the result or that nothing was stored.
function savePicks(message, undo) {
    const stored = writeStore('r2c.picks', picks);
    showToast(stored ? message : `${message}. Your browser blocked saving, so this is lost when you close the page.`, undo);
}

// Runs once there is course data to match the old saved courses against.
function migrateStorage() {
    // Left behind by the old site: its course cache and page view logs.
    Object.keys(localStorage).filter(key => key.startsWith('courseData') || key.startsWith('r2c_'))
        .forEach(key => localStorage.removeItem(key));
    const old = readStore('selectedCourses');
    if (old) {
        if (picks.length === 0) picks = migrateOldPicks(old, sectionsById);
        // Keep the old copy until the new one is really stored.
        if (!writeStore('r2c.picks', picks)) return;
    }
    localStorage.removeItem('selectedCourses');
}

// ---------- Loading ----------

function useSections(list, time) {
    // Sorted once here, so searching only has to filter.
    sections = list.sort((a, b) => byNumber(a.code, b.code) || byNumber(a.section, b.section));
    sectionsById = new Map(list.map(s => [s.id, s]));
    searchTexts = new Map(list.map(s => [s.id, [s.code, s.title, s.lab?.code || '', s.lab?.title || ''].map(squash).join('\n')]));
    fetchedAt = time;
    try {
        migrateStorage();
    } catch (error) {
        console.error('Could not migrate saved courses:', error);
    }

    const days = new Set(list.flatMap(s => [...s.meetings, ...(s.lab?.meetings || [])].map(m => m.day)));
    const selected = $('dayFilter').value;
    $('dayFilter').innerHTML = '<option value="">All days</option>' + DAYS.filter(d => days.has(d))
        .map(d => `<option value="${d}">${DAY_LABELS[d]}</option>`).join('');
    $('dayFilter').value = days.has(selected) ? selected : '';
}

function semesterName() {
    const start = sections.find(s => s.startDate)?.startDate;
    if (!start) return 'Current semester';
    const month = Number(start.slice(5, 7));
    return `${month < 5 ? 'Spring' : month < 9 ? 'Summer' : 'Fall'} ${start.slice(0, 4)}`;
}

function fetchedText() {
    const date = new Date(fetchedAt);
    const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    return date.toDateString() === new Date().toDateString()
        ? time
        : `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${time}`;
}

async function refreshSections() {
    $('refreshBtn').disabled = true;
    $('feedStatus').textContent = sections.length ? `${semesterName()}. Checking seats` : 'Loading courses';
    try {
        const response = await fetch(FEED_URL, { signal: AbortSignal.timeout?.(30000) });
        if (!response.ok) throw new Error(`Course feed answered ${response.status}`);
        useSections(readSections(await response.json()), Date.now());
        // A full or blocked store only costs the offline copy, so the page carries on.
        // It is about 1 MB, so it waits until the page is drawn.
        whenIdle(() => writeStore('r2c.sections', { fetchedAt, sections }));
        $('feedStatus').textContent = `${semesterName()}. Seats checked ${fetchedText()}`;
    } catch (error) {
        console.error('Error loading course data:', error);
        $('feedStatus').textContent = sections.length
            ? `Could not refresh. Showing seats from ${fetchedText()}`
            : 'Could not load courses. Check your connection, then press Refresh.';
    } finally {
        $('refreshBtn').disabled = false;
        render();
        if ($('exportDialog').open) renderExport();
    }
}

// ---------- Search ----------

function findSections(courses) {
    const term = squash($('courseSearch').value);
    const day = $('dayFilter').value;
    const matches = !term ? sections : sections.filter(s => searchTexts.get(s.id).includes(term));

    // Offer only sections that exist in the results; a choice that no longer exists falls back to all.
    const names = [...new Set((term ? matches : []).map(s => s.section))].sort(byNumber);
    const chosen = names.includes($('sectionFilter').value) ? $('sectionFilter').value : '';
    const options = '<option value="">All sections</option>' +
        names.map(n => `<option value="${esc(n)}">Section ${esc(n)}</option>`).join('');
    // Replacing the options closes an open list, so only do it when they differ.
    if ($('sectionFilter').dataset.names !== names.join()) $('sectionFilter').innerHTML = options;
    $('sectionFilter').dataset.names = names.join();
    $('sectionFilter').value = chosen;
    $('sectionFilter').disabled = names.length === 0;

    if (!term && !day) return null;
    const found = matches
        .filter(s => !chosen || s.section === chosen)
        .filter(s => !day || [...s.meetings, ...(s.lab?.meetings || [])].some(m => m.day === day))
        .filter(s => !$('hideFull').checked || !isFull(s))
        .filter(s => !$('hideClash').checked || clashesWith(s, courses).length === 0);
    // Codes that begin with the search text come before matches inside a title.
    const startsWithTerm = s => searchTexts.get(s.id).startsWith(term);
    return [...found.filter(startsWithTerm), ...found.filter(s => !startsWithTerm(s))];
}

const isFull = s => s.capacity !== null && s.taken !== null && s.taken >= s.capacity;

function seatText(s) {
    if (s.capacity === null || s.taken === null) return 'Seats not listed';
    if (s.capacity === 0) return 'No seats offered';
    if (isFull(s)) return `Full (${plural(s.capacity, 'seat')})`;
    return `${s.capacity - s.taken} of ${s.capacity} seats left`;
}

// Clashes this section would add. Other sections of the same course are skipped: the student is choosing between them.
function clashesWith(section, courses) {
    const others = courses.filter(c => c.code !== section.code);
    if (others.length === 0) return [];
    const added = missingParts(section).map(kind => resolvePick({ id: section.id, kind, edits: {} }, sectionsById));
    return added.flatMap(a => others.flatMap(c => findClashes([a, c])));
}

const examFacts = s => (s.mid || s.final ? [['Midterm', s.mid], ['Final', s.final]]
    .map(([type, e]) => `<span>${type} ${e ? `${shortDate(e.date)}, ${formatTime(e.start)}` : 'not listed'}</span>`).join('') : '<span>No exam date listed</span>');

function sectionRow(s, courses, showExams) {
    const missing = missingParts(s);
    const clash = clashesWith(s, courses)[0];
    const verb = replacedPicks(picks, s, missing, sectionsById).length ? 'Switch' : 'Add';
    const label = `${s.code} section ${s.section}`;
    const button = missing.length === 0
        ? `<button type="button" id="add-${esc(s.id)}" class="button remove" data-drop="${esc(s.id)}" aria-label="Remove ${esc(label)}">Remove</button>`
        : `<button type="button" id="add-${esc(s.id)}" class="button quiet" data-add="${esc(s.id)}" data-kinds="${missing.join(' ')}" aria-label="${verb}${missing.length === 1 && s.lab ? ` ${missing[0]}` : ''}${verb === 'Switch' ? ' to' : ''} ${esc(label)}">${
            verb}${s.lab && missing.length === 1 ? ` ${missing[0]}` : ''}</button>`;

    return `
        <li class="section-row${isFull(s) ? ' full' : ''}" data-preview="${esc(s.id)}">
            <span class="section-no">${esc(s.section).replace(/\s*(\(.*)/, ' <small>$1</small>')}</span>
            <div>
                <p class="section-time">${esc(formatMeetings(s.meetings)) || 'No class time listed'}</p>
                <p class="facts"><span>${esc(s.room || 'No room yet')}</span><span>${esc(s.faculty || 'Faculty not assigned')}</span><span>${seatText(s)}</span></p>
                ${s.lab ? `<p class="facts"><span>Lab ${esc(formatMeetings(s.lab.meetings)) || 'time not listed'}</span><span>${esc(s.lab.room || 'No room yet')}</span></p>` : ''}
                ${showExams ? `<p class="facts">${examFacts(s)}</p>` : ''}
                ${clash ? `<p class="clash-text">Clash: ${esc(clash.text)}</p>` : ''}
                ${s.lab && missing.length === 2 ? `<p class="only"><button type="button" id="class-${esc(s.id)}" class="text-button" data-add="${esc(s.id)}" data-kinds="class" aria-label="Add class only, ${esc(label)}">Class only</button><button type="button" id="lab-${esc(s.id)}" class="text-button" data-add="${esc(s.id)}" data-kinds="lab" aria-label="Add lab only, ${esc(label)}">Lab only</button></p>` : ''}
            </div>
            ${button}
        </li>`;
}

function renderResults(courses) {
    const found = sections.length ? findSections(courses) : null;
    $('clearBtn').hidden = !found;
    // The course list and the results share one place: search to add, clear to manage.
    $('courses').hidden = Boolean(found) || courses.length === 0;
    if (!found) {
        $('resultStatus').textContent = sections.length
            ? 'Type a course code to see its sections, times and seats.'
            : $('feedStatus').textContent;
        draw('searchResults', '');
        return;
    }
    if (found.length === 0) {
        $('resultStatus').textContent = $('hideFull').checked || $('hideClash').checked
            ? 'No section matches. Untick "Hide full" or "Hide clashes" to see more.'
            : 'No section matches. Check the course code, or clear the section and day filters.';
        draw('searchResults', '');
        return;
    }

    const groups = new Map();
    found.slice(0, resultLimit).forEach(s => groups.set(s.code, [...(groups.get(s.code) || []), s]));
    $('resultStatus').textContent = `${plural(found.length, 'section')} in ${plural(new Set(found.map(s => s.code)).size, 'course')}`;
    draw('searchResults', [...groups.values()].map(group => {
        const exams = examFacts(group[0]);
        const sameExams = group.every(s => examFacts(s) === exams);
        return `
        <article class="course">
            <h3><b>${esc(group[0].code)}</b> ${esc(group[0].title)}</h3>
            <p class="facts"><span>${group[0].credit === null ? 'Credits not listed' : plural(group[0].credit, 'credit')}</span>${group[0].prerequisite ? `<span>Prerequisite: ${esc(group[0].prerequisite)}</span>` : ''}</p>
            ${sameExams ? `<p class="facts">${exams}</p>` : ''}
            <ul>${group.map(s => sectionRow(s, courses, !sameExams)).join('')}</ul>
        </article>`;
    }).join('') +
        (found.length > resultLimit ? `<button type="button" id="moreBtn" class="button quiet wide">Show ${Math.min(PAGE_SIZE, found.length - resultLimit)} more</button>` : ''));
}

// ---------- Routine ----------

// Gives overlapping blocks their own lane, so a clash shows side by side.
function placeInLanes(blocks) {
    const sorted = [...blocks].sort((a, b) => a.from - b.from || a.to - b.to);
    let cluster = [];
    let clusterEnd = 0;
    const close = () => cluster.forEach(b => { b.lanes = Math.max(...cluster.map(c => c.lane)) + 1; });
    sorted.forEach(block => {
        if (block.from >= clusterEnd) {
            close();
            cluster = [];
        }
        const busy = new Set(cluster.filter(c => c.to > block.from).map(c => c.lane));
        block.lane = 0;
        while (busy.has(block.lane)) block.lane++;
        cluster.push(block);
        clusterEnd = Math.max(clusterEnd, block.to);
    });
    close();
    return sorted;
}

// Shared by the page and the downloaded image, so both show the same week.
function weekLayout(shown) {
    const blocks = shown.flatMap(({ course, ghost }) => course.meetings.map(m =>
        ({ course, ghost, day: m.day, start: m.start, end: m.end, from: toMinutes(m.start), to: toMinutes(m.end) })));
    const days = DAYS.filter(d => d !== 'FRIDAY' || blocks.some(b => b.day === d));
    const from = Math.min(480, ...blocks.map(b => b.from));
    const to = Math.max(1110, ...blocks.map(b => b.to));
    const slots = [...SLOTS];
    while (slots.at(-1) + 90 < to) slots.push(slots.at(-1) + 90);
    return { blocks, days, from, to, slots };
}

const clock = minutes => formatTime(`${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`);

function renderWeek(courses) {
    const preview = previewId && sectionsById.get(previewId);
    // A preview shows the week as it would be, without the section it replaces.
    const replaced = preview ? replacedPicks(picks, preview, missingParts(preview), sectionsById) : [];
    const shown = courses.filter(c => !replaced.includes(c.pick)).map(course => ({ course, ghost: false }));
    if (preview) {
        missingParts(preview).forEach(kind =>
            shown.push({ course: resolvePick({ id: preview.id, kind, edits: {} }, sectionsById), ghost: true }));
    }

    const { blocks, days, from, to, slots } = weekLayout(shown);
    const percent = minutes => `${((minutes - from) / (to - from) * 100).toFixed(2)}%`;

    $('week').style.setProperty('--days', days.length);
    $('week').style.setProperty('--hours', (to - from) / 60);
    const label = minutes => clock(minutes).replace(/ (..)$/, '<small> $1</small>');
    draw('week', `
        <div class="week-days"><span></span>${days.map(d => `<span>${DAY_LABELS[d]}</span>`).join('')}</div>
        <div class="week-body">
            <div class="week-times">${slots.map(s => `<span style="top:${percent(s)}">${label(s)}</span>`).join('')}</div>
            ${slots.map(s => `<i class="slot-line" style="top:${percent(s)}"></i>`).join('')}
            ${days.map(day => `<div class="week-day">${placeInLanes(blocks.filter(b => b.day === day)).map(b => `
                <div class="block ${b.ghost ? 'ghost' : `ink-${b.course.pick.color}`} ${b.lanes > 1 ? `clashing lanes-${Math.min(b.lanes, 3)}` : ''} ${!b.ghost && b.course.pick.id === freshId ? 'fresh' : ''}"
                    style="top:${percent(b.from)};height:${((b.to - b.from) / (to - from) * 100).toFixed(2)}%;left:${b.lane / b.lanes * 100}%;width:${100 / b.lanes}%">
                    <b>${esc(b.course.name)}</b><span>${slots.includes(b.from) ? '' : `${formatTime(b.start)} `}${esc(b.course.room)}</span>
                </div>`).join('')}</div>`).join('')}
            ${blocks.length ? '' : '<p class="week-empty">Sections you add appear here</p>'}
        </div>`);
}

function renderDayList(courses) {
    const rows = courses.flatMap(course => course.meetings.map(m => ({ course, ...m })));
    draw('dayList', DAYS.map(day => [day, rows.filter(r => r.day === day).sort((a, b) => a.start.localeCompare(b.start))])
        .filter(([, list]) => list.length)
        .map(([day, list]) => `
            <h3>${DAY_LABELS[day]}</h3>
            <ul>${list.map(r => `
                <li>${formatRange(r.start, r.end)}, ${esc(r.course.name)}, ${esc(r.course.room)}</li>`).join('')}
            </ul>`).join(''));
}

function examRows(courses) {
    const exams = courses.flatMap(course => course.exams.map(e => ({ course, exam: e, ...e })))
        .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
    return [['Midterm', 'Midterms'], ['Final', 'Finals']]
        .map(([type, title]) => [title, exams.filter(e => e.type === type)]).filter(([, list]) => list.length);
}

function noExamNote(courses) {
    const names = courses.filter(missingExam).map(c => (missingExam(c) === 'exam' ? c.name : `${c.name} (${missingExam(c)})`));
    return names.length ? `No exam date listed for ${names.join(', ')}.` : '';
}

function renderExams(courses, clashes) {
    const rows = examRows(courses);
    const note = noExamNote(courses);
    const isClash = e => clashes.some(c => c.exams?.includes(e.exam));

    draw('exams', !rows.length && !note ? '' : `
        ${rows.map(([title, list]) => `
            <div class="exam-row">
                <h3>${title}</h3>
                <ol>${list.map(e => `
                    <li class="ink-${e.course.pick.color}${isClash(e) ? ' clashing' : ''}"><b>${esc(e.course.name)}</b><span>${shortDate(e.date)}</span><span>${formatRange(e.start, e.end)}</span></li>`).join('')}
                </ol>
            </div>`).join('')}
        ${note ? `<p class="hint">${esc(note)}</p>` : ''}`);
}

function missingNote(course) {
    const semester = course.pick.snap.semester;
    return !semester || !sections.some(s => s.semester === semester)
        ? 'From another semester. Remove it, or pick the section again.'
        : 'This section is no longer in the university list.';
}

function renderPicks(courses) {
    draw('picks', courses.map((c, i) => {
            const changes = changesSincePick(c.pick, sectionsById);
            const label = `${c.name} section ${c.section}`;
            return `
            <li>
                <div>
                    <h3><b class="mark ink-${c.pick.color}">${esc(c.name)}</b> ${esc(c.title)}</h3>
                    <p class="facts"><span>Section ${esc(c.section)}</span><span>${esc(formatMeetings(c.meetings)) || 'No class time listed'}</span><span>${esc(c.room || 'No room yet')}</span><span>${esc(c.faculty || 'Faculty not assigned')}${c.faculty && c.facultyLabel !== 'Faculty' ? ' (theory faculty)' : ''}</span></p>
                    ${c.missing && sections.length ? `<p class="notice">${missingNote(c)}</p>` : ''}
                    ${changes.length ? `<p class="notice">Changed since you added it. ${esc(changes.join('. '))}. <button type="button" id="seen-${i}" class="text-button" data-seen="${i}">Dismiss</button></p>` : ''}
                </div>
                <div class="pick-actions">
                    <button type="button" id="edit-${i}" class="text-button" data-edit="${i}" aria-label="Edit ${esc(label)}">Edit</button>
                    <button type="button" id="remove-${i}" class="text-button" data-remove="${i}" aria-label="Remove ${esc(label)}">Remove</button>
                </div>
            </li>`;
        }).join(''));
}

function render() {
    const focusedId = document.activeElement?.id;
    const courses = currentCourses();
    const clashes = findClashes(courses);
    // Two sections of one course still earn its credits once.
    const credits = new Map();
    courses.forEach(c => credits.set(c.code, Math.max(c.credit, credits.get(c.code) || 0)));
    const totals = `${plural(credits.size, 'course')}, ${courses.some(c => c.credit === null) ? 'at least ' : ''}${plural([...credits.values()].reduce((sum, c) => sum + c, 0), 'credit')}`;

    renderResults(courses);
    renderWeek(courses);
    renderDayList(courses);
    renderExams(courses, clashes);
    renderPicks(courses);
    draw('clashes', clashes.length
        ? `<ul class="clash-list">${[...new Set(clashes.map(c => c.text))].map(t => `<li>Clash: ${esc(t)}</li>`).join('')}</ul>` : '');
    $('routineTotals').textContent = courses.length ? totals : 'Nothing added yet';
    $('barTotals').textContent = totals;
    [$('imageBtn'), $('exportBtn'), $('bottomBar')].forEach(el => { el.hidden = courses.length === 0; });

    // Re-rendering replaces the buttons, so put keyboard focus back where it was.
    if (focusedId && document.activeElement?.id !== focusedId) {
        ($(focusedId) || $(focusedId.replace(/^(class|lab)-/, 'add-')))?.focus({ preventScroll: true });
    }
}

// ---------- Changing the routine ----------

function changePicks(change, message) {
    const before = structuredClone(picks);
    change();
    render();
    savePicks(message, () => {
        picks = before;
        render();
        savePicks('Undone');
        $('routineTitle').focus({ preventScroll: true });
    });
}

// A switch keeps what the student set for the course. Room and faculty belong to the old section.
function keptSettings(old) {
    const edits = {};
    ['name', 'title'].forEach(field => { if (old?.edits[field]) edits[field] = old.edits[field]; });
    return { reminder: old ? old.reminder : 10, edits };
}

function addSection(id, kinds) {
    const section = sectionsById.get(id);
    if (!section) return;
    const replaced = replacedPicks(picks, section, kinds, sectionsById);
    previewId = null;
    freshId = id;
    changePicks(() => {
        picks = picks.filter(p => !replaced.includes(p));
        const used = new Set(picks.map(p => p.color));
        const same = picks.find(p => p.id === id) || replaced[0];
        const free = [0, 1, 2, 3, 4, 5, 6, 7].find(c => !used.has(c));
        const color = same ? same.color : free ?? picks.length % 8;
        kinds.filter(kind => !hasPick(id, kind)).forEach(kind =>
            picks.push({ id, kind, color, ...keptSettings(replaced.find(p => p.kind === kind)), snap: section }));
    }, replaced.length
        ? `Switched ${section.code} from section ${resolvePick(replaced[0], sectionsById).section} to ${section.section}`
        : `Added ${section.code} section ${section.section}`);
    freshId = null;
}

function openEdit(index) {
    const course = currentCourses()[index];
    editing = { id: course.pick.id, kind: course.pick.kind, opened: course };
    $('editName').value = course.name;
    $('editCourseTitle').value = course.title;
    $('editFaculty').value = course.faculty;
    $('editRoom').value = course.room;
    $('editEmail').value = course.email;
    $('editReminder').value = course.pick.reminder ?? '';
    $('editDialog').showModal();
}

function saveEdit() {
    const { id, kind, opened } = editing;
    const pick = picks.find(p => p.id === id && p.kind === kind);
    if (!pick) return showToast('That course was removed in another tab');
    const { base } = resolvePick(pick, sectionsById);
    const values = {
        name: $('editName').value.trim() || base.name,
        title: $('editCourseTitle').value.trim() || base.title,
        faculty: $('editFaculty').value.trim(),
        room: $('editRoom').value.trim(),
        email: $('editEmail').value.trim()
    };
    // Store only what the student changed, so other fields still follow the university's updates,
    // even when an update arrives while this form is open.
    Object.entries(values).filter(([field, value]) => value !== opened[field]).forEach(([field, value]) => {
        if (value === base[field]) delete pick.edits[field];
        else pick.edits[field] = value;
    });
    pick.reminder = $('editReminder').value === '' ? null : Number($('editReminder').value);
    render();
    savePicks('Changes saved');
}

// ---------- Export ----------

const openedLinks = new Set();
const allEvents = () => currentCourses().flatMap(buildEvents);

function openExport() {
    openedLinks.clear();
    $('tabStatus').hidden = true;
    $('exportStatus').textContent = '';
    $('importHelp').open = false;
    renderExport();
    $('exportDialog').showModal();
}

function renderExport() {
    const courses = currentCourses();
    const events = allEvents();
    const exams = events.filter(e => !e.rule).length;
    const warnings = [
        ...new Set(findClashes(courses).map(c => `Clash: ${c.text}`)),
        ...courses.filter(c => c.missing && sections.length).map(c => `${c.name}: ${missingNote(c)}`),
        ...courses.filter(c => !buildEvents(c).some(e => e.rule)).map(c => `${c.name} has no ${c.meetings.length ? 'semester dates' : 'class time'} listed, so its classes are left out.`),
        ...courses.filter(missingExam).map(c => `${c.name} has no ${missingExam(c)} date listed. If it has one, add it to your calendar yourself.`),
        ...courses.flatMap(c => changesSincePick(c.pick, sectionsById).map(text => `${c.name} changed. ${text}`))
    ];

    $('exportSummary').textContent = `${plural(events.length - exams, 'weekly event')} until classes end, and ${plural(exams, 'exam')}. The university list has no holidays, so delete those days yourself.`;
    draw('exportWarnings', warnings.length
        ? `<div class="notice"><b>Check first</b><ul>${warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : '');
    $('downloadBtn').disabled = $('openTabsBtn').disabled = events.length === 0;
    draw('googleLinks', events.map((e, i) => `
        <li><a href="${esc(buildGoogleURL(e))}" id="google-${i}" target="_blank" rel="noopener noreferrer">${esc(e.title)}</a> <span>${esc(e.when)}</span></li>`).join(''));
    renderOpened();
}

function renderOpened() {
    const links = [...$('googleLinks').querySelectorAll('a')];
    links.forEach(a => a.classList.toggle('opened', openedLinks.has(a.href)));
    const left = links.filter(a => !openedLinks.has(a.href)).length;
    $('openTabsBtn').textContent = left === links.length ? `Open ${plural(left, 'Google Calendar tab')}`
        : left ? `Open the other ${plural(left, 'tab')}`
        : `Open all ${plural(links.length, 'tab')} again`;
}

function saveFile(blob, name) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

function downloadICS() {
    saveFile(new Blob([buildICS(allEvents())], { type: 'text/calendar;charset=utf-8' }), 'BRACU_Schedule.ics');
    $('importHelp').open = true;
    $('exportStatus').textContent = 'File downloaded. Import it using the steps above.';
}

// Browsers allow one new tab per click unless the user allows pop-ups for this site,
// so blocked events are reported and stay available as links.
function openGoogleTabs() {
    const links = [...$('googleLinks').querySelectorAll('a')];
    const unopened = links.filter(a => !openedLinks.has(a.href));
    const targets = unopened.length ? unopened : links;
    let blocked = 0;
    targets.forEach(link => {
        const tab = window.open(link.href, '_blank');
        if (!tab) {
            blocked++;
            return;
        }
        tab.opener = null;
        openedLinks.add(link.href);
    });
    renderOpened();
    const opened = targets.length - blocked;
    $('tabStatus').hidden = false;
    $('tabStatus').textContent = blocked
        ? `Opened ${opened}. Your browser blocked ${blocked}. Allow pop-ups for this site and press the button again, or use the links below.`
        : `Opened ${plural(opened, 'tab')}. Press Save in each one.`;
}

async function copyText() {
    const text = buildText(currentCourses());
    let copied = true;
    try {
        await navigator.clipboard.writeText(text);
    } catch {
        // The clipboard API is missing on plain http pages. The field must sit inside the open dialog to be selectable.
        const field = document.createElement('textarea');
        field.value = text;
        $('exportDialog').append(field);
        field.select();
        copied = document.execCommand('copy');
        field.remove();
        $('copyBtn').focus();
    }
    $('exportStatus').textContent = copied ? 'Routine copied.' : 'Your browser blocked copying. Allow clipboard access and try again.';
}

// ---------- Image ----------

// The image has its own fixed size, so a phone saves the same readable week as a laptop.
function drawRoutine(courses) {
    const WIDTH = 1200, EDGE = 40, TIMES = 84, HOUR = 66, EXAM_COLUMNS = 6, EXAM_HEIGHT = 76;
    const { blocks, days, from, to, slots } = weekLayout(courses.map(course => ({ course, ghost: false })));
    const rows = examRows(courses);
    const clashes = findClashes(courses);
    const untimed = courses.filter(c => c.meetings.length === 0).map(c => c.name);
    const notes = [untimed.length && `No class time listed for ${untimed.join(', ')}.`, noExamNote(courses)].filter(Boolean);
    const left = EDGE + TIMES;
    const weekTop = 132;
    const y = minutes => weekTop + (minutes - from) / 60 * HOUR;
    const examTop = y(to) + 28;
    const examHeights = rows.map(([, list]) => Math.ceil(list.length / EXAM_COLUMNS) * EXAM_HEIGHT + 16);
    const noteTop = examTop + examHeights.reduce((sum, h) => sum + h, 0);
    const height = Math.ceil(noteTop + notes.length * 32 + EDGE - 16);

    const canvas = document.createElement('canvas');
    canvas.width = WIDTH * 2;
    canvas.height = height * 2;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    ctx.textBaseline = 'top';
    const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const chalk = course => getComputedStyle(document.querySelector(`#picks .ink-${course.pick.color}`)).backgroundColor;

    // Shrinks a little to fit, then cuts with an ellipsis.
    const write = (text, x, top, size, { weight = 400, color = '#fff', width = Infinity, stretch = 'condensed' } = {}) => {
        const setSize = () => { ctx.font = `${weight} ${stretch} ${size}px "Anek Latin", "Helvetica Neue", Arial, sans-serif`; };
        setSize();
        while (ctx.measureText(text).width > width && size > 12) {
            size--;
            setSize();
        }
        if (ctx.measureText(text).width > width) {
            const letters = [...text];
            while (letters.length && ctx.measureText(`${letters.join('')}…`).width > width) letters.pop();
            text = `${letters.join('')}…`;
        }
        ctx.fillStyle = color;
        ctx.fillText(text, x, top);
        return ctx.measureText(text).width;
    };
    const tile = (course, clashing, x, top, width, tileHeight, lines) => {
        ctx.beginPath();
        // Safari before 16 has no roundRect.
        if (ctx.roundRect) ctx.roundRect(x + 1.5, top + 1.5, width - 3, tileHeight - 3, 6);
        else ctx.rect(x + 1.5, top + 1.5, width - 3, tileHeight - 3);
        ctx.fillStyle = chalk(course);
        ctx.fill();
        ctx.save();
        ctx.clip();
        if (clashing) {
            ctx.lineWidth = 7;
            ctx.strokeStyle = css('--alarm');
            ctx.stroke();
        }
        const pad = width < 100 ? 7 : 11;
        let lineTop = top + 10;
        [course.name, ...lines].forEach((line, i) => {
            write(line, x + pad, lineTop, i ? 16 : 20, { weight: i ? 500 : 700, color: css('--ink'), width: width - pad * 2 });
            lineTop += i ? 19 : 23;
        });
        ctx.restore();
    };

    ctx.fillStyle = css('--board');
    ctx.fillRect(0, 0, WIDTH, height);
    // The semester is known only while every section is in the current list.
    const title = courses.some(c => c.missing) ? 'Class routine' : `Class routine, ${semesterName()}`;
    const titleWidth = write(title, EDGE, 34, 34, { weight: 700, stretch: 'normal' });
    write($('routineTotals').textContent, EDGE + titleWidth + 20, 45, 20, { color: css('--board-soft'), stretch: 'normal' });

    const dayWidth = (WIDTH - EDGE - left) / days.length;
    days.forEach((day, i) => write(DAY_LABELS[day], left + i * dayWidth + 4, weekTop - 30, 20, { weight: 600 }));
    slots.forEach(slot => {
        ctx.fillStyle = css('--board-line');
        ctx.fillRect(EDGE, y(slot), WIDTH - EDGE * 2, 1);
        write(clock(slot), EDGE, y(slot) + 5, 17, { color: css('--board-soft') });
    });
    days.forEach((day, i) => placeInLanes(blocks.filter(b => b.day === day)).forEach(b => {
        const width = dayWidth / b.lanes;
        tile(b.course, b.lanes > 1, left + i * dayWidth + b.lane * width, y(b.from), width, y(b.to) - y(b.from),
            // Narrow clash tiles drop AM and PM, which the time column already shows.
            [b.course.room || 'No room yet', b.lanes > 1 ? formatRange(b.start, b.end).replace(/ [AP]M/g, '') : formatRange(b.start, b.end)]);
    }));

    const examWidth = (WIDTH - EDGE - left) / EXAM_COLUMNS;
    rows.forEach(([name, list], r) => {
        const top = examTop + examHeights.slice(0, r).reduce((sum, h) => sum + h, 0);
        write(name, EDGE, top + 10, 19, { weight: 600 });
        list.forEach((e, i) => tile(e.course, clashes.some(c => c.exams?.includes(e.exam)),
            left + i % EXAM_COLUMNS * examWidth, top + Math.floor(i / EXAM_COLUMNS) * EXAM_HEIGHT, examWidth, EXAM_HEIGHT,
            [shortDate(e.date), formatRange(e.start, e.end)]));
    });
    notes.forEach((note, i) => write(note, EDGE, noteTop + i * 32, 18, { width: WIDTH - EDGE * 2, stretch: 'normal' }));
    return canvas;
}

async function downloadImage() {
    try {
        // A canvas does not wait for the web font. Without it the fallback font is still readable.
        await document.fonts.load('700 20px "Anek Latin"').catch(() => {});
        const blob = await new Promise(done => drawRoutine(currentCourses()).toBlob(done, 'image/png'));
        if (!blob) throw new Error('The browser returned no image');
        saveFile(blob, 'BRACU_Routine.png');
        showToast('Image downloaded');
    } catch (error) {
        console.error(error);
        showToast('Could not make the image. Take a screenshot, or print the page instead.');
    }
}

// ---------- Toast ----------

function showToast(message, undo) {
    clearTimeout(toastTimer);
    $('toast').textContent = message;
    if (undo) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Undo';
        button.addEventListener('click', undo);
        $('toast').append(button);
    }
    $('toast').classList.add('visible');
    const delay = undo ? 8000 : 4000;
    const hide = () => {
        // Do not pull the Undo button away from someone who is on it.
        if ($('toast').matches(':hover, :focus-within')) toastTimer = setTimeout(hide, 1000);
        else hideToast();
    };
    toastTimer = setTimeout(hide, delay);
}

function hideToast() {
    clearTimeout(toastTimer);
    $('toast').classList.remove('visible');
    $('toast').textContent = '';
}

// ---------- Events ----------

function onSearchChange() {
    resultLimit = PAGE_SIZE;
    previewId = null;
    renderResults(currentCourses());
}

function setPreview(target) {
    const id = target?.closest?.('[data-preview]')?.dataset.preview || null;
    if (id === previewId) return;
    previewId = id;
    renderWeek(currentCourses());
}

$('courseSearch').addEventListener('input', onSearchChange);
['sectionFilter', 'dayFilter', 'hideFull', 'hideClash'].forEach(id => $(id).addEventListener('change', onSearchChange));

$('searchResults').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.id === 'moreBtn') {
        const firstNew = resultLimit;
        resultLimit += PAGE_SIZE;
        renderResults(currentCourses());
        $('searchResults').querySelectorAll('.section-row > button')[firstNew]?.focus();
    } else if (button.dataset.add) {
        addSection(button.dataset.add, button.dataset.kinds.split(' '));
    } else if (button.dataset.drop) {
        const id = button.dataset.drop;
        changePicks(() => { picks = picks.filter(p => p.id !== id); }, `Removed ${sectionsById.get(id).code}`);
    }
});
$('searchResults').addEventListener('mouseover', event => setPreview(event.target));
$('searchResults').addEventListener('mouseleave', () => setPreview(null));
$('searchResults').addEventListener('focusin', event => setPreview(event.target));
$('searchResults').addEventListener('focusout', event => setPreview(event.relatedTarget));

$('picks').addEventListener('click', event => {
    const { edit, remove, seen } = event.target.closest('button')?.dataset || {};
    if (edit) openEdit(Number(edit));
    if (remove) {
        const name = currentCourses()[remove].name;
        changePicks(() => { picks.splice(Number(remove), 1); }, `Removed ${name}`);
        ($(`remove-${Math.min(Number(remove), picks.length - 1)}`) || $('courseSearch')).focus();
    }
    if (seen) {
        picks[seen].snap = sectionsById.get(picks[seen].id);
        render();
        savePicks('Change noted');
        $(`edit-${seen}`).focus();
    }
});

$('clearBtn').addEventListener('click', () => {
    ['courseSearch', 'sectionFilter', 'dayFilter'].forEach(id => { $(id).value = ''; });
    onSearchChange();
    $('courseSearch').focus();
});

$('refreshBtn').addEventListener('click', refreshSections);
$('resetBtn').addEventListener('click', () => {
    if (!confirm('Remove all courses and your edits?')) return;
    changePicks(() => { picks = []; }, 'All courses removed');
    $('courseSearch').focus();
});

$('imageBtn').addEventListener('click', downloadImage);
$('exportBtn').addEventListener('click', openExport);
$('barExportBtn').addEventListener('click', openExport);
$('downloadBtn').addEventListener('click', downloadICS);
$('openTabsBtn').addEventListener('click', openGoogleTabs);
$('googleLinks').addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link) return;
    openedLinks.add(link.href);
    renderOpened();
});
$('copyBtn').addEventListener('click', copyText);
$('editForm').addEventListener('submit', saveEdit);

// Close on a backdrop click, but not on the dialog's own padding or a text selection dragged outside.
document.querySelectorAll('dialog').forEach(dialog => {
    const isOutside = ({ target, clientX, clientY }) => {
        const box = dialog.getBoundingClientRect();
        return target === dialog && (clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom);
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', event => { pressedOutside = isOutside(event); });
    dialog.addEventListener('click', event => {
        if (event.target.closest('[data-close]') || (pressedOutside && isOutside(event))) dialog.close();
    });
});

// Another tab changed the routine. Follow it, or the next save here would overwrite it.
window.addEventListener('storage', event => {
    if (event.key !== 'r2c.picks' && event.key !== null) return;
    picks = readPicks(readStore('r2c.picks'));
    hideToast();
    render();
    if ($('exportDialog').open) renderExport();
});

// A tab left open for hours would keep showing old seats.
function refreshIfStale() {
    if (!document.hidden && !$('refreshBtn').disabled && Date.now() - fetchedAt > 10 * 60 * 1000) refreshSections();
}
document.addEventListener('visibilitychange', refreshIfStale);
window.addEventListener('online', refreshIfStale);

// ---------- Start ----------

picks = readPicks(readStore('r2c.picks'));
const saved = readStore('r2c.sections');
if (Array.isArray(saved?.sections) && saved.sections.length && saved.sections.every(s => s?.id && s.code && s.title && s.section !== undefined && Array.isArray(s.meetings))) useSections(saved.sections, saved.fetchedAt);
render();
refreshSections();
