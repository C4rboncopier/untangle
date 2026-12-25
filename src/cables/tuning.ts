/** Everything that decides how a cable feels. The tuning panel edits exactly these values. */
export interface Tuning {
  /** Air-like damping, per second. Higher stops sooner. */
  drag: number
  /** Table friction as a deceleration, px/s². Holds the shape a cable is left in. */
  friction: number
  /** Resistance to bending, 1/s². Higher relaxes sharp bends further before friction holds them. */
  stiffness: number
  /** Tightest curve a cable will make, px. */
  minRadius: number
  /** Spare length of a freshly laid cable, as a share of the distance it spans. */
  slack: number
  /** Constraint passes in each substep. */
  iterations: number
}

export const defaultTuning: Readonly<Tuning> = {
  drag: 6,
  friction: 2500,
  stiffness: 1000,
  minRadius: 18,
  slack: 0.05,
  iterations: 2,
}

/** Fixed simulation step, s. */
export const SUBSTEP = 1 / 480
/** Substeps in a 60 Hz frame. */
export const FRAME = 8
/** Longest stretch of time simulated for one drawn frame. Anything beyond is dropped. */
export const MAX_FRAME = 0.05
/** Straight run where a cable leaves its plug, px. */
export const STUB = 12
/** Preferred distance between particles, px. */
export const SEGMENT = 18
/** Most particles in one cable, clips aside. */
export const MAX_PARTICLES = 32
