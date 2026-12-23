import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { audioEngine } from '../engine/audio';
import type { SymbolSetId } from '../engine/asciiFont';
import {
  buildViewProjMatrix,
  createCamera,
  orbitCamera,
  projectPoint,
  updateCamera,
  zoomCamera,
  type CameraState,
} from '../engine/camera3d';
import { buildFlower3D, getLinearPalette, type Flower3DData } from '../engine/flower3d';
import { buildScaleNotes } from '../engine/music';
import {
  createPhysicsState,
  impulsePart,
  impulseNoteGroup,
  pokeFlower,
  stepPhysics,
  writeAnimatedPositions,
  type PhysicsState,
} from '../engine/physics3d';
import { PALETTES, SPECIES, type PaletteId, type SpeciesId } from '../engine/species';
import { WebGLAsciiRenderer, type DensityPreset } from '../engine/webglAsciiRenderer';

export interface AsciiFlowerStageHandle {
  pluckNote: (noteIndex: number, velocity?: number, duration?: number) => void;
  replayGrowth: () => void;
  exportPNG: () => void;
  resetCamera: () => void;
}

interface AsciiFlowerStageProps {
  species: SpeciesId;
  paletteId: PaletteId;
  seed: number;
  symbolSet: SymbolSetId;
  density: DensityPreset;
  hoverPlay: boolean;
  showReticle: boolean;
  autoOrbit: boolean;
  onNotePlay?: (noteIndex: number) => void;
  onPhaseChange?: (bloomed: boolean) => void;
}

/**
 * Full-bleed two-canvas stage:
 *  - Base canvas: 6-pass WebGL2 command-line ASCII symbol renderer.
 *  - Overlay canvas: Whisper-quiet optional reticle & delicate corner markers.
 */
