/**
 * Parts of the game a new player unlocks through the Performance Review. The
 * chain does not enforce these; they only shape what the Deploy menu offers.
 */
export class FeatureGates {

  /** Struct type name => the feature that must be unlocked to deploy it. */
  static STRUCT_FEATURES = {
    'Field Generator': 'deploy.field-generator',
  };

  /** @type {?function(): ?object} returns the state document once gates apply, else null */
  static stateProvider = null;

  /**
   * @param {string} structTypeName
   * @return {boolean}
   */
  static isStructTypeAvailable(structTypeName) {
    const feature = FeatureGates.STRUCT_FEATURES[structTypeName];
    if (!feature) {
      return true;
    }
    // No gates in the tutorial, for spectators, or before a player's history is known.
    const state = FeatureGates.stateProvider?.() ?? null;
    return !state || !!state.f?.[feature];
  }
}
