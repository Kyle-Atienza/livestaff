import type { ReactNode } from 'react'
import { Minus, Plus } from 'lucide-react'
import { MetronomeDots } from '@/components/MetronomeDots'
import { ON } from '@/components/toggleStyles'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { changeTempo, chooseVoice, toggleMetronome } from '@/music/lessonActions'
import { BEATS_PER_BAR_CHOICES, CLICK_SOUNDS, type ClickSound } from '@/music/metronome'
import { MAX_BPM, MIN_BPM } from '@/music/types'
import { VOICES, VOICE_LABEL, isVoice } from '@/music/voice'
import { useScoreStore } from '@/store/score'

/** The tempo slider and the − / + buttons all move in these steps. */
const BPM_STEP = 2

const CLICK_LABEL: Record<ClickSound, string> = { click: 'Click', wood: 'Wood', beep: 'Beep' }

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 px-4">
      <h3 className="text-sm font-extrabold tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  )
}

/** A label on the left and its switch on the right; clicking the label flips the switch. */
function SwitchRow({
  id,
  label,
  hint,
  checked,
  onCheckedChange,
}: {
  id: string
  label: string
  hint?: string
  checked: boolean
  onCheckedChange: (on: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex flex-col">
        <Label htmlFor={id} className="text-sm font-semibold">
          {label}
        </Label>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  )
}

type SettingsSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  roomCode: string
  /** The metronome dot to light (0 = beat 1), or null when no click is sounding. */
  activeBeat: number | null
  /** The sheet gave focus back: send it to the score so the shortcuts work again. */
  onClosed: () => void
}

