import { z } from "zod";
import { AssetRefSchema, sceneBase, specSchema } from "../shared/schema";
import { CameraSchema, PoseSchema } from "./camera";
import { PART_ID } from "./parts";
import { BeatSchema, EasingSchema } from "./time";

export const PIXEL_MACHINE_ID = "pixel-machine";
export const PIXEL_MACHINE_VERSION = 1;

const n = (min: number, max: number) => z.number().min(min).max(max);
const Vec3 = z.tuple([n(-20, 20), n(-20, 20), n(-20, 20)]);
const PartRef = z.string().regex(PART_ID, "A part id of the object").describe("Id of a part of the video's object");
const caps = (max: number) => z.string().min(1).max(max);

// ---------------------------------------------------------------------------
// The HUD: a multiplier tag, a 12-screw gauge, and a counter on a mint LCD.

export const HUD_ICONS = ["key", "bolt", "gear", "clock", "lock", "heart"] as const;

export const HudSchema = z
  .strictObject({
    tag: caps(14).describe('The multiplier tag at the start, in the yellow pill: "REAL SPEED", "2048-BIT", "1X ZOOM". Capitals'),
    plate: caps(16).describe('Label of the counter, printed in two lines on the yellow plate: "MOTOR RPM", "N DIGITS". The last word goes on the second line'),
    counter: z.number().int().min(0).max(99999).describe("The counter's value at the start (5 digits on the mint LCD)"),
    gauge: z.number().int().min(0).max(12).describe("Screws lit on the 12-screw gauge at the start (12: full)"),
    icon: z.enum(HUD_ICONS).optional().describe("Icon on the navy cap at the right end (default bolt)"),
    flash: caps(12).optional().describe('What the tag flashes in red when a chapter opens (default "×2 FASTER!")'),
  })
  .describe("The persistent HUD at the top of every frame: the hook of the style. It is the truth of the scene: the counter and gauge change with what the machine does");
export type Hud = z.infer<typeof HudSchema>;

export const HudStepSchema = z.strictObject({
  tag: caps(14).optional().describe("New tag text"),
  counter: z.number().int().min(0).max(99999).optional().describe("New counter value; the LCD rolls to it like an odometer"),
  gauge: z.number().int().min(0).max(12).optional().describe("New number of lit screws"),
  flash: caps(12).optional().describe('Flash this in the red pill for a beat as the step lands (e.g. "×2 BITS!"), with the ×2 sprite and a power-up sound'),
});

export const HudChangeSchema = z
  .strictObject({
    steps: z.array(HudStepSchema).min(1).max(16).describe("HUD states in order; each one holds until the next"),
    at: BeatSchema.optional().describe("When the first step lands (default: the scene's start)"),
    every: n(0.1, 5).optional().describe("Seconds between steps (default 0.3: a quick ramp; 0.6 for doubling with flashes)"),
  })
  .describe("The HUD changing during the scene: the dive ramps the multiplier down, the return ramps it back up");

// ---------------------------------------------------------------------------
// What the machine does in a scene.

/** A value that changes in a scene: the shorthand is the target value, starting at the scene's start. */
const change = <T extends z.ZodType>(value: T, what: string, def: string) =>
  z
    .union([
      value,
      z.strictObject({
        to: value,
        at: BeatSchema.optional().describe("When it starts (default: the scene's start)"),
        seconds: n(0, 10).optional().describe(`How long the change takes (default ${def})`),
      }),
    ])
    .optional()
    .describe(what);

export const LabelSchema = z
  .strictObject({
    text: caps(22).describe('Short name in capitals, e.g. "SUN GEAR", "P = 61"'),
    part: PartRef.describe("The part the leader line points at (its anchor)"),
    side: z.enum(["left", "right"]).optional().describe("Which frame edge the tag sits on (default: the side of the frame the part is on)"),
    at: BeatSchema.optional().describe("When it types on (default: 0.3 s apart from the scene's start + 0.6 s)"),
    dy: n(-600, 600).optional().describe("Moves the tag up (negative) or down from the part's height, in output pixels, to keep tags apart"),
  })
  .describe("A callout label: a cream tag beside the object (on the side you pick, clamped to the frame) with a leader line to a part");

