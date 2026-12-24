import {StructManager} from "./StructManager";

/**
 * Finds structs for the preview map, among the copies loaded for the preview.
 * Nothing keeps those copies up to date once it closes, so the live maps never
 * look at them.
 */
export class PreviewStructManager extends StructManager {

  /**
   * @return {Object<string, Struct>[]}
   */
  getStructSources() {
    return [
      this.gameState.previewDefenderStructs,
      this.gameState.previewAttackerStructs
    ];
  }
}
