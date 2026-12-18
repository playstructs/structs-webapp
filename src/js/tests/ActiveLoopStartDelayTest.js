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
   * @param {{online: boolean}} struct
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
    viewer.structManager = {
      getStructById: () => ({isOnline: () => struct.online}),
      isOreWorkHaltedByRaid: () => false
    };
    viewer.lottieCustomPlayer = {
      getAnimation: () => ({stop: () => {}}),
      play: (name) => plays.push(name)
    };

    return {viewer, plays};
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
      this.assertEquals(fakes.still.classList.contains('invisible'), true);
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
}
