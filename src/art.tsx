import { useEffect, useRef, useState } from 'react';

/** Line drawings per exercise title. Sources and licence: CREDITS.md. */
const ART: Record<string, string> = {
  'Bench Press (Barbell)': 'bench-press',
  'Push Up': 'push-up',
  'Shoulder Press (Dumbbell)': 'seated-dumbbell-press',
  'Lateral Raise (Cable)': 'cable-lateral-raise',
  'Triceps Pushdown': 'tricep-pushdown',
  'Pull Up (Assisted)': 'assisted-pull-up',
  'Iso-Lateral Row (Machine)': 'machine-row',
  'Face Pull': 'face-pull',
  'Hammer Curl (Dumbbell)': 'hammer-curl',
  'Back Extension (Weighted Hyperextension)': 'back-extension',
  'Hack Squat (Machine)': 'hack-squat',
  'Goblet Squat': 'heel-elevated-goblet-squat',
  'Seated Leg Curl (Machine)': 'seated-leg-curl',
  'Hip Adduction (Machine)': 'hip-adduction-machine',
  'Standing Calf Raise (Machine)': 'standing-calf-raise',
  'Incline Bench Press (Dumbbell)': 'incline-dumbbell-press',
  'Romanian Deadlift (Smith Machine)': 'smith-machine-romanian-deadlift',
  'Leg Press (Machine)': 'leg-press',
  'Hanging Leg Raise': 'hanging-leg-raise',
};

export const Thumb = ({ hevy }: { hevy: string }) => (
  <span className="thumb">{ART[hevy] && <img src={`./art/${ART[hevy]}.webp`} width="48" height="48" alt="" />}</span>
);

/** The moving drawing. It is loaded and animated only while it is on screen. */
export function Drawing({ hevy, name }: { hevy: string; name: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const o = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { rootMargin: '80px' });
    if (ref.current) o.observe(ref.current);
    return () => o.disconnect();
  }, [hevy]);
  if (!ART[hevy]) return null;
  return <div className="drawing" ref={ref}>{seen && <img src={`./art/${ART[hevy]}.svg`} alt={`How to do: ${name}`} />}</div>;
}
