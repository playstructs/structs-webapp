import {TutorialWorld} from "../tutorial/TutorialWorld";

/**
 * The tutorial's in-memory map with no scripted units, so a build can be
 * started on an empty tile.
 */
export class AnimationLabWorld extends TutorialWorld {

  buildStructs() {}
}