export const AsciiFlowerStage = forwardRef<AsciiFlowerStageHandle, AsciiFlowerStageProps>(
  function AsciiFlowerStage(
    {
      species,
      paletteId,
      seed,
      symbolSet,
      density,
      hoverPlay,
      showReticle,
      autoOrbit,
      onNotePlay,
      onPhaseChange,
    },
    ref
  ) {
    const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const uiCanvasRef = useRef<HTMLCanvasElement | null>(null);

    const rendererRef = useRef<WebGLAsciiRenderer | null>(null);
    const flowerRef = useRef<Flower3DData | null>(null);
    const physicsRef = useRef<PhysicsState | null>(null);
    const animPosRef = useRef<Float32Array>(new Float32Array(0));
    const animYouthRef = useRef<Float32Array>(new Float32Array(0));
    const camRef = useRef<CameraState>(createCamera());
    const growthRef = useRef<number>(0);
    const bloomedNotifiedRef = useRef<boolean>(false);

    // Latest reactive props inside animation loop without restarting RAF
    const propsRef = useRef({
      species,
      paletteId,
      hoverPlay,
      showReticle,
      autoOrbit,
      onNotePlay,
      onPhaseChange,
    });
    propsRef.current = {
      species,
      paletteId,
      hoverPlay,
      showReticle,
      autoOrbit,
      onNotePlay,
      onPhaseChange,
    };

    const pointerRef = useRef({
      active: false,
      x: 0,
      y: 0,
      lastX: 0,
      lastY: 0,
      down: false,
      button: 0,
      orbiting: false,
      shiftKey: false,
      dragDist: 0,
      lastPartHover: -1,
      lastHoverNoteAt: 0,
      lastTapAt: 0,
    });

    const triggerNote = (noteIndex: number, velocity = 0.78, duration?: number, pan = 0) => {
      const sp = SPECIES[propsRef.current.species];
      const pal = PALETTES[propsRef.current.paletteId];
      const scaleNotes = buildScaleNotes(pal.rootMidi, pal.scaleId, sp.noteCount);
      const safeIdx = ((noteIndex % scaleNotes.length) + scaleNotes.length) % scaleNotes.length;
      const note = scaleNotes[safeIdx];
      audioEngine.playNote(note.freq, sp.voice, {
        velocity,
        duration,
        pan,
      });
      if (flowerRef.current && physicsRef.current) {
        impulseNoteGroup(physicsRef.current, flowerRef.current, safeIdx, 0.7 + velocity * 0.5);
      }
      propsRef.current.onNotePlay?.(safeIdx);
    };

    useImperativeHandle(ref, () => ({
      pluckNote: (noteIndex: number, velocity = 0.78, duration?: number) => {
        const pan = ((noteIndex % 8) / 7 - 0.5) * 0.9;
        triggerNote(noteIndex, velocity, duration, pan);
      },
      replayGrowth: () => {
        growthRef.current = 0;
        bloomedNotifiedRef.current = false;
        propsRef.current.onPhaseChange?.(false);
      },
      resetCamera: () => {
        const fl = flowerRef.current;
        const glC = glCanvasRef.current;
        if (!fl) return;
        const aspect = glC ? glC.clientWidth / Math.max(1, glC.clientHeight) : 1;
        const portraitBoost = aspect < 0.85 ? Math.min(1.58, 0.92 / Math.max(0.46, aspect)) : 1;
        const c = camRef.current;
        c.targetYaw = fl.camHome.yaw;
        c.targetPitch = fl.camHome.pitch;
        c.targetDist = fl.camHome.dist * portraitBoost;
        c.idleTimer = 0;
      },
      exportPNG: () => {
        const glC = glCanvasRef.current;
        if (!glC) return;
        const url = glC.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = url;
        a.download = `glyphora-${propsRef.current.species}-${seed}.png`;
        a.click();
      },
    }));

    // Build / rebuild 3D flower when species, palette, or seed changes
    useEffect(() => {
      const flower = buildFlower3D(species, paletteId, seed);
      const physics = createPhysicsState(flower);
      flowerRef.current = flower;
      physicsRef.current = physics;
      animPosRef.current = new Float32Array(flower.count * 3);
      animYouthRef.current = new Float32Array(flower.count);

      const glC = glCanvasRef.current;
      const aspect = glC ? glC.clientWidth / Math.max(1, glC.clientHeight) : window.innerWidth / Math.max(1, window.innerHeight);
      const portraitBoost = aspect < 0.85 ? Math.min(1.58, 0.92 / Math.max(0.46, aspect)) : 1;

      camRef.current = createCamera(
        flower.camHome.yaw,
        flower.camHome.pitch,
        flower.camHome.dist * portraitBoost,
        flower.camHome.centerY
      );
      camRef.current.autoOrbit = propsRef.current.autoOrbit;
      growthRef.current = 0;
      bloomedNotifiedRef.current = false;
      propsRef.current.onPhaseChange?.(false);

      if (rendererRef.current) {
        const lin = getLinearPalette(paletteId);
        rendererRef.current.setOptions({ isLight: lin.isLight, bg: lin.bg });
        rendererRef.current.uploadFlower(flower);
      }
    }, [species, paletteId, seed]);

    // Sync renderer options (symbol set & density) live
    useEffect(() => {
      const lin = getLinearPalette(paletteId);
      rendererRef.current?.setOptions({
        symbolSet,
        density,
        isLight: lin.isLight,
        bg: lin.bg,
      });
    }, [symbolSet, density, paletteId]);

    useEffect(() => {
      camRef.current.autoOrbit = autoOrbit;
    }, [autoOrbit]);

    // Mount WebGL2 renderer & animation loop
    useEffect(() => {
      const glCanvas = glCanvasRef.current;
      const uiCanvas = uiCanvasRef.current;
      if (!glCanvas || !uiCanvas) return;

      const lin = getLinearPalette(propsRef.current.paletteId);
      const renderer = new WebGLAsciiRenderer(glCanvas, {
        symbolSet,
        density,
        isLight: lin.isLight,
        bg: lin.bg,
      });
      rendererRef.current = renderer;

      if (flowerRef.current) {
        renderer.uploadFlower(flowerRef.current);
      }

      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      if (reducedMotion) {
        growthRef.current = 1.2;
      }

      const resize = () => {
        const rect = glCanvas.getBoundingClientRect();
        const w = Math.max(2, rect.width);
        const h = Math.max(2, rect.height);
        renderer.resize(w, h);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        uiCanvas.width = Math.floor(w * dpr);
        uiCanvas.height = Math.floor(h * dpr);
        // Adapt camera framing smoothly on phone orientation change
        const fl = flowerRef.current;
        if (fl) {
          const aspect = w / Math.max(1, h);
          const portraitBoost = aspect < 0.85 ? Math.min(1.58, 0.92 / Math.max(0.46, aspect)) : 1;
          camRef.current.homeDist = fl.camHome.dist * portraitBoost;
        }
      };
      resize();
      window.addEventListener('resize', resize);

      let rafId = 0;
      let lastTs = performance.now();
      let elapsed = 0;
      let lastVp: Float32Array | null = null;

      const uiCtx = uiCanvas.getContext('2d');

      const tick = (now: number) => {
        const dt = Math.min(0.05, (now - lastTs) / 1000);
        lastTs = now;
        elapsed += dt;

        const flower = flowerRef.current;
        const physics = physicsRef.current;
        if (flower && physics) {
          // Organic growth timeline: seed -> stem -> leaves -> bloom
          if (growthRef.current < 1.25) {
            growthRef.current = Math.min(1.25, growthRef.current + dt * (reducedMotion ? 1.5 : 0.36));
            if (growthRef.current >= 0.95 && !bloomedNotifiedRef.current) {
              bloomedNotifiedRef.current = true;
              propsRef.current.onPhaseChange?.(true);
            }
          }

          updateCamera(camRef.current, dt, elapsed, pointerRef.current.orbiting);
          stepPhysics(physics, flower, dt);
          writeAnimatedPositions(
            flower,
            physics,
            animPosRef.current,
            animYouthRef.current,
            growthRef.current,
            elapsed,
            reducedMotion
          );

          const aspect = glCanvas.width / Math.max(1, glCanvas.height);
          const { viewProj } = buildViewProjMatrix(camRef.current, aspect);
          lastVp = viewProj;

          renderer.render(viewProj, animPosRef.current, animYouthRef.current, flower, elapsed);

          // Draw whisper-quiet overlay reticle + subtle corner coordinates
          if (uiCtx) {
            const w = uiCanvas.width;
            const h = uiCanvas.height;
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            uiCtx.clearRect(0, 0, w, h);

            if (propsRef.current.showReticle && growthRef.current > 0.35) {
              const isLight = PALETTES[propsRef.current.paletteId].mode === 'light';
              const strokeCol = isLight ? 'rgba(28, 24, 22, 0.24)' : 'rgba(240, 236, 228, 0.2)';
              const textCol = isLight ? 'rgba(28, 24, 22, 0.44)' : 'rgba(240, 236, 228, 0.38)';

              // Project specimen head center for faint crosshair bracket
              const hc = projectPoint(viewProj, flower.headCenter[0], flower.headCenter[1], flower.headCenter[2], w, h);
              if (hc && hc.sx > 0 && hc.sx < w && hc.sy > 0 && hc.sy < h) {
                const rad = Math.min(w, h) * 0.14;
                const br = 8 * dpr;
                uiCtx.strokeStyle = strokeCol;
                uiCtx.lineWidth = Math.max(1, dpr * 0.75);
                uiCtx.beginPath();
                // 4 tiny corner ticks framing the bloom center
                uiCtx.moveTo(hc.sx - rad, hc.sy - rad + br);
                uiCtx.lineTo(hc.sx - rad, hc.sy - rad);
                uiCtx.lineTo(hc.sx - rad + br, hc.sy - rad);

                uiCtx.moveTo(hc.sx + rad - br, hc.sy - rad);
                uiCtx.lineTo(hc.sx + rad, hc.sy - rad);
                uiCtx.lineTo(hc.sx + rad, hc.sy - rad + br);

                uiCtx.moveTo(hc.sx - rad, hc.sy + rad - br);
                uiCtx.lineTo(hc.sx - rad, hc.sy + rad);
                uiCtx.lineTo(hc.sx - rad + br, hc.sy + rad);

                uiCtx.moveTo(hc.sx + rad - br, hc.sy + rad);
                uiCtx.lineTo(hc.sx + rad, hc.sy + rad);
                uiCtx.lineTo(hc.sx + rad, hc.sy + rad - br);
                uiCtx.stroke();

                // Delicate tiny yaw/pitch angle coordinate next to top-right tick
                uiCtx.fillStyle = textCol;
                uiCtx.font = `${Math.round(9.5 * dpr)}px "JetBrains Mono", monospace`;
                uiCtx.textAlign = 'left';
                const yawDeg = Math.round(((camRef.current.yaw * 180) / Math.PI) % 360);
                const pitchDeg = Math.round((camRef.current.pitch * 180) / Math.PI);
                uiCtx.fillText(`${yawDeg >= 0 ? '+' : ''}${yawDeg}° / ${pitchDeg}°`, hc.sx + rad + 8 * dpr, hc.sy - rad + 4 * dpr);
              }

              // Subtle hover pointer reticle
              if (pointerRef.current.active && !pointerRef.current.orbiting) {
                const px = pointerRef.current.x * dpr;
                const py = pointerRef.current.y * dpr;
                const rr = 10 * dpr;
                uiCtx.strokeStyle = strokeCol;
                uiCtx.lineWidth = Math.max(1, dpr * 0.8);
                uiCtx.beginPath();
                uiCtx.moveTo(px - rr, py);
                uiCtx.lineTo(px - 3 * dpr, py);
                uiCtx.moveTo(px + 3 * dpr, py);
                uiCtx.lineTo(px + rr, py);
                uiCtx.moveTo(px, py - rr);
                uiCtx.lineTo(px, py - 3 * dpr);
                uiCtx.moveTo(px, py + 3 * dpr);
                uiCtx.lineTo(px, py + rr);
                uiCtx.stroke();
              }
            }
          }
        }

        rafId = window.requestAnimationFrame(tick);
      };

      const findNearestPart = (clientX: number, clientY: number): number => {
        const flower = flowerRef.current;
        if (!flower || !lastVp) return -1;
        const rect = glCanvas.getBoundingClientRect();
        const lx = clientX - rect.left;
        const ly = clientY - rect.top;
        let bestId = -1;
        let bestDist = 48;
        for (let i = 0; i < flower.parts.length; i++) {
          const tip = flower.parts[i].tip;
          const p = projectPoint(lastVp, tip[0], tip[1], tip[2], rect.width, rect.height);
          if (!p) continue;
          const d = Math.hypot(p.sx - lx, p.sy - ly);
          if (d < bestDist) {
            bestDist = d;
            bestId = i;
          }
        }
        return bestId;
      };

      const activePointers = new Map<number, { x: number; y: number }>();
      let lastPinchDist = 0;
      let isTouchDevice = false;

      const onPointerDown = (e: PointerEvent) => {
        audioEngine.unlock();
        isTouchDevice = e.pointerType === 'touch';
        const rect = glCanvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        activePointers.set(e.pointerId, { x, y });

        if (activePointers.size === 2) {
          const pts = Array.from(activePointers.values());
          lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          pointerRef.current.orbiting = false;
          glCanvas.setPointerCapture(e.pointerId);
          return;
        }

        const isOrbit = e.button === 2 || e.shiftKey;
        pointerRef.current.down = true;
        pointerRef.current.button = e.button;
        pointerRef.current.x = x;
        pointerRef.current.y = y;
        pointerRef.current.lastX = x;
        pointerRef.current.lastY = y;
        pointerRef.current.dragDist = 0;
        pointerRef.current.shiftKey = e.shiftKey;

        // Orbit directly if right-click/shift or if clicking outside flower petals
        const nearPart = findNearestPart(e.clientX, e.clientY);
        pointerRef.current.orbiting = isOrbit || nearPart < 0;
        glCanvas.setPointerCapture(e.pointerId);
      };

      const onPointerMove = (e: PointerEvent) => {
        const rect = glCanvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        if (activePointers.has(e.pointerId)) {
          activePointers.set(e.pointerId, { x, y });
        }

        // Smooth two-finger pinch-to-zoom on mobile/tablets
        if (activePointers.size >= 2) {
          const pts = Array.from(activePointers.values());
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          if (lastPinchDist > 8) {
            zoomCamera(camRef.current, (lastPinchDist - dist) * 3.8);
          }
          lastPinchDist = dist;
          return;
        }

        const dx = x - pointerRef.current.lastX;
        const dy = y - pointerRef.current.lastY;
        pointerRef.current.active = !isTouchDevice;
        pointerRef.current.x = x;
        pointerRef.current.y = y;
        pointerRef.current.lastX = x;
        pointerRef.current.lastY = y;

        const flower = flowerRef.current;
        const physics = physicsRef.current;
        if (!flower || !physics) return;

        if (pointerRef.current.down) {
          pointerRef.current.dragDist += Math.hypot(dx, dy);
          if (pointerRef.current.orbiting) {
            orbitCamera(camRef.current, dx, dy);
          } else {
            // Drag across flower gently bends petals & strums notes
            const near = findNearestPart(e.clientX, e.clientY);
            if (near >= 0) {
              impulsePart(physics, near, dx * 0.032, -dy * 0.032, 0.08, 0.9);
              const nowMs = performance.now();
              if (near !== pointerRef.current.lastPartHover && nowMs - pointerRef.current.lastHoverNoteAt > 110) {
                pointerRef.current.lastPartHover = near;
                pointerRef.current.lastHoverNoteAt = nowMs;
                const pan = (x / Math.max(1, rect.width) - 0.5) * 1.1;
                triggerNote(flower.parts[near].noteIndex, 0.58, undefined, pan);
              }
            }
          }
        } else if (!isTouchDevice) {
          // Gentle hover brush wake (desktop pointer only)
          const near = findNearestPart(e.clientX, e.clientY);
          if (near >= 0) {
            impulsePart(physics, near, dx * 0.014, -dy * 0.014, 0, 0.45);
            if (propsRef.current.hoverPlay && near !== pointerRef.current.lastPartHover) {
              const nowMs = performance.now();
              if (nowMs - pointerRef.current.lastHoverNoteAt > 180) {
                pointerRef.current.lastPartHover = near;
                pointerRef.current.lastHoverNoteAt = nowMs;
                const pan = (x / Math.max(1, rect.width) - 0.5) * 1.0;
                triggerNote(flower.parts[near].noteIndex, 0.36, 1.4, pan);
              }
            }
          } else {
            pointerRef.current.lastPartHover = -1;
          }
        }
      };

      const finishPointer = (e: PointerEvent, allowTap: boolean) => {
        activePointers.delete(e.pointerId);
        if (activePointers.size < 2) {
          lastPinchDist = 0;
        }
        const wasClick =
          allowTap &&
          activePointers.size === 0 &&
          pointerRef.current.dragDist < 10 &&
          pointerRef.current.button === 0;
        const flower = flowerRef.current;
        const physics = physicsRef.current;
        if (wasClick && flower && physics) {
          const nowMs = performance.now();
          const isDouble = nowMs - pointerRef.current.lastTapAt < 320;
          pointerRef.current.lastTapAt = nowMs;

          const rect = glCanvas.getBoundingClientRect();
          const pan = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 1.1;
          const near = findNearestPart(e.clientX, e.clientY);
          if (isDouble) {
            pokeFlower(physics, flower, 1.15);
            triggerNote(0, 0.85, 2.4, 0);
          } else if (near >= 0) {
            triggerNote(flower.parts[near].noteIndex, 0.84, undefined, pan);
          } else {
            pokeFlower(physics, flower, 0.65);
          }
        }
        if (activePointers.size === 0) {
          pointerRef.current.down = false;
          pointerRef.current.orbiting = false;
        }
        if (glCanvas.hasPointerCapture(e.pointerId)) {
          glCanvas.releasePointerCapture(e.pointerId);
        }
      };

      const onPointerUp = (e: PointerEvent) => finishPointer(e, true);
      const onPointerCancel = (e: PointerEvent) => finishPointer(e, false);

      const onPointerLeave = () => {
        pointerRef.current.active = false;
        pointerRef.current.lastPartHover = -1;
      };

      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        zoomCamera(camRef.current, e.deltaY);
      };

      const onContextMenu = (e: MouseEvent) => e.preventDefault();

      glCanvas.addEventListener('pointerdown', onPointerDown);
      glCanvas.addEventListener('pointermove', onPointerMove);
      glCanvas.addEventListener('pointerup', onPointerUp);
      glCanvas.addEventListener('pointercancel', onPointerCancel);
      glCanvas.addEventListener('pointerleave', onPointerLeave);
      glCanvas.addEventListener('wheel', onWheel, { passive: false });
      glCanvas.addEventListener('contextmenu', onContextMenu);

      rafId = window.requestAnimationFrame(tick);

      return () => {
        window.cancelAnimationFrame(rafId);
        window.removeEventListener('resize', resize);
        glCanvas.removeEventListener('pointerdown', onPointerDown);
        glCanvas.removeEventListener('pointermove', onPointerMove);
        glCanvas.removeEventListener('pointerup', onPointerUp);
        glCanvas.removeEventListener('pointercancel', onPointerCancel);
        glCanvas.removeEventListener('pointerleave', onPointerLeave);
        glCanvas.removeEventListener('wheel', onWheel);
        glCanvas.removeEventListener('contextmenu', onContextMenu);
        renderer.dispose();
        rendererRef.current = null;
      };
    }, []); // Mount renderer once; live options & flower data sync via effects above

    return (
      <div className="relative w-full h-full overflow-hidden select-none touch-none">
        <canvas
          ref={glCanvasRef}
          className="absolute inset-0 w-full h-full block cursor-crosshair"
        />
        <canvas
          ref={uiCanvasRef}
          className="absolute inset-0 w-full h-full block pointer-events-none"
        />
      </div>
    );
  }
);
