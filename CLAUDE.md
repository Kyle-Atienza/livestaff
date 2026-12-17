# LiveStaff

A real-time web app for teaching kids to read music notation in piano lessons.
The **teacher** writes notes on a staff on one device; **students** on other devices
see the same notation update live, plus a metronome and count-in that go with the song the teacher plays.

## Product rules (don't break these)

- Teacher is the only editor. Students are **read-only**: they see the score and metronome, nothing else editable.
- Every teacher edit appears on student screens within ~200 ms (when "Live edits" is on).
- "Live edits" off = teacher edits privately; a "Send N changes" button pushes them.
- Students must tap once ("Join lesson") before any sound — browsers block audio until a user gesture.
- Notation is the main view. All class settings live in a slide-in drawer, not on the main screen.
- Max **4 bars per staff line**; music wraps to the next line. Always leave room to keep writing at the end.
- Saved songs live **in the teacher's Supabase account** (the `songs` table, Row Level Security: a teacher reads and writes only their own rows).
  The teacher signs in with email + password; students never sign in and never receive the library, only the song that is open.
  Nothing is kept in `localStorage` any more (the old `livestaff.songs*` keys are removed on load). Editing and the room work signed out; saving and opening songs need a sign-in.
  The library starts with 10 **starter songs** (nursery rhymes, `music/starters.ts`), added once per account (`teacher_settings.starters_seeded`); a starter that is deleted stays deleted.

## Tech stack

