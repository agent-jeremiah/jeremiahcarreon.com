// Drawing helpers and places for the kit's components.
//
// Each component is drawn for one place: the place its station stood in
// the second pass of prior authorization. It moves with its station's x,
// by one shift. So prior authorization, which stands its cast where it
// always did, draws exactly as it did.

/** A number, as the text an SVG attribute takes. */
export const n = (value: number) => String(value);

/** A line of writing, as a pen stroke with a little waver in it. */
export const stroke = (left: number, y: number, width: number) =>
  `M${n(left)} ${n(y)} q${n(width / 4)} -3 ${n(width / 2)} 0 t${n(width / 2)} 0`;

/** A small five-point star, the tag a request carries. */
export const starAt = (x: number, y: number) =>
  Array.from({ length: 10 }, (_, at) => {
    const radius = at % 2 === 0 ? 11 : 5;
    const angle = (Math.PI / 5) * at - Math.PI / 2;
    const px = x + radius * Math.cos(angle);
    const py = y + radius * Math.sin(angle);
    return `${at === 0 ? "M" : "L"}${px.toFixed(1)} ${py.toFixed(1)}`;
  }).join(" ") + " Z";

/**
 * The shift that moves a drawing made for one place to another. None at
 * all when it stands where it was made.
 */
export const shift = (x: number, design: number) =>
  x === design ? undefined : `translate(${n(x - design)} 0)`;

/** The floor line. Everything stands on it. */
export const FLOOR = 600;

// Where each drawing was made: the middle of each station in the second
// pass of prior authorization.
export const D = 220;
export const E = 560;
export const A = 900;
export const L = 1440;
export const M = 1700;
export const F = 1830;
export const I = 1960;
/** Where the job is drawn: inside the desk's monitor. */
export const J = { x: 155, y: 370 } as const;
/** The chips' column beside the robot, and the record's lines and the letter's blanks. */
export const CHIP = { x: 1150, y: 250, gap: 46 } as const;
export const RECORD_LINE = { y: 320, gap: 28 } as const;
export const BLANK = { y: 300, gap: 36 } as const;