export const PlaqueSchema = z
  .strictObject({
    part: PartRef.describe("The part it hangs under (its anchor): e.g. the gears or a counter"),
    head: caps(14).describe('What it measures, on the gold head: "MULTIPLY", "FACTOR"'),
    steps: z
      .array(
        z.strictObject({
          value: caps(14).describe('The big value on the mint LCD: "1 STEP", "2^512 TRIES" (^ makes a superscript)'),
          sub: z.string().max(24).optional().describe('Small line under it: "61 × 53 = 3233", "BRUTE FORCE" (carries over when left out)'),
        }),
      )
      .min(1)
      .max(16)
      .describe("What it shows, in order: each step holds until the next"),
    at: BeatSchema.optional().describe("When it pops in (default: the scene's start + 0.6 s)"),
    every: n(0.1, 5).optional().describe("Seconds between steps (default 0.6: match the HUD and the counter, e.g. start it one `every` before the HUD's first step)"),
    dy: n(-900, 900).optional().describe("Moves it down (positive) or up from the part's anchor, in output pixels"),
  })
  .describe("A plaque: a gold head, a mint LCD value and a small line, hanging under a part: the score of the scene (MULTIPLY: 1 STEP; FACTOR: 2^1024 TRIES)");
export type Plaque = z.infer<typeof PlaqueSchema>;

export const PictureSchema = z
  .strictObject({
    svg: AssetRefSchema.describe('An SVG asset ("asset:<id>", upload_asset kind "svg"): a key profile, a cross-section, a diagram, a logo. The style rasterises it on its pixel grid, snaps every colour to the palette and outlines it'),
    head: caps(16).optional().describe('Text on the gold head above it, e.g. "THE KEY", "PIN STACK" (default: none)'),
    at: BeatSchema.optional().describe("When it pops in (default: the scene's start + 0.6 s)"),
    until: BeatSchema.optional().describe("When it goes (default: the scene's end)"),
    side: z.enum(["left", "center", "right"]).optional().describe("Where it sits across the frame (default center; in 16:9 left and right are the halves beside the object)"),
    y: n(0, 1).optional().describe("Height of its centre in the safe area: 0 top, 1 bottom (default 0.25: high, clear of most objects)"),
    width: n(0.15, 1).optional().describe("Its width as a share of the frame's width (default 0.62; the height follows the SVG's proportions)"),
  })
  .describe("A picture: an SVG asset drawn as pixel art on a cream plate with an ink frame and an optional gold head, popping in over the scene. Make room for it with the camera's shift or zoom");
export type Picture = z.infer<typeof PictureSchema>;

const motionCommon = {
  part: PartRef,
  at: BeatSchema.optional().describe("When it starts (default: the scene's start)"),
};

export const MOTION_SOUNDS = ["clunk", "unclunk", "ratchet", "keyin", "drop", "slide", "whirr", "ding", "buzz", "zap", "rattle", "tick", "blip", "slam"] as const;
const motionSound = z.enum(MOTION_SOUNDS).optional().describe("A sound effect when it starts (default: none, except ticks for screen steps and a rattle for shakes)");