/** The slide-in drawer with every class setting. Esc and a click on the dimmed page close it (Sheet does that for us). */
export function SettingsSheet({ open, onOpenChange, roomCode, activeBeat, onClosed }: SettingsSheetProps) {
  const bpm = useScoreStore((s) => s.score.bpm)
  const metronome = useScoreStore((s) => s.metronome)
  const liveEdits = useScoreStore((s) => s.liveEdits)
  const display = useScoreStore((s) => s.display)
  const hearPlayback = useScoreStore((s) => s.hearPlayback)
  const loop = useScoreStore((s) => s.loop)
  const voice = useScoreStore((s) => s.voice)
  const students = useScoreStore((s) => s.students)
  const { setLiveEdits, setShowNoteNames, setFollowMusic, setHearPlayback, setLoop, setMetronomeOptions } =
    useScoreStore.getState()

  const joinUrl = `${window.location.origin}/join`

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="gap-5 overflow-y-auto pb-6"
        onCloseAutoFocus={(event) => {
          event.preventDefault() // not back to the button: back to the score
          onClosed()
        }}
      >
        <SheetHeader>
          <SheetTitle className="text-lg font-extrabold">Class settings</SheetTitle>
          <SheetDescription>Changes reach every student screen straight away.</SheetDescription>
        </SheetHeader>

        <Section title="Tempo & metronome">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              aria-label="Slower"
              disabled={bpm <= MIN_BPM}
              onClick={() => changeTempo(bpm - BPM_STEP)}
            >
              <Minus />
            </Button>
            <Slider
              aria-label="Tempo"
              min={MIN_BPM}
              max={MAX_BPM}
              step={BPM_STEP}
              value={[bpm]}
              onValueChange={([value]) => changeTempo(value)}
              className="flex-1"
            />
            <Button
              variant="outline"
              size="icon"
              aria-label="Faster"
              disabled={bpm >= MAX_BPM}
              onClick={() => changeTempo(bpm + BPM_STEP)}
            >
              <Plus />
            </Button>
          </div>
          <p className="text-center text-2xl font-extrabold" aria-live="off">
            {bpm} <span className="text-sm font-semibold text-muted-foreground">BPM</span>
          </p>

          <MetronomeDots beatsPerBar={metronome.beatsPerBar} active={activeBeat} className="py-1" />

          <SwitchRow
            id="metronome-on"
            label="Metronome"
            hint="Clicks along with the song, and only while it plays"
            checked={metronome.on}
            onCheckedChange={toggleMetronome}
          />

          <div className="flex items-center justify-between gap-4">
            <span className="text-sm font-semibold" id="beats-label">
              Beats per bar
            </span>
            <ToggleGroup
              type="single"
              variant="outline"
              aria-labelledby="beats-label"
              value={String(metronome.beatsPerBar)}
              onValueChange={(value) => value && setMetronomeOptions({ beatsPerBar: Number(value) })}
            >
              {BEATS_PER_BAR_CHOICES.map((beats) => (
                <ToggleGroupItem key={beats} value={String(beats)} aria-label={`${beats} beats per bar`} className={ON}>
                  {beats}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <div className="flex items-center justify-between gap-4">
            <span className="text-sm font-semibold" id="click-label">
              Click sound
            </span>
            <ToggleGroup
              type="single"
              variant="outline"
              aria-labelledby="click-label"
              value={metronome.click}
              onValueChange={(value) => value && setMetronomeOptions({ click: value as ClickSound })}
            >
              {CLICK_SOUNDS.map((sound) => (
                <ToggleGroupItem key={sound} value={sound} className={ON}>
                  {CLICK_LABEL[sound]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </Section>

        <Separator />

        <Section title="Playback">
          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold" id="voice-label">
              Instrument
            </span>
            <ToggleGroup
              type="single"
              variant="outline"
              aria-labelledby="voice-label"
              value={voice}
              onValueChange={(value) => isVoice(value) && chooseVoice(value)}
              className="w-full"
            >
              {VOICES.map((choice) => (
                <ToggleGroupItem key={choice} value={choice} className={`${ON} flex-1 whitespace-nowrap`}>
                  {VOICE_LABEL[choice]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <span className="text-xs text-muted-foreground">Students hear the same instrument on their own screens.</span>
          </div>
          <SwitchRow
            id="hear-playback"
            label="Students hear playback"
            hint="Off: they see the notes light up, silently"
            checked={hearPlayback}
            onCheckedChange={setHearPlayback}
          />
          <SwitchRow
            id="loop"
            label="Loop"
            hint="Goes round and round: the marked section, or the whole song"
            checked={loop}
            onCheckedChange={setLoop}
          />
        </Section>

        <Separator />

        <Section title="What students see">
          <SwitchRow
            id="live-edits"
            label="Live edits"
            hint="Off: edit privately, then send the changes"
            checked={liveEdits}
            onCheckedChange={setLiveEdits}
          />
          <SwitchRow id="note-names" label="Note names" checked={display.showNoteNames} onCheckedChange={setShowNoteNames} />
          <SwitchRow
            id="follow-music"
            label="Follow the music"
            hint="Scrolls to the line that is playing"
            checked={display.followMusic}
            onCheckedChange={setFollowMusic}
          />
        </Section>

        <Separator />

        <Section title="Room">
          <div className="flex items-center justify-between gap-4">
            <span className="text-sm font-semibold">Room code</span>
            <Badge variant="outline" className="h-8 px-3 text-lg font-extrabold tracking-widest">
              {roomCode}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Students open <span className="font-semibold break-all text-foreground">{joinUrl}</span> and type the code.
          </p>

          <h4 className="text-sm font-semibold">Connected devices</h4>
          {students.length === 0 ? (
            <p className="text-sm text-muted-foreground">No one has joined yet.</p>
          ) : (
            <ul className="flex flex-col gap-1.5" aria-label="Connected devices">
              {students.map((student) => (
                <li
                  key={student.id}
                  data-preview={student.preview ? '' : undefined}
                  className="flex items-center justify-between gap-3 rounded-lg bg-primary-soft px-3 py-2"
                >
                  <span className="truncate font-semibold">{student.preview ? 'Your preview' : student.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{student.device}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </SheetContent>
    </Sheet>
  )
}