- React + TypeScript + Vite
- **shadcn/ui** on **Tailwind CSS v4** — all UI controls (buttons, toggles, switches, drawer, inputs). Components live in `src/components/ui/` and are ours to edit.
- **lucide-react** — icons (comes with shadcn)
- **VexFlow** — renders the staff, notes, rests, clefs (SVG). We own the data; VexFlow only draws it.
- **Tone.js** — note playback and metronome. Use `Tone.getTransport()` for timing, never `setInterval`.
- **Zustand** — score + settings state (one store, `src/store/score.ts`)
- **Supabase** — Realtime (Broadcast for messages, Presence for connected devices), **Auth** (teacher email + password) and a **Postgres table** for saved songs. No server of our own.
  The schema is in `supabase/migrations/` (run it once in the dashboard's SQL Editor; there is no Supabase CLI set up here).
- **react-router-dom** — routes below

## Commands

```bash
npm install
npm run dev -- --host   # --host so tablets on the same Wi-Fi can open the Network URL
npm run build
npm run lint
```

Adding a shadcn component (never hand-write one that shadcn provides):
```bash
npx shadcn@latest add button button-group toggle toggle-group switch slider sheet tooltip badge input label card separator sonner popover
```

One-time shadcn setup (already done once the project exists): Tailwind via `@tailwindcss/vite`,
`@import "tailwindcss";` in `src/index.css`, `@/*` → `./src/*` path alias in `tsconfig.json`,
`tsconfig.app.json` and `vite.config.ts`, `@types/node`, then `npx shadcn@latest init`.

Env vars live in `.env.local` (never commit):
```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
```

Deploying (Netlify): build command `npm run build`, publish directory `dist`, and the same two `VITE_` variables set in the site's environment settings
(`.env.local` is not deployed, and a change needs a new deploy). `public/_redirects` sends every path to `index.html`, so `/teacher`, `/join` and `/room/:code`
open when typed or refreshed (without it Netlify answers "Page not found" for anything but `/`).

## Routes

| Path | Screen |
|---|---|
| `/teacher` | Teacher score editor (creates a room, shows its 4-digit code) |
| `/join` | Student enters room code + first name; this tap also unlocks audio |
| `/room/:code` | Student live lesson view |

## Folder structure

```
src/
  components/ui/           shadcn components (generated; edit styling here, not logic)
  components/              app components built from them (Toolbar, StatusBar, SettingsSheet, SongsSheet, MetronomeDots, LabelButton, HighlightMenu…)
  lib/utils.ts             shadcn `cn()` helper
  lib/supabase.ts          Supabase client (session persisted: the teacher stays signed in)
  lib/account.ts           Teacher sign in / sign up / sign out, and `useAccount()` (who is signed in)
  lib/songsDb.ts           The `songs` table: fetch the library (adds the starters once), save, delete; drops the old localStorage songs
  lib/useSongLibrary.ts    Keeps the store's song list in step with who is signed in (mounted once, on the teacher screen)
  store/score.ts           Zustand store: notes, selection, input mode, bpm, settings, undo/redo
  music/
    types.ts               Note / Score types (below)
    duration.ts            The six note lengths, and what a dot does to them
    ties.ts                Tie rules: which ties are valid, the tied run a note belongs to, what the Tie button would do
    slurs.ts               Slur rules: which slurs are valid, what the Slur button would do
    layout.ts              Split notes into bars and 4-bar systems; beat positions
    Staff.tsx              VexFlow rendering of one system; used by teacher AND student
    audio.ts               Tone.js: playback on the chosen instrument, the click track (count-in + metronome clicks), pitch → frequency
    metronome.ts           Click-track maths: which click is it now / which clicks does each go through the music have (no clock of its own)
    voice.ts               The three instruments (piano, guitar, electric piano): names and labels
    section.ts             A marked "section" (beat range) to practise: from a selection, still valid after an edit?
    highlights.ts          The teacher's temporary colour highlights (beat ranges + colour): paint, erase, which survive an edit
    labels.ts              The text written above a note: its length limit, and how a typed label is tidied
    songs.ts               Saved-song library, pure: database row ↔ song, upsert / remove, unsaved-changes check, the starter songs as library entries
    starters.ts            The 10 starter songs, written as text (`G4:1 E4:1 E4:2 | …`, bars of 4 beats) and turned into scores
    playhead.ts            Transport maths: where the music is at a given clock time (also used for the playhead line)
    PlayheadLine.tsx       The line sweeping the staff while playing; moved per animation frame, not through React state
    useClockOffset.ts      This screen's offset from the lesson (teacher) clock: 0 for the teacher
    keyboard.ts            Teacher keyboard shortcuts
  realtime/useRoom.ts      Join channel `room:<code>`, send/receive messages, presence
  pages/TeacherPage.tsx
  pages/JoinPage.tsx
  pages/StudentPage.tsx
```

## Data model

```ts
type Duration = 0.5 | 1 | 1.5 | 2 | 3 | 4;  // eighth, quarter, dotted quarter, half, dotted half, whole (in beats)

type Note = {
  id: string;
  rest: boolean;
  step: number;   // diatonic steps from E4 (bottom treble line) = 0. C4 = -2, G4 = 2, F5 = 8. Ignored if rest.
  dur: Duration;
  tied?: true;    // tied to the NEXT note (same sound, held through both). Left out, never false.
  slurred?: true; // slurred to the NEXT note (played smoothly, one arc over the run). Left out, never false.
  label?: string; // up to 12 characters written above the note (a finger number, a word, a lyric syllable). Left out, never empty.
};

type Score = {
  title: string;
  timeSignature: [4, 4];   // only 4/4 for now
  bpm: number;             // 40–200
  notes: Note[];           // sequential, no gaps; bar lines derived from cumulative beats
};
```

- Pitch range: A3 (`step -4`) to C6 (`step 12`). Treble clef only for now.
- Convert `step` → VexFlow key (`"e/4"`) and → frequency in one helper in `music/` — don't duplicate.
- Stem up when `step < 4` (below middle line B4), down otherwise.
- **Dotted notes:** only dotted quarter (1.5) and dotted half (3) exist. A dotted eighth (0.75) would need sixteenth notes after it
  and a dotted whole (6) is longer than a bar. `music/duration.ts` is the one list of lengths (the score check, starters and editor all use it).
- **Ties:** `tied` joins a note to the one after it. It only ever sits on a pitched note followed by a pitched note of the same `step`;
  `tidyTies` (`music/ties.ts`) takes away any that no longer make sense, after every edit and when a score arrives from the network.
  A tied run is ONE sound: `buildPlayback` merges it into a single event (struck once, held through all of it, under its first note's id)
  and every note of it lights up while it sounds. Ties are not merged into longer notes: two tied quarters stay two noteheads joined by an arc.
- **Slurs:** `slurred` joins a note to the one after it, for ANY two pitched notes (never a rest); a run of slurred notes is one slur, drawn as one arc
  from its first note to the first one that is not slurred on. Unlike a tie, every note is still its own sound and lights up on its own. A slurred note is
  played legato: held to 105% of its length (others 90%), so it overlaps the next note instead of leaving a gap. No overlapping or nested slurs.
  `tidySlurs` (`music/slurs.ts`) drops any that no longer make sense, like `tidyTies`. Both flags are optional on the wire, so an older screen simply ignores them.
- **Labels:** `label` is a few characters (`MAX_LABEL_LENGTH` = 12, tidied by `tidyLabel` in `music/labels.ts`) written above ONE note; it can be on a rest too.
  It belongs to the note, so it is saved with the song, travels with the score, is undoable and counts as a change (a label gives the student's note the "New!" badge).
  Changing a note's length keeps its label on the first piece; deleting the note, or writing another note over it, takes it away. `parseScore` rejects a label that is not text or is too long.
  It is drawn from the note's position (`notePositions`), so it sits in the same place whatever the screen size; one that would run into the next label is cut off with an ellipsis (`labelWidths`).
  A label is only ever drawn as text, never as markup.

## Realtime messages (channel `room:<code>`)

Teacher sends; students only listen. Keep payloads small and complete (send full state, not diffs).

| Event | Payload | When |
|---|---|---|
| `score` | `{ score, changedNoteId? }` | after edits, debounced ~100 ms |
| `display` | `{ showNoteNames, followMusic, section, highlights }` | on toggle, when a section is marked / cleared, or when a highlight is painted / erased |
| `transport` | `{ action: "play" \| "stop", startAt, bpm, loop, sound, section, voice, countIn }` | Play / Stop |
| `metronome` | `{ on, beatsPerBar, countInBars, click }` | on a toggle or option change (settings only: it never starts anything) |

- `section` is `{ from, to } | null`, in beats from the start of the score (not note ids, so a student needs no lookup).
  `voice` is `"piano" | "guitar" | "epiano"`. Both fields are optional on the wire (an older teacher screen omits them: no section, piano).
- `highlights` is a list of `{ from, to, color }` (beats, like `section`; `color` is `yellow | green | pink | purple`, at most 200). It is optional on the wire (older screen: none),
  and a colour this screen does not know is left out rather than breaking the message. Highlights are **temporary**: they live in the store's `display`, are not part of the score,
  not saved with the song and not in the undo history, and a different song starts with none. An edit that moves the beats under one drops it (the same rule as `section`).
- **The playhead is not broadcast either.** It is drawn from the transport's `startAt` and this device's clock offset,
  exactly like the sound, so teacher and students are on the same beat with no messages while it moves.
- **The metronome is a click track tied to the song, not a clock of its own.** There is no standalone metronome: clicks sound
  only while the music plays (Play / loop), on exactly the same beat grid as the notes, so they cannot drift apart. `transport.startAt`
  is when the music (beat 0) sounds; `transport.countIn` is how many beats of count-in clicks come just before it (0, or 1 or 2 bars
  × beats per bar), so the count-in is `startAt - countIn × beat` onwards. Count-in is independent of the Metronome switch (it clicks
  even with the metronome off), is Off by default, and happens once per Play (a looped section goes round without counting in again).
  Each go through the music restarts its bar count, so a looped section always comes back on an accented beat 1.
  Students hear the clicks only when `sound` is on (the same flag as the notes).
- **Never broadcast every click.** Each device schedules its own from `startAt` + bpm and its clock offset (estimated on join; asked again
  every 3 s until the teacher answers, and as soon as the teacher's messages arrive, so a student who opened the room first still syncs).
- **`startAt` = teacher time + `LEAD_MS` (500 ms)** (`realtime/clock.ts`). A device needs the message plus ~120 ms to place its first sound;
  at 300 ms about one Play in five lost its first click/note on the student.
- Use **Presence** for the connected-student list (`{ name, device }`).
- A student joining mid-lesson must get current state immediately (teacher re-broadcasts on presence `join`).

## Teacher editor (MuseScore-style)

Layout top → bottom: compact header (logo, title, Live pill, student count, room code, "See student screen")
→ toolbar → score on a white "page" → status bar. Settings drawer slides in from the right.

Toolbar, two rows. Row 1: Note input (N) | Note / Rest toggle (R) | durations eighth·quarter·half·whole (4·5·6·7, icons
switch to rest symbols in Rest mode) + Dotted (.) | Tie (T) · Slur (S) | Label (Enter) · Highlight (H) | Undo · Redo · Delete. Row 2: Play · Stop · Loop · Section (L) | Metronome toggle (clicks along with the song) + Count-in Off / 1 bar / 2 bars (right beside it) | Songs | Class settings.
Play always starts from the beginning (of the marked section, if there is one), even while playing; Stop is its own button; Space still toggles.

**Section:** select notes (click, Shift+click), press Section (L). That band is highlighted on the teacher's and every student's
staff, Loop turns on, and Play goes round just that part (turn Loop off to play it once). Pressing it again clears it, with a
different selection it moves there. An edit that moves the beats under it (a length change, writing over or inserting before it)
clears it; changing pitches does not. The playhead (a thin orange line) sweeps the staff while playing, on every screen.

**Selecting:** click a note; Shift+click or Shift+←/→ grows the selection; **drag across the music** to select the notes the pointer passes over, like dragging across text
(from a note, or from empty staff, which starts at the nearest note; down to the next line works too; not while note input is on, where a click writes a note). A run of two or more selected
notes also gets a faint band behind it. On a touch screen a sideways drag selects and a vertical one still scrolls the page. Every action works on the selected run.

**Highlights (temporary) and labels (saved):** *Highlight* works like a word processor's highlighter (button or **H**): one click puts the colour picked last (yellow to begin with) on the selected notes as a
band behind them, and again takes it off. The arrow beside it opens the four colours (yellow, green, pink, purple), the eraser and "Clear all highlights"; picking a colour also becomes the button's colour.
The faint **blue band** of a plain selection is the teacher's own and is never sent (selecting is also how they edit privately); only a colour highlight reaches the students. The band shows on the teacher's and every student's
staff at once, is drawn behind the Section band, and **clicking empty staff inside a highlight selects every note it covers**, so the existing actions work on it. It is for the lesson,
not the song. *Label* (Enter) opens a box for the text above the one selected note (Enter saves, Esc cancels, Remove clears); it is saved with the song.

**Songs:** a left-hand drawer (`SongsSheet`): sign in (or create an account), rename the open song, Save, Save a copy, New song, open or delete saved ones
(the starter songs are listed as "Starter song" until the teacher saves their own version). Save and delete go to the database and can fail
(a toast says so; the screen is left alone). Opening or
starting a song over unsaved work asks first. A badge in the header says "Unsaved".

**Dots, ties and slurs (editing rules):** Dotted (.) adds or takes away the dot on the selected note, or on the length being written (it stays on while
you pick another length; a plain length key on a selected note gives the plain length). Only quarter and half can be dotted; otherwise a notice says why.
Tie (T) needs two or more selected notes: it ties every neighbouring pair when they are all the same pitch (no rests), and unties them when they are already
tied. **A note that runs over a bar line is never refused:** it is split at the bar line into tied notes, using the biggest piece that starts where it can
(a whole note on beat 3 = two tied halves; on beat 2 = a dotted half tied to a quarter in the next bar; a rest is split into plain rests, with no tie).
Writing still overwrites what it covers, including in the next bar. Moving the pitch of one note of a tied run moves the whole run; turning a note into a rest
or deleting it takes its tie away. Slur (S) needs two or more selected notes of any pitch (no rests): it slurs the whole run, and again unslurs it. Changing pitches keeps a slur; turning a
note into a rest or deleting it breaks it there; a slurred note that is split over a bar line keeps the slur on its last piece.
The ghost note says "+ tie over the bar line" while hovering such a spot. A new note leaves the LAST piece selected
(so the next letter goes after it); changing the length of a selected note keeps the first piece selected.

Input: pick a duration → enters note input mode → hover shows a translucent ghost note with its pitch
name (e.g. "G4") → click on the staff places it (y = pitch, x = insert position). New note becomes selected.

Keyboard shortcuts (focus must be on the score area — attach to that element, not `window`):

| Key | Action |
|---|---|
| Del / Backspace | delete selected |
| ↑ / ↓ (Shift = octave) | change pitch of selected |
| ← / → | select previous / next |
| N | toggle note input |
| R | toggle note / rest input |
| 4 5 6 7 | eighth / quarter / half / whole (changes selected note if not in input mode) |
| . | dot / undot the selected note (or the length being written) |
| T | tie / untie the selected notes (two or more, same pitch) |
| S | slur / unslur the selected notes (two or more, any pitch, no rests) |
| 0 | turn selected note into rest, or back |
| A–G | insert that note after selection, nearest octave to previous note |
| Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z | undo / redo |
| L | mark the selected notes as the section to loop (again: clear it) |
| Enter | write a label above the selected note (one note) |
| H | highlight the selected notes in the last colour used (again: take it off) |
| Space | play / stop |
| Esc | close drawer → exit input mode → deselect |

Status bar shows mode, hint text, and selection (e.g. "G4 quarter note · bar 4, beat 2").

Settings drawer: Tempo & metronome (bpm −/+/slider, beat dots, Metronome switch, beats per bar, click sound; the count-in is on the toolbar),
Playback (instrument: piano / guitar / electric piano, students hear playback, loop), What students see (live edits, note names, follow the music),
Room (code, connected devices).

## Student screen

Big, friendly, read-only. Live pill, "Tap for sound" button, title, notice when the teacher changes a
note ("New!" badge on that note), large staff with letter-name circles under notes (if enabled),
currently playing note in orange, the playhead line, the marked section as a pale band, the teacher's highlights as coloured bands, the labels above the notes, and four big metronome dots (beat 1 accented)
that appear while a click sounds, with "Get ready…" during the count-in (the playhead starts when the music does).

## Which shadcn component for what

| UI | shadcn |
|---|---|
| Settings drawer | `Sheet` (side="right") — Esc and overlay click close it for free |
| Songs drawer | `Sheet` (side="left"), `Input` for the title and the sign-in form (`AccountForm`), `Button`s, `Badge` |
| Loop, Section | `Toggle` (+ lucide `Repeat`, `Highlighter`) |
| Label, Highlight | `Popover` (+ `Button`, `Input`, `Label`; lucide `Type`, `Paintbrush`, `ChevronDown`, `Eraser`): the label box, and the row of colour swatches behind the Highlight arrow |
| Dotted, Tie, Slur | `Toggle`, with icons made like the length buttons from the Noto Music quarter-note glyph: a note with its dot; two notes with an arc under; three rising notes with an arc over |
| Instrument | `ToggleGroup` type="single" |
| Count-in (toolbar) | `ButtonGroup` of `Button`s with radio behaviour: Radix `RadioGroup.Root`/`.Item` with `asChild` (one tab stop, arrows move and choose) |
| Note input button | `Toggle` |
| Note / Rest switch, duration buttons, beats-per-bar | `ToggleGroup` type="single" |
| Undo, Redo, Delete, Play, Metronome | `Button` (variant ghost/outline/default) + lucide icons |
| Shortcut hints on toolbar buttons | `Tooltip` (e.g. "Quarter note (5)") |
| Settings on/off rows | `Switch` + `Label` |
| Tempo | `Slider` (40–200, step 2) plus −/+ `Button`s |
| Live pill, room code, "New!" | `Badge` |
| Join form | `Card`, `Input`, `Label`, `Button` |
| "Teacher changed a note", connection lost | `sonner` toast |

The staff itself is **not** shadcn — it's VexFlow SVG inside `Staff.tsx`. Music glyphs in buttons
(rests, note values) can use small inline SVGs or Noto Music text; everything else uses lucide icons.

## Design tokens

- Fonts: **Nunito** (700–900) headings/student UI, **Inter** teacher UI, **Noto Music** for clef/rest glyphs in UI
- Ink `#1B1F3B` · Muted text `#5A6079` · Border `#E3E7F1` · Teacher bg `#E9ECF3` · Student bg `#EAF0FF`
- Blue (selection, primary actions) `#2F5BEA` · Blue soft `#E8EEFF`
- Orange (playing note, metronome beat) `#E07A12` / `#F6B26B` · Orange soft `#FFF1E3`
- Green (live) `#1E8E5A` / soft `#E3F5EC`
- Touch targets ≥ 44 px on student screens; text contrast ≥ 4.5:1; icon buttons need `aria-label`.
- Set these as shadcn theme variables in `src/index.css` (`:root`): `--primary` = blue, `--foreground` = ink,
  `--muted-foreground` = muted text, `--border` / `--input` = border, `--ring` = blue, `--radius: 0.75rem`.
  Add custom `--playing` (orange) and `--live` (green) and expose them via `@theme inline` so classes like
  `bg-playing` work. Highlight colours are `--highlight-yellow|green|pink|purple` (`bg-highlight-yellow/45` behind the notes, whole on a swatch). Use these tokens in components — no hard-coded hex values in JSX.
- Light mode only for now.

## Conventions

- Function components + hooks only. TypeScript strict; no `any` in music/ or realtime/.
- Score logic (layout, insert, pitch math) is **pure functions** in `music/` with unit tests (Vitest).
- `Staff.tsx` re-renders VexFlow into a `ref` div in `useEffect`; clear the div before each draw.
  Make the `Beam`s **before** drawing the notes and draw them after: a note only leaves out its flag if its beam exists when it is drawn
  (otherwise every beamed eighth shows a flag as well). A beam draws its notes' stems itself; they are tagged `data-part-of` (as are ties and slurs, which are drawn after all the notes of a line, a half arc reaching the edge where one crosses to the next line) so colour and clicks still reach the note.
- One source of truth: Zustand store → (teacher) broadcast; (student) incoming message → store → render.
- Keep components small. Build UI from shadcn components + Tailwind utility classes; merge classes with `cn()`.
  No other UI or CSS libraries, and no CSS modules.
- Import with the `@/` alias (`@/components/ui/button`), not long relative paths.

## Build order

0. Tailwind + shadcn setup, theme tokens in `index.css`, add the components listed above
1. Data model + layout functions + tests
2. `Staff.tsx` rendering a hard-coded score with 4-bar wrapping
3. Tone.js playback with playing-note highlight
4. Teacher editing: toolbar, input mode, click-to-place, shortcuts, undo/redo
5. Supabase room: teacher broadcasts `score`, student renders it
6. Click-track/count-in sync via `startAt`, presence, settings drawer, join flow

Seed score for development: "Mary Had a Little Lamb" (traditional, 8 bars, 4/4, quarter rest in bar 6, whole note C4 at the end).
