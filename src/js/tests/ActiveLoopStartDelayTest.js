import {DTest, DTestSuite} from "../framework/DTestFramework";
import {MapStructViewerComponent} from "../view_models/components/MapStructViewerComponent";
import {StructType} from "../models/StructType";
import {ANIMATION} from "../constants/AnimationConstants";
import {STRUCT_TYPES} from "../constants/StructConstants";

/**
 * Covers the random wait before an online struct starts its active loop. Fleet
 * units and most structures wait up to ACTIVE_LOOP_MAX_START_DELAY_MS so
 * several of the same type don't move in step; extractors, refineries and
 * field generators loop without a break, so they start at once.
 */
export class ActiveLoopStartDelayTest extends DTestSuite {

  constructor() {
    super('ActiveLoopStartDelayTest');
  }

  /**
   * Run a test body with a fake document, timer and Math.random, restoring the
   * real ones afterwards so other suites are unaffected.
   *
   * @param {number} random the value Math.random returns
   * @param {function(object): void} body receives the fakes
   */
  static withFakes(random, body) {
    const realDocument = global.document;
    const realSetTimeout = global.setTimeout;
    const realClearTimeout = global.clearTimeout;
    const realRandom = Math.random;

    const classes = new Set();
    const still = {
      classList: {
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
        contains: (name) => classes.has(name)
      }
    };

    const timers = new Map();
    let nextTimerId = 1;
    const fakes = {
      still,
      timers,
      fireTimers: () => {
        const pending = [...timers.values()];
        timers.clear();
        pending.forEach(timer => timer.callback());
      }
    };

    global.document = {getElementById: () => still};
    global.setTimeout = (callback, delay) => {
      const id = nextTimerId++;
      timers.set(id, {callback, delay});
      return id;
    };
    global.clearTimeout = (id) => timers.delete(id);
    Math.random = () => random;

    try {
      body(fakes);
    } finally {
      global.document = realDocument;
      global.setTimeout = realSetTimeout;
      global.clearTimeout = realClearTimeout;
      Math.random = realRandom;
    }
  }

  /**
   * A viewer with just enough state for the still and active loop code.
   *
   * @param {string} type one of STRUCT_TYPES
   * @param {{online: boolean, hidden?: boolean}} struct
   * @return {{viewer: MapStructViewerComponent, plays: string[]}}
   */
  static givenViewer(type, struct) {
    const structType = new StructType();
    structType.type = type;
    // Extractors, refineries and field generators qualify through their
    // mining, refining and power stats, which this bare type doesn't carry.
    structType.hasActiveLoopAnimation = () => true;

    const plays = [];
    const viewer = Object.create(MapStructViewerComponent.prototype);
    viewer.structId = '5-1';
    viewer.structStillContainerId = 'structStill-5-1';
    viewer.structType = structType;
    viewer.activeLoopStartTimeoutId = null;
    viewer.isStealthShown = false;
    viewer.structManager = {
      getStructById: () => ({isOnline: () => struct.online, isHidden: () => !!struct.hidden}),
      isOreWorkHaltedByRaid: () => false
    };
    // The active loop starts some time after play(): the test decides when it
    // appears and when its frame images finish loading.
    let resolveImages;
    const imagesLoaded = new Promise((resolve) => { resolveImages = resolve; });
    const loop = {
      animationName: ANIMATION.NAMES.ACTIVE_LOOP,
      shown: false,
      stop: () => { loop.shown = false; },
      onCompleteCallback: () => {},
      onShowCallback: () => viewer.handleActiveLoopShown(),
      isShown: () => loop.shown,
      whenImagesLoaded: () => imagesLoaded,
      appear: () => {
        loop.shown = true;
        loop.onShowCallback();
      },
      resolveImages: () => resolveImages()
    };

    const animations = {[ANIMATION.NAMES.ACTIVE_LOOP]: loop};
    viewer.lottieCustomPlayer = {
      animations: [],
      getAnimation: (name) => {
        if (!animations[name]) {
          animations[name] = {animationName: name, stop: () => {}, onCompleteCallback: () => {}};
          viewer.lottieCustomPlayer.animations.push(animations[name]);
        }
        return animations[name];
      },
      play: (name) => plays.push(name)
    };
    // The still's art and HUD come from the struct type's images, which these
    // tests don't need; only the stealth state and the loop matter here.
    viewer.updateStructStill = () => {};
    viewer.renderStructStillInnerHTML = () => '';
    viewer.showStructStillAfterAnimation = true;
    viewer.onAnimationsComplete = null;
    viewer.dispatchAnimationEnd = false;

    return {viewer, plays, loop};
  }

