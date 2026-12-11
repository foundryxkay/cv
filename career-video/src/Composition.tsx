import { loadFont } from "@remotion/google-fonts/Inter";
import {
  AbsoluteFill,
  Composition,
  Easing,
  Img,
  Interactive,
  interpolate,
  staticFile,
  useCurrentFrame,
} from "remotion";

const { fontFamily } = loadFont("normal", { weights: ["500", "700", "800"], subsets: ["latin"] });

// Career data from Kay_CV_Apr26V1.pptx. `year` is the start date as a decimal year.
const ROLES = [
  { year: 2008.45, when: "Jun 2008", title: "System Admin / Web Developer", org: "Echo Broadband" },
  { year: 2009.5, when: "Jul 2009", title: "Field Service Engineer", org: "Ricoh Malaysia" },
  { year: 2010.6, when: "Aug 2010", title: "Server Engineer", org: "Intel Corporation" },
  { year: 2013.5, when: "Jul 2013", title: "Cyber Security Engineer", org: "IHS Markit" },
  { year: 2017.0, when: "Jan 2017", title: "Deputy Chief Information Officer", org: "Aspen Group" },
  { year: 2021.0, when: "Jan 2021", title: "Senior Manager, Corporate Strategy & Innovation", org: "IJM Corporation" },
  { year: 2023.2, when: "Mar 2023", title: "Director, Technology & Innovation", org: "Signature International Berhad" },
  { year: 2025.6, when: "Aug 2025", title: "Founder & CEO", org: "Foundryx" },
];

const FPS = 30;
const START = 36; // frame the first role lands on
const STEP = 66; // frames per role
const FINALE = START + STEP * (ROLES.length - 1); // frame Foundryx lands on
const DURATION = FINALE + 180;
const roleFrames = ROLES.map((_, i) => START + i * STEP);

// Chart geometry (1920x1080 canvas)
const X0 = 140, X1 = 1780, BASE = 980, STEP_H = 64;
const Y_FROM = 2008, Y_TO = 2026.6;
const xOf = (y: number) => X0 + ((y - Y_FROM) / (Y_TO - Y_FROM)) * (X1 - X0);

const ACCENT = "#4f9dff";
const ACCENT_2 = "#7cd4ff";
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const smooth = Easing.bezier(0.16, 1, 0.3, 1);

export const MyComposition = () => (
  <Composition
    id="CareerTimelapse"
    component={CareerTimelapse}
    durationInFrames={DURATION}
    fps={FPS}
    width={1920}
    height={1080}
  />
);