export const MotionSchema = z.discriminatedUnion("type", [
  z
    .strictObject({
      type: z.literal("spin"),
      ...motionCommon,
      rate: n(-2000, 2000)
        .optional()
        .describe('Turns per second (negative: the other way), or teeth per second with unit "teeth" so meshed gears turn together. Give rate or travel'),
      travel: n(-100000, 100000)
        .optional()
        .describe(
          'How far it turns between `at` and `until`, in turns (or teeth with unit "teeth"), easing in and out: exact, so marked teeth of meshed gears meet again on the last frame (61- and 53-tooth gears: travel 3233 teeth). Overrides rate; its sign is the direction',
        ),
      unit: z.enum(["turns", "teeth"]).optional().describe("turns (default) or teeth (gears only: rate and travel in teeth)"),
      axis: z.enum(["x", "y", "z"]).optional().describe("Axis it spins about (default: the part's own axis, z for gears and dials)"),
      until: BeatSchema.optional().describe("When it stops (default: the scene's end)"),
      sound: motionSound,
    })
    .describe("Spin a part (gears, dials, wheels) at a steady rate, or by an exact travel; it eases in and out"),
  z
    .strictObject({
      type: z.literal("move"),
      ...motionCommon,
      offset: Vec3.optional().describe("Where it moves to, relative to its rest position, in its parent's space"),
      rotate: z.tuple([n(-720, 720), n(-720, 720), n(-720, 720)]).optional().describe("Degrees it turns to, relative to its rest rotation"),
      scale: n(0.05, 5).optional().describe("Scales it (and what hangs under it) to this, relative to rest: 0.7 makes room for a counter below the gears"),
      seconds: n(0.05, 10).optional().describe("How long the move takes (default 0.5)"),
      easing: EasingSchema.optional(),
      back: BeatSchema.optional().describe("When it moves back to rest (default: it stays until the scene ends)"),
      sound: motionSound,
    })
    .describe("Move, turn or scale a part: a shackle swinging open, a key sliding in and turning, an envelope dropping into a slot"),
  z
    .strictObject({
      type: z.literal("screen"),
      ...motionCommon,
      values: z.array(z.string().max(10)).min(1).max(60).describe("What the screen shows, in order (numbers are padded to the screen's digits)"),
      every: n(0.03, 5).optional().describe("Seconds per value (default 0.1)"),
      blink: z.boolean().optional().describe("The last value blinks red: a wrong answer"),
      sound: motionSound,
    })
    .describe("Step a screen through values: a calculation running, a code being tried"),
  z
    .strictObject({
      type: z.literal("count"),
      ...motionCommon,
      from: z.number().int().min(0).max(9999999999),
      to: z.number().int().min(0).max(9999999999),
      seconds: n(0.1, 20).optional().describe("Default 2"),
      sound: motionSound,
    })
    .describe("Count a screen from one number to another, easing in and out"),
  z
    .strictObject({
      type: z.literal("shake"),
      ...motionCommon,
      seconds: n(0.1, 5).optional().describe("Default 0.6"),
      amount: n(0.005, 0.5).optional().describe("How far it rattles, in world units (default 0.06)"),
      sound: motionSound,
    })
    .describe("Rattle a part: it is stuck, it holds, it refuses"),
  z
    .strictObject({
      type: z.literal("flash"),
      ...motionCommon,
      seconds: n(0.05, 3).optional().describe("Default 0.3"),
      sound: motionSound,
    })
    .describe("Flash a part white for a beat (dithered): it is the one that matters now"),
  z
    .strictObject({
      type: z.literal("fade"),
      ...motionCommon,
      from: n(0, 1).optional().describe("How much of it shows at the start (default 1: solid). from 0.3, to 1 dithers it back in"),
      to: n(0, 1).describe("How much of it shows at the end: 0 gone, 0.3 a faint dithered ghost, 1 solid"),
      seconds: n(0.05, 10).optional().describe("How long the dither takes (default 0.6)"),
      back: BeatSchema.optional().describe("When it dithers back to `from` (default: it stays until the scene ends)"),
      sound: motionSound,
    })
    .describe("Dither a part (a group fades everything in it) out to `to` and optionally back: the lock stepping back so the gears and a counter take the stage"),
  z
    .strictObject({
      type: z.literal("glint"),
      ...motionCommon,
      every: n(0.5, 10).optional().describe("Glint again every so many seconds until the scene ends (default: once)"),
      sound: motionSound,
    })
    .describe("A pixel star glints on the part's anchor for half a second: two marked teeth meeting, a shackle catching the light, a number landing"),
  z
    .strictObject({
      type: z.literal("digits"),
      ...motionCommon,
      values: z.array(z.number().int().min(0).max(9999)).min(1).max(16).describe("How many digits the number has, step by step: the counter grows a wheel per digit (wheels it cannot fit run off its left end). 0 stops the wheels"),
      every: n(0.1, 5).optional().describe("Seconds between steps (default 0.6: match the HUD's every so both grow together)"),
      spin: n(0, 20).optional().describe("Turns per second of the units wheel; each wheel to the left turns 6 times slower, stepping like an odometer (default 3)"),
      sound: motionSound,
    })
    .describe("Run a counter part (a drum odometer) through tries: its live wheels spin, and each step grows it to that many digits"),
]);
export type Motion = z.infer<typeof MotionSchema>;