  /**
   * Let pending promise callbacks run.
   *
   * @return {Promise<void>}
   */
  static async settle() {
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
    }
  }

  /**
   * Play one animation on the viewer through to its end, as the map does.
   *
   * @param {MapStructViewerComponent} viewer
   * @param {string} animationName
   */
  static finishAnimation(viewer, animationName) {
    viewer.lottieCustomPlayer.getAnimation(animationName);
    viewer.prepareAnimationLifecycle([animationName]);
    viewer.lottieCustomPlayer.getAnimation(animationName).onCompleteCallback();
  }

  intermittentLoopWaitsForItsRandomDelayTest = new DTest('intermittentLoopWaitsForItsRandomDelayTest', function() {
    ActiveLoopStartDelayTest.withFakes(0.25, (fakes) => {
      const {viewer, plays} = ActiveLoopStartDelayTest.givenViewer(STRUCT_TYPES.BATTLESHIP, {online: true});

      viewer.showStructStill();

      this.assertEquals(plays.length, 0);
      this.assertEquals(fakes.still.classList.contains('invisible'), false);
      this.assertEquals(fakes.timers.size, 1);
      this.assertEquals([...fakes.timers.values()][0].delay, 0.25 * ANIMATION.ACTIVE_LOOP_MAX_START_DELAY_MS);

      fakes.fireTimers();

      this.assertArrayEquals(plays, [ANIMATION.NAMES.ACTIVE_LOOP]);
    });
  });

  continuousLoopsStartAtOnceTest = new DTest('continuousLoopsStartAtOnceTest', function() {
    [STRUCT_TYPES.FIELD_GENERATOR, STRUCT_TYPES.ORE_EXTRACTOR, STRUCT_TYPES.ORE_REFINERY].forEach(type => {
      ActiveLoopStartDelayTest.withFakes(0.25, (fakes) => {
        const {viewer, plays} = ActiveLoopStartDelayTest.givenViewer(type, {online: true});

        viewer.showStructStill();

        this.assertArrayEquals(plays, [ANIMATION.NAMES.ACTIVE_LOOP]);
        this.assertEquals(fakes.timers.size, 0);
      });
    });
  });

  // Starting the loop takes time, especially when its file and images are
  // fetched on the first play. Hiding the still sooner left the tile empty.
  stillStaysUpUntilTheLoopIsDrawnTest = new DTest('stillStaysUpUntilTheLoopIsDrawnTest', async function() {
    let still;
    let loop;

    ActiveLoopStartDelayTest.withFakes(0.5, (fakes) => {
      const given = ActiveLoopStartDelayTest.givenViewer(STRUCT_TYPES.BATTLESHIP, {online: true});
      still = fakes.still;
      loop = given.loop;

      given.viewer.showStructStill();
      fakes.fireTimers();
      this.assertEquals(still.classList.contains('invisible'), false);

      loop.appear();
    });

    await ActiveLoopStartDelayTest.settle();
    this.assertEquals(still.classList.contains('invisible'), false);

    loop.resolveImages();
    await ActiveLoopStartDelayTest.settle();
    this.assertEquals(still.classList.contains('invisible'), true);
  });

  continuousLoopKeepsTheStillUntilTheLoopIsDrawnTest = new DTest('continuousLoopKeepsTheStillUntilTheLoopIsDrawnTest', async function() {
    let still;
    let loop;

    ActiveLoopStartDelayTest.withFakes(0.5, (fakes) => {
      const given = ActiveLoopStartDelayTest.givenViewer(STRUCT_TYPES.ORE_EXTRACTOR, {online: true});
      still = fakes.still;
      loop = given.loop;

      given.viewer.showStructStill();
      this.assertEquals(still.classList.contains('invisible'), false);

      loop.appear();
      loop.resolveImages();
    });

    await ActiveLoopStartDelayTest.settle();
    this.assertEquals(still.classList.contains('invisible'), true);
  });

  // Going offline while the loop's images load stops the loop; the still
  // must not be hidden when they finish.
  loopStoppedWhileImagesLoadKeepsTheStillTest = new DTest('loopStoppedWhileImagesLoadKeepsTheStillTest', async function() {
    let still;
    let loop;

    ActiveLoopStartDelayTest.withFakes(0.5, (fakes) => {
      const struct = {online: true};
      const given = ActiveLoopStartDelayTest.givenViewer(STRUCT_TYPES.TANK, struct);
      still = fakes.still;
      loop = given.loop;

      given.viewer.showStructStill();
      fakes.fireTimers();
      loop.appear();

      struct.online = false;
      given.viewer.showStructStill();
    });

    loop.resolveImages();
    await ActiveLoopStartDelayTest.settle();
    this.assertEquals(loop.isShown(), false);
    this.assertEquals(still.classList.contains('invisible'), false);
  });

  // Another animation taking over (or the viewer going away) drops the pending start.
  hidingTheStillCancelsAPendingStartTest = new DTest('hidingTheStillCancelsAPendingStartTest', function() {
    ActiveLoopStartDelayTest.withFakes(0.5, (fakes) => {
      const {viewer, plays} = ActiveLoopStartDelayTest.givenViewer(STRUCT_TYPES.TANK, {online: true});

      viewer.showStructStill();
      viewer.hideStructStill();

      this.assertEquals(fakes.timers.size, 0);
      this.assertEquals(viewer.activeLoopStartTimeoutId, null);
      this.assertEquals(plays.length, 0);
    });
  });

  goingOfflineCancelsAPendingStartTest = new DTest('goingOfflineCancelsAPendingStartTest', function() {
    ActiveLoopStartDelayTest.withFakes(0.5, (fakes) => {
      const struct = {online: true};
      const {viewer, plays} = ActiveLoopStartDelayTest.givenViewer(STRUCT_TYPES.FRIGATE, struct);

      viewer.showStructStill();
      struct.online = false;
      viewer.showStructStill();

      this.assertEquals(fakes.timers.size, 0);
      this.assertEquals(plays.length, 0);
      this.assertEquals(fakes.still.classList.contains('invisible'), false);
    });
  });

  // The struct can change state without showStructStill being called again.
  structOfflineWhenTheDelayEndsKeepsTheStillTest = new DTest('structOfflineWhenTheDelayEndsKeepsTheStillTest', function() {
    ActiveLoopStartDelayTest.withFakes(0.5, (fakes) => {
      const struct = {online: true};
      const {viewer, plays} = ActiveLoopStartDelayTest.givenViewer(STRUCT_TYPES.CRUISER, struct);

      viewer.showStructStill();
      struct.online = false;
      fakes.fireTimers();

      this.assertEquals(plays.length, 0);
      this.assertEquals(fakes.still.classList.contains('invisible'), false);
    });
  });

  repeatedShowKeepsThePendingDelayTest = new DTest('repeatedShowKeepsThePendingDelayTest', function() {
    ActiveLoopStartDelayTest.withFakes(0.5, (fakes) => {
      const {viewer} = ActiveLoopStartDelayTest.givenViewer(STRUCT_TYPES.DESTROYER, {online: true});

      viewer.showStructStill();
      const firstTimerId = viewer.activeLoopStartTimeoutId;
      viewer.showStructStill();

      this.assertEquals(fakes.timers.size, 1);
      this.assertEquals(viewer.activeLoopStartTimeoutId, firstTimerId);
    });
  });

  // Stealth only shows on the still, which the loop would cover.
  stealthedUnitKeepsItsStillTest = new DTest('stealthedUnitKeepsItsStillTest', function() {
    ActiveLoopStartDelayTest.withFakes(0.5, (fakes) => {
      const {viewer, plays} = ActiveLoopStartDelayTest.givenViewer(STRUCT_TYPES.STEALTH_BOMBER, {online: true});

      viewer.setStealthActive(true);
      viewer.showStructStill();

      this.assertEquals(fakes.timers.size, 0);
      this.assertEquals(plays.length, 0);
      this.assertEquals(fakes.still.classList.contains('invisible'), false);
      this.assertEquals(fakes.still.classList.contains('struct-stealth-active'), true);
    });
  });

  // The stealth animation can finish before the struct's hidden flag is
  // updated, so the look on the still decides, not the flag.
  stealthShownBeforeTheFlagLandsKeepsTheStillTest = new DTest('stealthShownBeforeTheFlagLandsKeepsTheStillTest', function() {
    ActiveLoopStartDelayTest.withFakes(0.5, (fakes) => {
      const {viewer, plays} = ActiveLoopStartDelayTest.givenViewer(STRUCT_TYPES.STEALTH_BOMBER, {online: true, hidden: false});

      viewer.showStructStill();
      viewer.setStealthActive(true);
      fakes.fireTimers();

      this.assertEquals(plays.length, 0);
      this.assertEquals(fakes.still.classList.contains('invisible'), false);
    });
  });

  stealthEndingBeforeTheFlagLandsStartsTheLoopTest = new DTest('stealthEndingBeforeTheFlagLandsStartsTheLoopTest', function() {
    ActiveLoopStartDelayTest.withFakes(0.5, (fakes) => {
      const {viewer, plays} = ActiveLoopStartDelayTest.givenViewer(STRUCT_TYPES.STEALTH_BOMBER, {online: true, hidden: true});

      viewer.setStealthActive(true);
      viewer.showStructStill();
      viewer.setStealthActive(false);
      viewer.showStructStill();
      fakes.fireTimers();

      this.assertArrayEquals(plays, [ANIMATION.NAMES.ACTIVE_LOOP]);
    });
  });

  // A stealth bomber shows stealth through a class on its still, which the end
  // of an attack leaves alone, even when the hidden flag hasn't landed yet.
  otherAnimationEndingKeepsABombersStealthTest = new DTest('otherAnimationEndingKeepsABombersStealthTest', function() {
    ActiveLoopStartDelayTest.withFakes(0.5, (fakes) => {
      const {viewer, plays} = ActiveLoopStartDelayTest.givenViewer(STRUCT_TYPES.STEALTH_BOMBER, {online: true, hidden: false});

      ActiveLoopStartDelayTest.finishAnimation(viewer, ANIMATION.NAMES.STEALTH.ACTIVATE);
      ActiveLoopStartDelayTest.finishAnimation(viewer, ANIMATION.NAMES.ATTACK.PRIMARY_WEAPON);
      fakes.fireTimers();

      this.assertEquals(viewer.isStealthShown, true);
      this.assertEquals(plays.length, 0);
      this.assertEquals(fakes.still.classList.contains('struct-stealth-active'), true);
    });
  });

  // A submersible's hidden art is part of its still, so the redraw at the end
  // of an attack follows the hidden flag, and the loop with it.
  otherAnimationEndingRedrawsASubmersibleFromItsFlagTest = new DTest('otherAnimationEndingRedrawsASubmersibleFromItsFlagTest', function() {
    ActiveLoopStartDelayTest.withFakes(0.5, (fakes) => {
      const {viewer, plays} = ActiveLoopStartDelayTest.givenViewer(STRUCT_TYPES.SUBMERSIBLE, {online: true, hidden: false});

      ActiveLoopStartDelayTest.finishAnimation(viewer, ANIMATION.NAMES.STEALTH.ACTIVATE);
      this.assertEquals(viewer.isStealthShown, true);

      ActiveLoopStartDelayTest.finishAnimation(viewer, ANIMATION.NAMES.ATTACK.PRIMARY_WEAPON);
      fakes.fireTimers();

      this.assertEquals(viewer.isStealthShown, false);
      this.assertArrayEquals(plays, [ANIMATION.NAMES.ACTIVE_LOOP]);
    });
  });
}
