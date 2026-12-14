import {ANIMATION} from "../constants/AnimationConstants";
import {MapStructViewerComponent} from "../view_models/components/MapStructViewerComponent";
import {MapStructLayerComponent} from "../view_models/components/map/MapStructLayerComponent";
import {HUDViewModel} from "../view_models/HUDViewModel";
import {PLAYER_TYPES} from "../constants/PlayerTypes";
import {TASK_TYPES} from "../constants/TaskTypes";

/**
 * A preview deploy plays from the start of the clip through the cycle image,
 * then loops images 7 through that image for two minutes, then plays the rest
 * of the clip. The cycle image is 28, and 24 for land. A normal match still
 * uses its one-shot deployment clip.
 *
 * Images are img_N.png in every ambit. The first pass runs through
 * img_28.png (frame 90), except land, which runs through img_24.png (frame
 * 78). The loop is img_7.png (frame 24) through that same image. The pod
 * opening is everything after that, through the end of that ambit's clip.
 * The combat bubble is created when the loop ends, and it is shown only
 * while that tile is fully off screen.
 */
export class AnimationLabDeployment {

  /** First frame of img_7.png, where every loop starts. */
  static LOOP_START = 24;
  /** First frame after the image the loop runs through. Land stops at img_24.png. */
  static CYCLE_END = {
    SPACE: 90,
    AIR: 90,
    LAND: 78,
    WATER: 90,
  };
  /** First frame after each ambit's clip. Land and sea are shorter and longer than space. */
  static CLIP_END = {
    SPACE: 129,
    AIR: 129,
    LAND: 126,
    WATER: 132,
  };

  /** How long images 7 through the cycle image repeat before the pod opening plays. */
  static LOOP_MS = 120000;

  /** Start the loop if the first pass never reports completion. */
  static INTRO_FALLBACK_MS = 8000;

  /**
   * @param {GameState} gameState
   * @param {AnimationLabWorld} world
   */
  constructor(gameState, world) {
    this.gameState = gameState;
    this.world = world;
    /** @type {Map<string, {timer: number, progressTimer: number, fallback: number|null, opening: boolean, looping: boolean, startedAt?: number, animationName: string, cycleEnd: number, clipEnd: number}>} */
    this.sessions = new Map();
    /** @type {Set<string>} builds whose opening already played */
    this.opened = new Set();
  }

  /**
   * @param {HTMLElement} tileElement
   * @param {Struct} struct
   * @param {MapStructLayerComponent} layer
   * @return {boolean} true when this deploy is playing the pod
   */
  mount(tileElement, struct, layer) {
    const clip = this.clipFor(struct);
    if (!struct || struct.isBuilt() || !clip) {
      return false;
    }
    if (this.sessions.has(struct.id) && layer.mapStructViewers[struct.id]) {
      tileElement.setAttribute('data-struct-id', struct.id);
      return true;
    }

    const oldStructId = tileElement.getAttribute('data-struct-id');
    if (oldStructId && oldStructId !== struct.id) {
      layer.destroyMapStructViewer(oldStructId);
    }
    layer.destroyMapStructViewer(struct.id);

    const viewer = new MapStructViewerComponent(
      this.gameState,
      layer.structManager,
      struct.id,
      struct.type,
      layer.mapId
    );
    layer.mapStructViewers[struct.id] = viewer;
    MapStructLayerComponent.mountStructViewerInTile(tileElement, viewer);
    tileElement.setAttribute('data-struct-id', struct.id);

    this.sessions.set(struct.id, {
      timer: 0,
      progressTimer: 0,
      fallback: window.setTimeout(() => this.startLoop(struct.id), AnimationLabDeployment.INTRO_FALLBACK_MS),
      opening: false,
      looping: false,
      animationName: clip.animationName,
      cycleEnd: clip.cycleEnd,
      clipEnd: clip.clipEnd,
    });
    this.playRange(viewer, 'intro', () => this.startLoop(struct.id));
    return true;
  }

  /**
   * Sea is the water deployment clip.
   *
   * @param {Struct} struct
   * @return {{animationName: string, cycleEnd: number, clipEnd: number}|null}
   */
  clipFor(struct) {
    if (!struct) {
      return null;
    }
    const ambit = (struct.operating_ambit || '').toUpperCase();
    const animationName = ANIMATION.NAMES.DEPLOYMENT[ambit];
    const cycleEnd = AnimationLabDeployment.CYCLE_END[ambit];
    const clipEnd = AnimationLabDeployment.CLIP_END[ambit];
    if (!animationName || !cycleEnd || !clipEnd) {
      return null;
    }
    return {animationName, cycleEnd, clipEnd};
  }

  /**
   * @param {string} structId
   * @return {boolean}
   */
  isHandling(structId) {
    return this.sessions.has(structId);
  }

  /**
   * @param {HTMLElement} tileElement
   * @return {boolean}
   */
  isPlayingOn(tileElement) {
    return !!(
      tileElement
      && tileElement.querySelector('.map-struct-viewer')
      && this.sessions.has(tileElement.getAttribute('data-struct-id'))
    );
  }

  /**
   * True once, when this build's pod opening already played.
   *
   * @param {string} structId
   * @return {boolean}
   */
  consumeOpened(structId) {
    if (!this.opened.has(structId)) {
      return false;
    }
    this.opened.delete(structId);
    return true;
  }

