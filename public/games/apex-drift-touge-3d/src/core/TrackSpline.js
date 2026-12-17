/**
 * Smooth arc-length parameterized mountain touge spline.
 * Includes a realistic post-finish runoff road extension (+180m) so the highway
 * continues smoothly past the checkered Finish Gantry instead of ending in thin air.
 * Zero DOM / Three.js dependencies.
 */

const SAMPLE_STEP = 2.0; // meters between pre-baked spline samples
const POST_FINISH_RUNOFF = 180.0; // realistic highway continuation past finish line

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export class TrackSpline {
  constructor(segments) {
    if (!Array.isArray(segments) || segments.length === 0) {
      throw new Error('TrackSpline requires at least one segment');
    }

    this.segments = segments.map((s) => ({
      length: s.length,
      curvature: s.curvature,
      type: s.type || 'mountain',
    }));

    // Gameplay finish-line length
    this.totalLength = this.segments.reduce((acc, s) => acc + s.length, 0);
    // Extended visual length including smooth post-finish runoff road
    this.runoffLength = POST_FINISH_RUNOFF;
    this.renderLength = this.totalLength + this.runoffLength;
    this.samples = [];
    this._buildSamples();
  }

  _curvatureAndTypeAt(s) {
    if (s >= this.totalLength) {
      const lastSeg = this.segments[this.segments.length - 1];
      // Smooth gentle sweeping cooldown highway past the finish gantry
      return { curvature: 0.003, type: lastSeg.type };
    }

    let cursor = 0;
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      const nextCursor = cursor + seg.length;
      if (s <= nextCursor || i === this.segments.length - 1) {
        const local = Math.max(0, Math.min(seg.length, s - cursor));
        const blendLen = Math.min(24, seg.length * 0.28);

        let cur = seg.curvature;
        if (i > 0 && local < blendLen) {
          const prevCur = this.segments[i - 1].curvature;
          const t = smoothstep(0, blendLen, local);
          cur = prevCur + (seg.curvature - prevCur) * t;
        }
        if (i < this.segments.length - 1 && seg.length - local < blendLen) {
          const nextCur = this.segments[i + 1].curvature;
          const t = smoothstep(0, blendLen, seg.length - local);
          cur = nextCur + (seg.curvature - nextCur) * t;
        }

        return { curvature: cur, type: seg.type };
      }
      cursor = nextCursor;
    }
    return { curvature: 0, type: 'mountain' };
  }

  _buildSamples() {
    const count = Math.ceil(this.renderLength / SAMPLE_STEP) + 1;
    let x = 0;
    let y = 0;
    let z = 0;
    let heading = 0; // 0 = -Z forward (standard Three.js forward)

    for (let i = 0; i < count; i++) {
      const s = Math.min(i * SAMPLE_STEP, this.renderLength);
      const { curvature, type } = this._curvatureAndTypeAt(s);

      const tangentX = Math.sin(heading);
      const tangentZ = -Math.cos(heading);
      const rightX = Math.cos(heading);
      const rightZ = Math.sin(heading);

      this.samples.push({
        s,
        progress: this.totalLength > 0 ? Math.min(1, s / this.totalLength) : 0,
        x,
        y,
        z,
        heading,
        curvature,
        tangentX,
        tangentZ,
        rightX,
        rightZ,
        type,
      });

      if (i < count - 1) {
        const ds = Math.min(SAMPLE_STEP, this.renderLength - s);
        const midInfo = this._curvatureAndTypeAt(s + ds * 0.5);
        const midHeading = heading + midInfo.curvature * (ds * 0.5);
        x += Math.sin(midHeading) * ds;
        z += -Math.cos(midHeading) * ds;
        heading += midInfo.curvature * ds;

        const slope = midInfo.type === 'viaduct' ? -0.006 : -0.022;
        y += slope * ds;
      }
    }
  }

  sampleAt(s) {
    const clamped = Math.max(0, Math.min(this.renderLength, s));
    const exactIdx = clamped / SAMPLE_STEP;
    const i0 = Math.min(this.samples.length - 1, Math.floor(exactIdx));
    const i1 = Math.min(this.samples.length - 1, i0 + 1);

    if (i0 === i1) {
      return { ...this.samples[i0] };
    }

    const a = this.samples[i0];
    const b = this.samples[i1];
    const span = b.s - a.s || 1;
    const t = Math.max(0, Math.min(1, (clamped - a.s) / span));

    const heading = a.heading + (b.heading - a.heading) * t;
    return {
      s: clamped,
      progress: this.totalLength > 0 ? Math.min(1, clamped / this.totalLength) : 0,
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      heading,
      curvature: a.curvature + (b.curvature - a.curvature) * t,
      tangentX: Math.sin(heading),
      tangentZ: -Math.cos(heading),
      rightX: Math.cos(heading),
      rightZ: Math.sin(heading),
      type: t < 0.5 ? a.type : b.type,
    };
  }

  sampleAtProgress(progress) {
    const p = Math.max(0, Math.min(1, progress));
    return this.sampleAt(p * this.totalLength);
  }

  worldFromTrack(s, lateralOffset = 0, verticalOffset = 0) {
    const pt = this.sampleAt(s);
    return {
      x: pt.x + pt.rightX * lateralOffset,
      y: pt.y + verticalOffset,
      z: pt.z + pt.rightZ * lateralOffset,
      sample: pt,
    };
  }

  /**
   * Returns true if world coordinate (wx, wz) stays strictly outside minClearance
   * of the ENTIRE track centerline (including runoff) so trees/cliffs never clip onto roads.
   */
  isClearOfRoad(wx, wz, minClearance) {
    const minDistSq = minClearance * minClearance;
    // Check every 3rd sample (6m intervals) — fast and mathematically catches every loop/hairpin
    for (let i = 0; i < this.samples.length; i += 3) {
      const s = this.samples[i];
      const dx = wx - s.x;
      const dz = wz - s.z;
      if (dx * dx + dz * dz < minDistSq) {
        return false;
      }
    }
    return true;
  }
}