const machineFields = {
  ribbonAt: z
    .union([BeatSchema, z.array(BeatSchema).min(1).max(9)])
    .optional()
    .describe(
      'When the ribbons drop, so each answer lands with the action that shows it (default: the first half a second after the card, the rest at reading pace). One beat moves the first ribbon and keeps the spacing; a list gives each line its own beat, e.g. ["start+3.0", "start+4.3"]. "lineN" beats move with the ribbons. Make the scene long enough with holdSeconds; the check warns when a ribbon shows for under a second',
    ),
  camera: CameraSchema.optional().describe("The camera in this scene (default: hold)"),
  explode: z
    .union([
      n(0, 1),
      z.strictObject({
        to: n(0, 1),
        at: BeatSchema.optional().describe("When it starts (default: the scene's start)"),
        seconds: n(0, 10).optional().describe("How long each part takes (default: the object's own explode timing)"),
        parts: z.array(PartRef).min(1).max(40).optional().describe("Only these parts of the explode description move (default all): e.g. just the gears slide out while the shell stays"),
      }),
    ])
    .optional()
    .describe("How exploded the object is: 0 assembled, 1 fully exploded (its explode description says how each part slides, in which order). Carries over from the previous scene when left out"),
  xray: change(z.boolean(), "The shell turns x-ray (true) or solid (false); internal parts show while it is x-ray. Carries over when left out", "0.6 s"),
  workshop: change(z.boolean(), "The warm workshop (stepped rings, the gold rail, the FOLLOW sign) is visible (true) or the camera floats in the navy void (false). Carries over when left out", "0.8 s"),
  labels: z.array(LabelSchema).max(4).optional().describe("Up to 4 callout labels, typed on one at a time"),
  plaques: z.array(PlaqueSchema).max(2).optional().describe("Up to 2 plaques that keep score in this scene (e.g. MULTIPLY vs FACTOR)"),
  pictures: z.array(PictureSchema).max(2).optional().describe("Up to 2 pictures (SVG assets drawn as pixel art) in this scene"),
  motions: z.array(MotionSchema).max(16).optional().describe("What the parts do in this scene"),
  show: z.array(PartRef).max(20).optional().describe("Hidden or internal parts to draw in this scene"),
  hide: z.array(PartRef).max(20).optional().describe("Parts not to draw in this scene"),
  hud: HudChangeSchema.optional(),
};

const ribbonLines = "Each line is an answer ribbon under the card (capitals, at most ~6 words); the latest one shows";

export const HookSceneSchema = z
  .strictObject({
    ...sceneBase("hook"),
    title: caps(40).describe('The question in pixel slab capitals: two lines split with "\\n", the key noun in *red*: "HOW DOES A\\n*DRILL* WORK?"'),
    opening: PoseSchema.optional().describe("The opening camera pose (the video ends on it again, so it loops). Default: three-quarter view, slightly above"),
    ...machineFields,
  })
  .describe(`Title card / hook: the question on a cream card with hazard caps over the machine at work, and a red ribbon with a shocking stat. ${ribbonLines}. Always the first scene; the card is already up on frame 0`);