  /**
   * @param {MapStructViewerComponent} viewer
   * @param {'intro'|'loop'|'opening'} phase
   * @param {function(): void} [onComplete]
   */
  playRange(viewer, phase, onComplete) {
    const session = this.sessions.get(viewer.structId);
    if (!session) {
      return;
    }
    const animationName = session.animationName;
    const clip = viewer.lottieCustomPlayer.getAnimation(animationName);
    if (!clip) {
      return;
    }

    if (phase === 'intro') {
      clip.segment = {
        start: 0,
        end: session.cycleEnd,
        loop: false,
        continuePlayback: true,
      };
      viewer.play([animationName], false, false);
      clip.onCompleteCallback = () => {
        if (onComplete) {
          onComplete();
        }
      };
      return;
    }

    if (phase === 'loop') {
      clip.segment = {
        start: AnimationLabDeployment.LOOP_START,
        end: session.cycleEnd,
        loop: true,
      };
      viewer.play([animationName], false, false);
      clip.onCompleteCallback = () => {};
      return;
    }

    clip.segment = {
      start: session.cycleEnd,
      end: session.clipEnd,
      loop: false,
    };
    clip.onCompleteCallback = () => {
      if (onComplete) {
        onComplete();
      }
    };
    clip.play();
  }

  /**
   * The first pass reached the cycle image. Repeat images 7 through that image for two minutes.
   *
   * @param {string} structId
   */
  startLoop(structId) {
    const session = this.sessions.get(structId);
    if (!session || session.looping || session.opening) {
      return;
    }
    session.looping = true;
    window.clearTimeout(session.fallback);
    session.fallback = null;

    const viewer = this.mapViewer(structId);
    if (viewer) {
      this.playRange(viewer, 'loop');
    }

    this.scheduleLoop(structId);
  }

  /**
   * @param {string} structId
   */
  scheduleLoop(structId) {
    const session = this.sessions.get(structId);
    if (!session || session.opening) {
      return;
    }
    const ms = AnimationLabDeployment.LOOP_MS;
    window.clearTimeout(session.timer);
    window.clearInterval(session.progressTimer);
    if (!session.startedAt) {
      session.startedAt = performance.now();
    }
    const elapsed = performance.now() - session.startedAt;
    const remaining = Math.max(0, ms - elapsed);
    session.timer = window.setTimeout(() => this.openPod(structId), remaining);
    session.progressTimer = window.setInterval(() => {
      const nowElapsed = performance.now() - session.startedAt;
      this.updateProgress(structId, Math.min(1, nowElapsed / ms));
    }, 100);
  }

  /**
   * @param {string} structId
   */
  openPod(structId) {
    const session = this.sessions.get(structId);
    if (!session || session.opening) {
      return;
    }
    session.opening = true;
    window.clearTimeout(session.timer);
    window.clearInterval(session.progressTimer);
    this.updateProgress(structId, 1);

    const viewer = this.mapViewer(structId);
    if (viewer) {
      this.playRange(viewer, 'opening', () => this.finish(structId));
    } else {
      this.finish(structId);
    }

    this.mirrorOpening(structId);

    session.fallback = window.setTimeout(() => this.finish(structId), 8000);
  }

  /**
   * @param {string} structId
   */
  finish(structId) {
    const session = this.sessions.get(structId);
    if (!session) {
      return;
    }
    window.clearTimeout(session.timer);
    window.clearInterval(session.progressTimer);
    window.clearTimeout(session.fallback);
    this.sessions.delete(structId);
    this.opened.add(structId);
    this.releaseMirror(structId);

    const struct = this.world.structs[structId];
    if (struct && !struct.isBuilt()) {
      this.world.completeBuild(structId);
    }
  }

  /**
   * Fill the action-bar chunks and the tile's build bar for this deploy.
   *
   * @param {string} structId
   * @param {number} percent
   */
  updateProgress(structId, percent) {
    const struct = this.world.structs[structId];
    const bar = this.actionBarFor(struct);
    if (bar) {
      const selectedId = bar.getSelectedStructId();
      if (!selectedId || selectedId === structId) {
        bar.updateProgressBar(percent);
      }
    }

    const hud = this.gameState.alphaBaseMap?.mapStructHUDLayer;
    if (hud) {
      hud.updateProgressBarFill(structId, TASK_TYPES.BUILD, percent);
    }
  }

  /**
   * @param {Struct|undefined} struct
   * @return {ActionBarComponent|null}
   */
  actionBarFor(struct) {
    if (!struct) {
      return HUDViewModel.bottomLeftActionBar;
    }
    const raiderId = this.gameState.keyPlayers[PLAYER_TYPES.PLANET_RAIDER]?.id;
    if (struct.owner === raiderId) {
      return HUDViewModel.bottomRightActionBarAlphaBase;
    }
    return HUDViewModel.bottomLeftActionBar;
  }

  /**
   * Put the pod opening in the bubble. The bubble stays hidden while the
   * tile is on screen.
   *
   * @param {string} structId
   */
  mirrorOpening(structId) {
    const pip = this.pictureInPicture();
    if (!pip) {
      return;
    }
    const viewer = (pip.deploymentHold && pip.activeStructId === structId && pip.activeViewer)
      ? pip.activeViewer
      : pip.mirrorDeployment(structId);
    if (viewer) {
      this.playRange(viewer, 'opening');
    }
  }

  /**
   * @param {string} structId
   */
  releaseMirror(structId) {
    const pip = this.pictureInPicture();
    if (!pip || !pip.deploymentHold || pip.activeStructId !== structId) {
      return;
    }
    pip.releaseDeployment();
  }

  /**
   * @param {string} structId
   * @return {MapStructViewerComponent|null}
   */
  mapViewer(structId) {
    return this.gameState.alphaBaseMap?.mapStructLayer?.mapStructViewers[structId] || null;
  }

  /**
   * @return {MapPictureInPictureComponent|null}
   */
  pictureInPicture() {
    return this.gameState.alphaBaseMap?.mapPictureInPicture || null;
  }
}
