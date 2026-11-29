import type { Ref } from "react";
import { Key } from "./Key";

type Props = {
  soundOn: boolean;
  /** The browser can make sound (Web Audio). */
  soundAvailable: boolean;
  onSound: () => void;
  touring: boolean;
  /** The tour has rolls to show (the static demo). */
  canTour: boolean;
  onTour: () => void;
  tourKeyRef?: Ref<HTMLButtonElement>;
};

/**
 * SOUND and TOUR. Both keys stay down while they are on (aria-pressed), and both are
 * real buttons, so Tab, Enter and Space work.
 */
export function ShowKeys({ soundOn, soundAvailable, onSound, touring, canTour, onTour, tourKeyRef }: Props) {
  return (
    <div className="key-group show-keys" role="group" aria-label="Sound and tour">
      <Key
        pressed={soundAvailable ? soundOn : false}
        onClick={onSound}
        disabled={!soundAvailable}
        label={soundAvailable ? undefined : "Sound (this browser cannot play sound)"}
      >
        Sound
      </Key>
      <Key pressed={touring} onClick={onTour} disabled={!canTour && !touring} keyRef={tourKeyRef}>
        Tour
      </Key>
    </div>
  );
}