export const MachineSceneSchema = z
  .strictObject({
    ...sceneBase("machine"),
    title: caps(40).optional().describe('An unnumbered card, e.g. "TOO FAST TO SEE", "TOO TIGHT?", "ALL TOGETHER"'),
    ...machineFields,
  })
  .describe(`Machine scene: the object assembled or exploded, solid or x-ray, with callout labels, part motions, HUD steps and a camera move. ${ribbonLines}`);

export const ChapterSceneSchema = z
  .strictObject({
    ...sceneBase("chapter"),
    number: z.number().int().min(1).max(9).describe("Chapter number in the red badge (1, 2, 3…)"),
    question: caps(40).describe('A 2-4 word question, *one* word red: "WHAT *SPINS* IT?"'),
    flash: caps(12).optional().describe("What the HUD tag flashes as the chapter opens (default meta.hud.flash)"),
    ...machineFields,
  })
  .describe(`Chapter question: opens with the HUD's ×2 flash, the gold ×2 sprite and a gold ring wipe, then the numbered question card and the machine scene. ${ribbonLines}`);

export const StatSceneSchema = z
  .strictObject({
    ...sceneBase("stat"),
    title: caps(40).describe('The closing stat as a card: "256 TURNS A SECOND", "RECORD: *829 BITS*"'),
    stamp: z
      .tuple([caps(8), caps(8)])
      .optional()
      .describe('Two words slammed in as a tilted arcade stamp over the machine, e.g. ["REAL", "SPEED"]'),
    stampAt: BeatSchema.optional().describe("When the stamp slams in (default: line 1 + 0.5 s)"),
    ...machineFields,
  })
  .describe(`Stat / closing: the machine back together and back to real speed, one punchy stat on the card, an optional arcade stamp. Lines are red ribbons`);

export const FollowSceneSchema = z
  .strictObject({
    ...sceneBase("follow"),
    title: caps(40).optional().describe("Optional card while the camera slides onto the sign"),
    loop: z.boolean().optional().describe("End on the opening frame: the camera returns to the hook's pose and the hook card pops back in the last second (default true)"),
    ...machineFields,
  })
  .describe(`Follow sign: the camera trucks onto the riveted FOLLOW / FOR MORE / CONTENT LIKE THIS sign carrying the workspace handle (meta.handle), then glides back to the opening pose so the video loops. Lines are red ribbons. Always the last scene`);

export const PixelMachineSceneSchema = z.discriminatedUnion("type", [
  HookSceneSchema,
  MachineSceneSchema,
  ChapterSceneSchema,
  StatSceneSchema,
  FollowSceneSchema,
]);

export const PixelMachineSpecSchema = specSchema(
  PIXEL_MACHINE_ID,
  PIXEL_MACHINE_VERSION,
  {
    object: AssetRefSchema.describe(
      'The machine: a parts-kit object or a 3D model (GLB/glTF) stored with upload_asset ("asset:<id>"). One continuous machine per video. A model is restyled: materials become palette roles, it is scaled to fit, its nodes are parts (ids from their names) and it explodes by node',
    ),
    handle: z
      .string()
      .regex(/^@[A-Za-z0-9._-]{2,24}$/, 'A handle like "@SHORTS.STUDIO"')
      .describe("The workspace's handle, printed on the FOLLOW sign and under the HUD"),
    hud: HudSchema,
  },
  PixelMachineSceneSchema,
).describe("Pixel Machine: one continuous camera through a cel-shaded pixel-art machine, numbered question chapters, a HUD, and a seamless loop");

export type PixelMachineSpec = z.infer<typeof PixelMachineSpecSchema>;
export type PixelMachineScene = PixelMachineSpec["scenes"][number];
export type PixelMachineSceneOf<T extends PixelMachineScene["type"]> = Extract<PixelMachineScene, { type: T }>;