export const CareerTimelapse: React.FC = () => {
  const frame = useCurrentFrame();
  // Playhead year: travels role to role, holding briefly on each landing.
  const year = interpolate(frame, [0, ...roleFrames, DURATION], [Y_FROM, ...ROLES.map((r) => r.year), ROLES[7].year], {
    ...clamp,
    easing: Easing.inOut(Easing.cubic),
  });
  const current = ROLES.reduce((c, r, i) => (year >= r.year - 0.01 ? i : c), 0);
  const stepTop = (i: number) => BASE - STEP_H * (i + 1);

  return (
    <AbsoluteFill style={{ backgroundColor: "#070b14", fontFamily, color: "#e8edf7", overflow: "hidden" }}>
      {/* faint grid */}
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(rgba(79,157,255,.07) 1px, transparent 1px), linear-gradient(90deg, rgba(79,157,255,.07) 1px, transparent 1px)",
          backgroundSize: "80px 80px",
          opacity: interpolate(frame, [0, 30], [0, 1], clamp),
        }}
      />

      {/* year counter */}
      <Interactive.Div
        name="Year"
        style={{
          position: "absolute",
          left: 140,
          top: 90,
          fontSize: 210,
          fontWeight: 800,
          letterSpacing: "-0.04em",
          lineHeight: 1,
          fontVariantNumeric: "tabular-nums",
          color: "#ffffff",
          opacity: interpolate(frame, [0, 20], [0, 1], clamp),
        }}
      >
        {Math.floor(year)}
      </Interactive.Div>

      {/* current role, swapped with a short slide as each role lands */}
      {ROLES.map((r, i) => {
        const inAt = roleFrames[i] - 14;
        const outAt = i < ROLES.length - 1 ? roleFrames[i + 1] - 14 : DURATION + 1;
        return (
          <Interactive.Div
            key={r.org}
            name={`Role ${r.org}`}
            style={{
              position: "absolute",
              right: 140,
              top: 110,
              width: 980,
              textAlign: "right",
              opacity: interpolate(frame, [inAt, inAt + 12, outAt, outAt + 8], [0, 1, 1, 0], clamp),
              translate: interpolate(frame, [inAt, inAt + 16], ["0px 40px", "0px 0px"], { ...clamp, easing: smooth }),
            }}
          >
            <div style={{ fontSize: 40, fontWeight: 700, color: ACCENT_2 }}>{r.when}</div>
            <div style={{ fontSize: i === 7 ? 104 : 78, fontWeight: 800, lineHeight: 1.05, marginTop: 8 }}>{r.title}</div>
            <div style={{ fontSize: 52, fontWeight: 500, color: "#a3b0c7", marginTop: 14 }}>{r.org}</div>
          </Interactive.Div>
        );
      })}

      {/* staircase: one step per role, rising as the playhead reaches it */}
      {ROLES.map((r, i) => {
        const left = xOf(r.year);
        const right = i < ROLES.length - 1 ? xOf(ROLES[i + 1].year) : X1 + 40;
        const h = BASE - stepTop(i);
        const isNow = i === current;
        return (
          <div
            key={r.org}
            style={{
              position: "absolute",
              left,
              width: right - left - 6,
              top: stepTop(i),
              height: h,
              transformOrigin: "bottom",
              scale: `1 ${interpolate(frame, [roleFrames[i] - 18, roleFrames[i] + 6], [0, 1], { ...clamp, easing: Easing.spring({ damping: 14 }) })}`,
              borderRadius: "14px 14px 0 0",
              background: isNow
                ? `linear-gradient(${ACCENT_2}, ${ACCENT})`
                : "linear-gradient(rgba(79,157,255,.55), rgba(79,157,255,.12))",
              boxShadow: isNow ? `0 0 60px ${ACCENT}` : "none",
              opacity: isNow ? 1 : interpolate(frame, [FINALE + 10, FINALE + 40], [1, 0.3], clamp),
              overflow: "hidden",
            }}
          >
            <div
              style={{
                position: "absolute",
                left: 14,
                top: 12,
                fontSize: 26,
                fontWeight: 700,
                color: isNow ? "#04101f" : "#cfe3ff",
                whiteSpace: "nowrap",
              }}
            >
              {Math.floor(r.year)}
            </div>
          </div>
        );
      })}

      {/* the traveller: a glowing dot riding the top of the staircase */}
      <div
        style={{
          position: "absolute",
          width: 34,
          height: 34,
          borderRadius: "50%",
          background: "#fff",
          boxShadow: `0 0 0 10px rgba(124,212,255,.35), 0 0 50px ${ACCENT_2}`,
          left: xOf(year) - 17,
          top: interpolate(year, ROLES.map((r) => r.year), ROLES.map((_, i) => stepTop(i)), clamp) - 40,
          opacity: interpolate(frame, [10, 30], [0, 1], clamp),
        }}
      />

      {/* finale: portrait and headline results once Foundryx lands */}
      <Img
        src={staticFile("portrait.webp")}
        style={{
          position: "absolute",
          left: 840,
          bottom: 0,
          height: 560,
          filter: `drop-shadow(0 0 40px ${ACCENT})`,
          opacity: interpolate(frame, [FINALE + 10, FINALE + 40], [0, 1], clamp),
          scale: interpolate(frame, [FINALE + 10, FINALE + 50], [0.85, 1], { ...clamp, easing: smooth, output: "perceptual-scale" }),
        }}
      />
      {[
        { big: "750+", small: "users on AI in 2.5 months" },
        { big: "1200×", small: "faster: 3.5 hours → 10 seconds" },
      ].map((s, i) => (
        <Interactive.Div
          key={s.big}
          name={`Stat ${s.big}`}
          style={{
            position: "absolute",
            left: 140,
            top: 400 + i * 210,
            width: 660,
            opacity: interpolate(frame, [FINALE + 50 + i * 25, FINALE + 70 + i * 25], [0, 1], clamp),
            translate: interpolate(frame, [FINALE + 50 + i * 25, FINALE + 75 + i * 25], ["-40px 0px", "0px 0px"], { ...clamp, easing: smooth }),
          }}
        >
          <div style={{ fontSize: 96, fontWeight: 800, color: ACCENT_2, lineHeight: 1 }}>{s.big}</div>
          <div style={{ fontSize: 40, fontWeight: 500, color: "#a3b0c7", marginTop: 6 }}>{s.small}</div>
        </Interactive.Div>
      ))}
    </AbsoluteFill>
  );
};
